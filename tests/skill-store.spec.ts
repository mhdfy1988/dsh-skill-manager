import { mkdtemp, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
    const store = new SkillStore(home)

    const installed = await store.install(skillArchive('demo-skill', 'first'), { sourceKind: 'zip' })
    expect(installed.skill.status).toBe('active')
    expect(await fileExists(join(home, 'skills', 'demo-skill', 'SKILL.md'))).toBe(true)
    expect((await store.list()).managedSkills).toMatchObject([{ name: 'demo-skill', status: 'active' }])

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

  it('does not claim lifecycle ownership over a manually installed Skill', async () => {
    const home = await temporaryHome()
    const root = join(home, 'skills', 'manual-skill')
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'SKILL.md'), skillMarkdown('manual-skill', 'manual'))
    const store = new SkillStore(home)

    const snapshot = await store.list()
    expect(snapshot.managedSkills).toEqual([])
    await expect(store.disable('manual-skill')).rejects.toThrow('不属于管理器')
    await expect(store.uninstall('manual-skill')).rejects.toThrow('不属于管理器')
    expect(await fileExists(join(root, 'SKILL.md'))).toBe(true)
  })

  it('rejects collisions instead of overwriting an existing directory', async () => {
    const home = await temporaryHome()
    const root = join(home, 'skills', 'demo-skill')
    await mkdir(root, { recursive: true })
    await writeFile(join(root, 'SKILL.md'), 'keep me')
    const store = new SkillStore(home)

    await expect(store.install(skillArchive('demo-skill', 'new'), { sourceKind: 'zip' })).rejects.toThrow('不会覆盖')
    expect(await readFile(join(root, 'SKILL.md'), 'utf8')).toBe('keep me')
  })

  it('rejects archive traversal before writing outside staging', async () => {
    const home = await temporaryHome()
    const archive = zipSync({
      '../escape.txt': new TextEncoder().encode('escape'),
      'safe/SKILL.md': new TextEncoder().encode(skillMarkdown('safe', 'safe')),
    })
    const store = new SkillStore(home)

    await expect(store.install(archive, { sourceKind: 'zip' })).rejects.toBeInstanceOf(SkillBundleError)
    expect(await fileExists(join(home, 'escape.txt'))).toBe(false)
  })

  it('lists active and disabled manager-owned Skills independently of session discovery', async () => {
    const home = await temporaryHome()
    const store = new SkillStore(home)
    await store.install(skillArchive('demo-skill', 'managed copy'), { sourceKind: 'folder' })
    await store.install(skillArchive('disabled-skill', 'disabled copy'), { sourceKind: 'folder' })
    await store.disable('disabled-skill')

    const snapshot = await store.list()
    expect(snapshot.managedSkills).toMatchObject([
      { name: 'demo-skill', status: 'active' },
      { name: 'disabled-skill', status: 'disabled' },
    ])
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

async function fileExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}
