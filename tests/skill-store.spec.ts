import { mkdtemp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SkillDefinition, SkillRegistry, SkillSummary } from '@deepseek-ai/dsh-skill'
import { zipSync } from 'fflate'
import { afterEach, describe, expect, it } from 'vitest'
import { SkillBundleError } from '../src/skill-bundle.ts'
import { SkillStore } from '../src/skill-store.ts'

const cleanup: string[] = []

afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(cleanup.splice(0).map(async path => { await rm(path, { recursive: true, force: true }) }))
})

describe('SkillStore', () => {
  it('installs, disables, enables, updates, and uninstalls only a manager-owned Skill', async () => {
    const home = await temporaryHome()
    const store = new SkillStore(emptyRegistry(), home)

    const installed = await store.install(skillArchive('demo-skill', 'first'), { sourceKind: 'zip' })
    expect(installed.skill.status).toBe('active')
    expect(await fileExists(join(home, 'skills', 'demo-skill', 'SKILL.md'))).toBe(true)
    expect((await store.list()).skills).toMatchObject([{ name: 'demo-skill', effective: true }])

    const disabled = await store.disable('demo-skill')
    expect(disabled.skill.status).toBe('disabled')
    expect(await fileExists(join(home, 'skills', 'demo-skill'))).toBe(false)

    await store.enable('demo-skill')
    const markerBefore = JSON.parse(await readFile(join(home, 'skills', 'demo-skill', '.dsh-skill-manager.json'), 'utf8')) as { installedAt: string }
    await store.install(skillArchive('demo-skill', 'second'), { sourceKind: 'zip', replaceName: 'demo-skill' })
    const markerAfter = JSON.parse(await readFile(join(home, 'skills', 'demo-skill', '.dsh-skill-manager.json'), 'utf8')) as { installedAt: string }
    expect(markerAfter.installedAt).toBe(markerBefore.installedAt)
    expect(await readFile(join(home, 'skills', 'demo-skill', 'SKILL.md'), 'utf8')).toContain('second')
    expect((await readdir(join(home, 'skill-manager', 'backups'))).length).toBe(1)

    const removed = await store.uninstall('demo-skill')
    expect(removed.message).toContain('回收区')
    expect(await fileExists(join(home, 'skills', 'demo-skill'))).toBe(false)
    expect((await readdir(join(home, 'skill-manager', 'trash'))).length).toBe(1)
  })

  it('shows official external Skills as read-only and refuses to mutate them', async () => {
    const home = await temporaryHome()
    const root = join(home, 'skills', 'manual-skill')
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'SKILL.md'), skillMarkdown('manual-skill', 'manual'))
    const store = new SkillStore(registryWith({
      name: 'manual-skill',
      description: 'manual',
      source: 'user-dsh',
      provider: 'filesystem',
      invocation: { modelInvocable: true, userInvocable: true },
      path: join(root, 'SKILL.md'),
    }), home)

    const snapshot = await store.list()
    expect(snapshot.skills).toMatchObject([{ name: 'manual-skill', managed: false, status: 'external' }])
    await expect(store.disable('manual-skill')).rejects.toThrow('不属于管理器')
    await expect(store.uninstall('manual-skill')).rejects.toThrow('不属于管理器')
    expect(await fileExists(join(root, 'SKILL.md'))).toBe(true)
  })

  it('shows an unmanaged DSH user Skill as read-only when the scoped registry cannot see it', async () => {
    const home = await temporaryHome()
    const root = join(home, 'skills', 'manual-skill')
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'SKILL.md'), skillMarkdown('manual-skill', 'manual'))
    const store = new SkillStore(emptyRegistry(), home)

    expect((await store.list()).skills).toMatchObject([{
      name: 'manual-skill',
      source: 'user-dsh',
      managed: false,
      status: 'external',
    }])
  })

  it('rejects collisions instead of overwriting an existing directory', async () => {
    const home = await temporaryHome()
    const root = join(home, 'skills', 'demo-skill')
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'SKILL.md'), 'keep me')
    const store = new SkillStore(emptyRegistry(), home)

    await expect(store.install(skillArchive('demo-skill', 'new'), { sourceKind: 'zip' })).rejects.toThrow('不会覆盖')
    expect(await readFile(join(root, 'SKILL.md'), 'utf8')).toBe('keep me')
  })

  it('rejects archive traversal before writing outside staging', async () => {
    const home = await temporaryHome()
    const archive = zipSync({
      '../escape.txt': new TextEncoder().encode('escape'),
      'safe/SKILL.md': new TextEncoder().encode(skillMarkdown('safe', 'safe')),
    })
    const store = new SkillStore(emptyRegistry(), home)

    await expect(store.install(archive, { sourceKind: 'zip' })).rejects.toBeInstanceOf(SkillBundleError)
    expect(await fileExists(join(home, 'escape.txt'))).toBe(false)
  })

  it('keeps a shadowed manager Skill visible without claiming it is effective', async () => {
    const home = await temporaryHome()
    const store = new SkillStore(registryWith({
      name: 'demo-skill',
      description: 'project winner',
      source: 'project-dsh',
      provider: 'filesystem',
      invocation: { modelInvocable: true, userInvocable: true },
      path: join(home, 'project', 'demo-skill', 'SKILL.md'),
    }), home)
    await store.install(skillArchive('demo-skill', 'managed copy'), { sourceKind: 'folder' })

    const snapshot = await store.list()
    expect(snapshot.skills).toHaveLength(2)
    expect(snapshot.skills.find(item => item.managed)).toMatchObject({ status: 'active', effective: false })
    expect(snapshot.skills.find(item => !item.managed)).toMatchObject({ source: 'project-dsh', effective: true })
  })
})

function skillArchive(name: string, description: string): Uint8Array {
  return zipSync({
    [`${name}/SKILL.md`]: new TextEncoder().encode(skillMarkdown(name, description)),
    [`${name}/references/note.md`]: new TextEncoder().encode(`# ${description}\n`),
  })
}

function skillMarkdown(name: string, description: string): string {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`
}

async function temporaryHome(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'dsh-skill-manager-'))
  cleanup.push(path)
  return path
}

function emptyRegistry(): SkillRegistry {
  return registryWith()
}

function registryWith(definition?: SkillDefinition): SkillRegistry {
  const summary: SkillSummary | undefined = definition === undefined ? undefined : {
    name: definition.name,
    description: definition.description,
    source: definition.source,
    provider: definition.provider,
    invocation: definition.invocation,
    ...(definition.resourceBase === undefined ? {} : { resourceBase: definition.resourceBase }),
  }
  return {
    snapshot: async () => ({ skills: summary === undefined ? [] : [summary], complete: true }),
    get: async (name: string) => name === definition?.name ? definition : undefined,
  } as unknown as SkillRegistry
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}
