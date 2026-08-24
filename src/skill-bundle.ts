/** Validation and staging helpers for untrusted local Skill archives. */

import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { parse as parseYaml } from 'yaml'
import type { SkillOwnershipRecord } from './types.ts'
import { OWNERSHIP_FILE, SKILL_MANAGER_OWNER } from './types.ts'

const SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const MAX_ARCHIVE_BYTES = 12 * 1024 * 1024
const MAX_UNPACKED_BYTES = 24 * 1024 * 1024
const MAX_FILE_BYTES = 6 * 1024 * 1024
const MAX_FILES = 256

export class SkillBundleError extends Error {}

export interface ValidatedSkillBundle {
  name: string
  description: string
  modelInvocable: boolean
  userInvocable: boolean
  contentHash: string
  root: string
}

export function assertArchiveSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 1) throw new SkillBundleError('安装包为空。')
  if (size > MAX_ARCHIVE_BYTES) throw new SkillBundleError('安装包超过 12 MiB 限制。')
}

export async function extractArchive(archive: Uint8Array, stagingRoot: string): Promise<string> {
  assertArchiveSize(archive.byteLength)
  let unpacked: Record<string, Uint8Array>
  try {
    unpacked = unzipSync(archive)
  } catch {
    throw new SkillBundleError('无法读取 ZIP 安装包。')
  }
  const entries = Object.entries(unpacked)
  if (entries.length === 0) throw new SkillBundleError('ZIP 安装包为空。')
  if (entries.length > MAX_FILES) throw new SkillBundleError(`ZIP 文件数量不能超过 ${String(MAX_FILES)}。`)
  let total = 0
  for (const [archivePath, content] of entries) {
    const segments = validateArchivePath(archivePath)
    if (segments.length === 0 || archivePath.endsWith('/')) continue
    if (content.byteLength > MAX_FILE_BYTES) throw new SkillBundleError(`文件 ${archivePath} 超过 6 MiB 限制。`)
    total += content.byteLength
    if (total > MAX_UNPACKED_BYTES) throw new SkillBundleError('解压后的文件总量超过 24 MiB 限制。')
    const output = join(stagingRoot, ...segments)
    assertContained(stagingRoot, output)
    await mkdir(dirname(output), { recursive: true })
    await writeFile(output, content, { flag: 'wx' })
  }
  return await locateSkillRoot(stagingRoot)
}

export async function validateSkillBundle(root: string, enforceDirectoryName = true): Promise<ValidatedSkillBundle> {
  const skillPath = join(root, 'SKILL.md')
  let raw: string
  try {
    raw = await readFile(skillPath, 'utf8')
  } catch {
    throw new SkillBundleError('安装包根目录缺少 SKILL.md。')
  }
  const parsed = parseFrontmatter(raw)
  if (parsed === undefined) throw new SkillBundleError('SKILL.md 缺少完整的 YAML frontmatter。')
  const name = stringField(parsed, 'name')
  const description = stringField(parsed, 'description')
  if (name === undefined || description === undefined) throw new SkillBundleError('SKILL.md 必须声明 name 和 description。')
  if (!SKILL_NAME.test(name)) throw new SkillBundleError('Skill name 必须使用小写 kebab-case。')
  const directoryName = basename(root)
  if (enforceDirectoryName && directoryName !== name) {
    throw new SkillBundleError(`目录名 ${directoryName} 必须与 Skill name ${name} 一致。`)
  }
  const files = await collectRegularFiles(root)
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(relative(root, file).split(sep).join('/'))
    hash.update('\0')
    hash.update(await readFile(file))
    hash.update('\0')
  }
  return {
    name,
    description,
    modelInvocable: parseBoolean(parsed, 'disable-model-invocation') !== true,
    userInvocable: parseBoolean(parsed, 'user-invocable') !== false,
    contentHash: hash.digest('hex'),
    root,
  }
}

export async function writeOwnership(root: string, input: {
  name: string
  installedAt: string
  updatedAt: string
  sourceKind: SkillOwnershipRecord['sourceKind']
  contentHash: string
}): Promise<SkillOwnershipRecord> {
  const record: SkillOwnershipRecord = {
    schemaVersion: 1,
    owner: SKILL_MANAGER_OWNER,
    ...input,
  }
  await writeFile(join(root, OWNERSHIP_FILE), JSON.stringify(record, undefined, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
  return record
}

export async function readOwnership(root: string): Promise<SkillOwnershipRecord | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(join(root, OWNERSHIP_FILE), 'utf8'))
    if (!isOwnershipRecord(parsed) || parsed.name !== basename(root)) return undefined
    return parsed
  } catch {
    return undefined
  }
}

async function locateSkillRoot(stagingRoot: string): Promise<string> {
  const direct = join(stagingRoot, 'SKILL.md')
  try {
    if ((await stat(direct)).isFile()) return stagingRoot
  } catch {}
  const entries = (await readdir(stagingRoot, { withFileTypes: true })).filter(entry => entry.name !== '__MACOSX')
  if (entries.length !== 1 || !entries[0]?.isDirectory()) {
    throw new SkillBundleError('安装包必须只包含一个 Skill 目录。')
  }
  const root = join(stagingRoot, entries[0].name)
  try {
    if ((await stat(join(root, 'SKILL.md'))).isFile()) return root
  } catch {}
  throw new SkillBundleError('安装包根目录缺少 SKILL.md。')
}

function validateArchivePath(value: string): string[] {
  if (value.length === 0 || value.startsWith('/') || value.startsWith('\\') || /^[A-Za-z]:/.test(value) || value.includes('\\')) {
    throw new SkillBundleError(`ZIP 路径 ${JSON.stringify(value)} 无效。`)
  }
  const segments = value.split('/').filter(Boolean)
  if (segments.some(segment => segment === '.' || segment === '..' || segment.includes('\0'))) {
    throw new SkillBundleError(`ZIP 路径 ${JSON.stringify(value)} 试图越过安装目录。`)
  }
  return segments
}

function assertContained(root: string, candidate: string): void {
  const child = relative(resolve(root), resolve(candidate))
  if (child === '..' || child.startsWith(`..${sep}`) || child.startsWith('/') || child.startsWith('\\')) {
    throw new SkillBundleError('安装包路径越过了暂存目录。')
  }
}

async function collectRegularFiles(root: string): Promise<string[]> {
  const result: string[] = []
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name === OWNERSHIP_FILE) continue
      const path = join(directory, entry.name)
      if (entry.isSymbolicLink()) throw new SkillBundleError('Skill 安装包不能包含符号链接。')
      if (entry.isDirectory()) await visit(path)
      else if (entry.isFile()) result.push(path)
      else throw new SkillBundleError(`不支持的文件类型：${entry.name}`)
      if (result.length > MAX_FILES) throw new SkillBundleError(`文件数量不能超过 ${String(MAX_FILES)}。`)
    }
  }
  await visit(root)
  result.sort((left, right) => left.localeCompare(right))
  return result
}

function parseFrontmatter(raw: string): Record<string, unknown> | undefined {
  const normalized = raw.replaceAll('\r\n', '\n')
  if (!normalized.startsWith('---\n')) return undefined
  const closing = normalized.indexOf('\n---\n', 4)
  if (closing < 0) return undefined
  const parsed: unknown = parseYaml(normalized.slice(4, closing))
  return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : undefined
}

function stringField(value: Record<string, unknown>, key: string): string | undefined {
  const field = value[key]
  return typeof field === 'string' && field.trim().length > 0 ? field : undefined
}

function parseBoolean(value: Record<string, unknown>, key: string): boolean | undefined {
  const field = value[key]
  if (field === undefined) return undefined
  if (typeof field === 'boolean') return field
  if (field === 1 || field === '1') return true
  if (field === 0 || field === '0') return false
  if (typeof field === 'string') {
    if (['true', 'yes', 'on'].includes(field.toLowerCase())) return true
    if (['false', 'no', 'off'].includes(field.toLowerCase())) return false
  }
  throw new SkillBundleError(`frontmatter 字段 ${key} 必须是布尔值。`)
}

function isOwnershipRecord(value: unknown): value is SkillOwnershipRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const item = value as Partial<SkillOwnershipRecord>
  return item.schemaVersion === 1
    && item.owner === SKILL_MANAGER_OWNER
    && typeof item.name === 'string'
    && typeof item.installedAt === 'string'
    && typeof item.updatedAt === 'string'
    && (item.sourceKind === 'folder' || item.sourceKind === 'zip')
    && typeof item.contentHash === 'string'
    && /^[a-f0-9]{64}$/.test(item.contentHash)
}
