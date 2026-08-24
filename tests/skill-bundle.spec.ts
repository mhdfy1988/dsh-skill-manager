import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readOwnership, SkillBundleError, validateSkillBundle, writeOwnership } from '../src/skill-bundle.ts'

const cleanup: string[] = []

afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(cleanup.splice(0).map(async path => { await rm(path, { recursive: true, force: true }) }))
})

describe('Skill bundle validation', () => {
  it('accepts the official frontmatter fields and records ownership', async () => {
    const parent = await temporaryDirectory()
    const root = join(parent, 'demo-skill')
    await mkdir(root)
    await writeFile(join(root, 'SKILL.md'), '---\nname: demo-skill\ndescription: Demo\ndisable-model-invocation: true\nuser-invocable: false\n---\n\nBody\n')
    const bundle = await validateSkillBundle(root)
    expect(bundle).toMatchObject({ name: 'demo-skill', modelInvocable: false, userInvocable: false })

    const now = new Date().toISOString()
    await writeOwnership(root, { name: bundle.name, installedAt: now, updatedAt: now, sourceKind: 'zip', contentHash: bundle.contentHash })
    expect(await readOwnership(root)).toMatchObject({ owner: 'dsh-skill-manager', name: 'demo-skill' })
  })

  it('rejects a directory/name mismatch after installation', async () => {
    const parent = await temporaryDirectory()
    const root = join(parent, 'wrong-directory')
    await mkdir(root)
    await writeFile(join(root, 'SKILL.md'), '---\nname: demo-skill\ndescription: Demo\n---\n\nBody\n')
    await expect(validateSkillBundle(root)).rejects.toBeInstanceOf(SkillBundleError)
  })
})

async function temporaryDirectory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'dsh-skill-bundle-'))
  cleanup.push(path)
  return path
}
