/** Shared Host/browser protocol for the Skill manager. */

export const SKILL_MANAGER_ROUTE = '/skill-manager/api'
export const SKILL_MANAGER_OWNER = 'dsh-skill-manager'
export const OWNERSHIP_FILE = '.dsh-skill-manager.json'

export type SkillLifecycleStatus = 'active' | 'disabled'

export interface SkillManagerItem {
  name: string
  description: string
  source: string
  provider: string
  status: SkillLifecycleStatus
  modelInvocable: boolean
  userInvocable: boolean
  path?: string
  installedAt?: string
  updatedAt?: string
}

export interface SkillManagerSnapshot {
  managedSkills: SkillManagerItem[]
  activeRoot: string
  disabledRoot: string
}

export interface SkillMutationResult {
  skill: SkillManagerItem
  message: string
}

export interface SkillOwnershipRecord {
  schemaVersion: 1
  owner: typeof SKILL_MANAGER_OWNER
  name: string
  installedAt: string
  updatedAt: string
  sourceKind: 'folder' | 'zip'
  contentHash: string
}

export interface SkillArchiveMetadata {
  sourceKind: 'folder' | 'zip'
  replaceName?: string
}

export interface SkillApiError {
  error: string
}
