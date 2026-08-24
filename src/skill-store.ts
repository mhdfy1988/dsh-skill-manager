/** Manager-owned Skill lifecycle operations over the official user Skill root. */

import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readdir, rename, rm, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import type { SkillDefinition, SkillRegistry, SkillSummary } from '@deepseek-ai/dsh-skill'
import {
  extractArchive,
  readOwnership,
  SkillBundleError,
  validateSkillBundle,
  writeOwnership,
} from './skill-bundle.ts'
import type {
  SkillArchiveMetadata,
  SkillManagerItem,
  SkillManagerSnapshot,
  SkillMutationResult,
  SkillOwnershipRecord,
} from './types.ts'

interface ManagedBundle {
  root: string
  record: SkillOwnershipRecord
}

export class SkillStore {
  readonly activeRoot: string
  readonly disabledRoot: string
  readonly managerRoot: string
  private readonly stagingRoot: string
  private readonly backupRoot: string
  private readonly trashRoot: string

  constructor(private readonly skills: SkillRegistry, dshHome: string) {
    this.activeRoot = join(resolve(dshHome), 'skills')
    this.managerRoot = join(resolve(dshHome), 'skill-manager')
    this.disabledRoot = join(this.managerRoot, 'disabled')
    this.stagingRoot = join(this.managerRoot, 'staging')
    this.backupRoot = join(this.managerRoot, 'backups')
    this.trashRoot = join(this.managerRoot, 'trash')
  }

  async initialize(): Promise<void> {
    for (const root of [this.activeRoot, this.disabledRoot, this.stagingRoot, this.backupRoot, this.trashRoot]) {
      await mkdir(root, { recursive: true })
    }
  }

  async list(): Promise<SkillManagerSnapshot> {
    await this.initialize()
    const observed = await this.skills.snapshot()
    const activeManaged = await this.scanManaged(this.activeRoot)
    const disabledManaged = await this.scanManaged(this.disabledRoot)
    const localExternal = await this.scanUnmanaged(this.activeRoot)
    const activeByPath = new Map(activeManaged.map(bundle => [resolve(bundle.root), bundle]))
    const represented = new Set<string>()
    const representedRoots = new Set<string>()
    const winningNames = new Set(observed.skills.map(skill => skill.name))
    const items: SkillManagerItem[] = []
    for (const summary of observed.skills) {
      const definition = await this.skills.get(summary.name)
      const path = definition?.path
      if (path !== undefined) representedRoots.add(resolve(dirname(path)))
      const bundle = path === undefined ? undefined : activeByPath.get(resolve(dirname(path)))
      if (bundle !== undefined) represented.add(bundle.record.name)
      items.push(this.fromSummary(summary, definition, bundle))
    }
    for (const bundle of activeManaged) {
      if (represented.has(bundle.record.name)) continue
      items.push(await this.fromManagedBundle(bundle, 'active', !winningNames.has(bundle.record.name)))
    }
    for (const external of localExternal) {
      if (representedRoots.has(resolve(external.root))) continue
      items.push(this.fromLocalExternal(external.bundle, !winningNames.has(external.bundle.name)))
    }
    for (const bundle of disabledManaged) items.push(await this.fromManagedBundle(bundle, 'disabled', false))
    items.sort((left, right) => left.name.localeCompare(right.name) || left.status.localeCompare(right.status))
    return {
      skills: items,
      complete: observed.complete,
      activeRoot: this.activeRoot,
      disabledRoot: this.disabledRoot,
    }
  }

  async install(archive: Uint8Array, metadata: SkillArchiveMetadata): Promise<SkillMutationResult> {
    if (metadata.replaceName !== undefined) return await this.update(metadata.replaceName, archive, metadata.sourceKind)
    const staged = await this.stage(archive, metadata.sourceKind)
    try {
      const activeTarget = join(this.activeRoot, staged.bundle.name)
      const disabledTarget = join(this.disabledRoot, staged.bundle.name)
      if (await exists(activeTarget) || await exists(disabledTarget)) {
        throw new SkillBundleError(`Skill ${staged.bundle.name} 已存在；安装不会覆盖现有内容。`)
      }
      const now = new Date().toISOString()
      await writeOwnership(staged.bundle.root, {
        name: staged.bundle.name,
        installedAt: now,
        updatedAt: now,
        sourceKind: metadata.sourceKind,
        contentHash: staged.bundle.contentHash,
      })
      await rename(staged.bundle.root, activeTarget)
      return {
        skill: await this.fromManagedBundle({ root: activeTarget, record: (await this.requireManaged(activeTarget)) }, 'active', true),
        message: `已安装 ${staged.bundle.name}。`,
      }
    } finally {
      await this.removeInternal(staged.operationRoot)
    }
  }

  async disable(name: string): Promise<SkillMutationResult> {
    const source = this.namedRoot(this.activeRoot, name)
    const record = await this.requireManaged(source)
    const target = this.namedRoot(this.disabledRoot, name)
    if (await exists(target)) throw new SkillBundleError(`停用目录中已经存在 ${name}。`)
    await rename(source, target)
    return {
      skill: await this.fromManagedBundle({ root: target, record }, 'disabled', false),
      message: `已停用 ${name}；官方 Skill 扫描目录中不再包含它。`,
    }
  }

  async enable(name: string): Promise<SkillMutationResult> {
    const source = this.namedRoot(this.disabledRoot, name)
    const record = await this.requireManaged(source)
    const target = this.namedRoot(this.activeRoot, name)
    if (await exists(target)) throw new SkillBundleError(`启用目录中已经存在 ${name}。`)
    await rename(source, target)
    return {
      skill: await this.fromManagedBundle({ root: target, record }, 'active', true),
      message: `已启用 ${name}。`,
    }
  }

  async uninstall(name: string): Promise<SkillMutationResult> {
    const active = this.namedRoot(this.activeRoot, name)
    const disabled = this.namedRoot(this.disabledRoot, name)
    const source = await exists(active) ? active : disabled
    const record = await this.requireManaged(source)
    const target = join(this.trashRoot, `${timestamp()}-${name}-${randomUUID().slice(0, 8)}`)
    assertContained(this.trashRoot, target)
    await rename(source, target)
    return {
      skill: {
        name,
        description: '',
        source: 'manager-trash',
        provider: 'dsh-skill-manager',
        status: 'disabled',
        managed: true,
        effective: false,
        modelInvocable: false,
        userInvocable: false,
        path: target,
        installedAt: record.installedAt,
        updatedAt: record.updatedAt,
      },
      message: `已卸载 ${name}；原文件已移入管理器回收区。`,
    }
  }

  private async update(name: string, archive: Uint8Array, sourceKind: SkillOwnershipRecord['sourceKind']): Promise<SkillMutationResult> {
    const active = this.namedRoot(this.activeRoot, name)
    const disabled = this.namedRoot(this.disabledRoot, name)
    const current = await exists(active) ? active : disabled
    const currentRecord = await this.requireManaged(current)
    const staged = await this.stage(archive, sourceKind)
    try {
      if (staged.bundle.name !== name) throw new SkillBundleError(`更新包 name 必须仍为 ${name}。`)
      const now = new Date().toISOString()
      await writeOwnership(staged.bundle.root, {
        name,
        installedAt: currentRecord.installedAt,
        updatedAt: now,
        sourceKind,
        contentHash: staged.bundle.contentHash,
      })
      const backup = join(this.backupRoot, `${timestamp()}-${name}-${randomUUID().slice(0, 8)}`)
      assertContained(this.backupRoot, backup)
      await rename(current, backup)
      try {
        await rename(staged.bundle.root, current)
      } catch (error) {
        await rename(backup, current)
        throw error
      }
      return {
        skill: await this.fromManagedBundle(
          { root: current, record: await this.requireManaged(current) },
          current === active ? 'active' : 'disabled',
          current === active,
        ),
        message: `已更新 ${name}；上一版保存在管理器备份目录。`,
      }
    } finally {
      await this.removeInternal(staged.operationRoot)
    }
  }

  private async stage(archive: Uint8Array, sourceKind: SkillOwnershipRecord['sourceKind']): Promise<{
    operationRoot: string
    bundle: Awaited<ReturnType<typeof validateSkillBundle>>
  }> {
    await this.initialize()
    const operationRoot = await mkdtemp(join(this.stagingRoot, 'operation-'))
    try {
      const extracted = await extractArchive(archive, operationRoot)
      const bundle = await validateSkillBundle(extracted, false)
      return { operationRoot, bundle }
    } catch (error) {
      await this.removeInternal(operationRoot)
      throw error
    }
  }

  private async scanManaged(root: string): Promise<ManagedBundle[]> {
    const result: ManagedBundle[] = []
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const bundleRoot = join(root, entry.name)
      const record = await readOwnership(bundleRoot)
      if (record !== undefined) result.push({ root: bundleRoot, record })
    }
    return result
  }

  private async scanUnmanaged(root: string): Promise<Array<{ root: string; bundle: Awaited<ReturnType<typeof validateSkillBundle>> }>> {
    const result: Array<{ root: string; bundle: Awaited<ReturnType<typeof validateSkillBundle>> }> = []
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const bundleRoot = join(root, entry.name)
      if (await readOwnership(bundleRoot) !== undefined) continue
      try {
        result.push({ root: bundleRoot, bundle: await validateSkillBundle(bundleRoot) })
      } catch (error) {
        if (!(error instanceof SkillBundleError)) throw error
      }
    }
    return result
  }

  private fromSummary(
    summary: SkillSummary,
    definition: SkillDefinition | undefined,
    bundle: ManagedBundle | undefined,
  ): SkillManagerItem {
    return {
      name: summary.name,
      description: summary.description,
      source: summary.source,
      provider: summary.provider,
      status: bundle === undefined ? 'external' : 'active',
      managed: bundle !== undefined,
      effective: true,
      modelInvocable: summary.invocation.modelInvocable,
      userInvocable: summary.invocation.userInvocable,
      ...(definition?.path === undefined ? {} : { path: definition.path }),
      ...(bundle === undefined ? {} : {
        installedAt: bundle.record.installedAt,
        updatedAt: bundle.record.updatedAt,
      }),
    }
  }

  private async fromManagedBundle(
    bundle: ManagedBundle,
    status: 'active' | 'disabled',
    effective: boolean,
  ): Promise<SkillManagerItem> {
    const parsed = await validateSkillBundle(bundle.root)
    return {
      name: parsed.name,
      description: parsed.description,
      source: status === 'active' ? 'user-dsh' : 'manager-disabled',
      provider: 'filesystem',
      status,
      managed: true,
      effective,
      modelInvocable: parsed.modelInvocable,
      userInvocable: parsed.userInvocable,
      path: join(bundle.root, 'SKILL.md'),
      installedAt: bundle.record.installedAt,
      updatedAt: bundle.record.updatedAt,
    }
  }

  private fromLocalExternal(
    bundle: Awaited<ReturnType<typeof validateSkillBundle>>,
    effective: boolean,
  ): SkillManagerItem {
    return {
      name: bundle.name,
      description: bundle.description,
      source: 'user-dsh',
      provider: 'filesystem',
      status: 'external',
      managed: false,
      effective,
      modelInvocable: bundle.modelInvocable,
      userInvocable: bundle.userInvocable,
      path: join(bundle.root, 'SKILL.md'),
    }
  }

  private namedRoot(root: string, name: string): string {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) throw new SkillBundleError('Skill name 无效。')
    const target = join(root, name)
    assertContained(root, target)
    return target
  }

  private async requireManaged(root: string): Promise<SkillOwnershipRecord> {
    const record = await readOwnership(root)
    if (record === undefined) throw new SkillBundleError('该 Skill 不属于管理器，只能查看，不能修改。')
    return record
  }

  private async removeInternal(path: string): Promise<void> {
    assertContained(this.stagingRoot, path)
    await rm(path, { recursive: true, force: true })
  }
}

function assertContained(root: string, candidate: string): void {
  const child = relative(resolve(root), resolve(candidate))
  if (child.length === 0 || child === '..' || child.startsWith(`..${sep}`)) {
    throw new SkillBundleError('文件操作目标越过了管理器拥有的目录。')
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

function timestamp(): string {
  return new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')
}
