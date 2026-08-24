/** Browser settings page for manager-owned Skill lifecycle operations. */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import { zipSync } from 'fflate/browser'
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { SkillManagerItem, SkillManagerSnapshot, SkillMutationResult } from '../types.ts'
import { SKILL_MANAGER_ROUTE } from '../types.ts'
import { installStyles } from './styles.ts'

const NS = 'settings.skill-manager'

const en = {
  nav: 'Skills', kicker: 'SKILL MANAGER', title: 'Skill library', intro: 'Manage only Skills installed by this manager. Other sources remain visible and read-only.',
  installed: 'VISIBLE', chooseFolder: 'Install folder', chooseZip: 'Install ZIP', search: 'Search Skills', loading: 'Loading Skills…', empty: 'No matching Skills.',
  managed: 'MANAGED', readOnly: 'READ ONLY', active: 'ACTIVE', disabled: 'DISABLED', shadowed: 'SHADOWED', source: 'Source', provider: 'Provider', invocation: 'Invocation', model: 'model', user: 'user',
  updateFolder: 'Update folder', updateZip: 'Update ZIP', disable: 'Disable', enable: 'Enable', uninstall: 'Uninstall', refresh: 'Refresh', confirmUninstall: 'Uninstall this manager-owned Skill? Its files will move to the manager trash.',
} as const

const zh: Record<keyof typeof en, string> = {
  nav: '技能', kicker: 'SKILL MANAGER', title: '技能库', intro: '只管理本管理器安装的技能；其他来源保持可见、只读，不受启停与卸载操作影响。',
  installed: '当前可见', chooseFolder: '安装文件夹', chooseZip: '安装 ZIP', search: '搜索技能', loading: '正在读取技能…', empty: '没有匹配的技能。',
  managed: '管理器拥有', readOnly: '只读', active: '已启用', disabled: '已停用', shadowed: '被更高优先级覆盖', source: '来源', provider: '提供器', invocation: '调用', model: '模型', user: '用户',
  updateFolder: '文件夹更新', updateZip: 'ZIP 更新', disable: '停用', enable: '启用', uninstall: '卸载', refresh: '刷新', confirmUninstall: '确认卸载这个由管理器安装的技能？文件会移入管理器回收区。',
}

type Key = keyof typeof en

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    'settings.skill-manager': Key
  }
}

interface Injected {
  t(key: Key): string
}

type Props = Partial<InjectFace<Injected>>

export const inject = ['slots', 'locale']

export function apply(ctx: ClientContext): void {
  installStyles(ctx)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'skill-manager: dictionaries')
  const t = ctx.locale.bind(NS) as Injected['t']
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'skill-manager',
    order: 19,
    label: () => t('nav'),
    inject: (): Injected => ({ t }),
  }, SkillManagerSection))
}

function SkillManagerSection(props: Props): ReactNode {
  const t = requireInjected(props).t
  const [snapshot, setSnapshot] = useState<SkillManagerSnapshot | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'error' | 'success'; text: string } | null>(null)
  const zipInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const pendingUpdate = useRef<string | null>(null)

  const load = async (): Promise<void> => {
    try {
      const value = await requestJson<SkillManagerSnapshot>(`${SKILL_MANAGER_ROUTE}/skills`)
      setSnapshot(value)
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    }
  }
  useEffect(() => { void load() }, [])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (snapshot === null || normalized.length === 0) return snapshot?.skills ?? []
    return snapshot.skills.filter(skill => `${skill.name} ${skill.description} ${skill.source}`.toLowerCase().includes(normalized))
  }, [query, snapshot])

  const mutate = async (operation: () => Promise<SkillMutationResult>): Promise<void> => {
    setBusy(true)
    setNotice(null)
    try {
      const result = await operation()
      setNotice({ kind: 'success', text: result.message })
      await load()
    } catch (error) {
      setNotice({ kind: 'error', text: errorMessage(error) })
    } finally {
      setBusy(false)
      pendingUpdate.current = null
      if (zipInput.current !== null) zipInput.current.value = ''
      if (folderInput.current !== null) folderInput.current.value = ''
    }
  }

  const uploadArchive = async (archive: Uint8Array, source: 'folder' | 'zip'): Promise<SkillMutationResult> => {
    const replace = pendingUpdate.current
    const query = new URLSearchParams({ source })
    if (replace !== null) query.set('replace', replace)
    return await requestJson<SkillMutationResult>(`${SKILL_MANAGER_ROUTE}/archive?${query.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/zip' },
      body: archive.buffer instanceof ArrayBuffer
        ? archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength)
        : Uint8Array.from(archive).buffer,
    })
  }

  const onZip = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    if (file === undefined) return
    void mutate(async () => await uploadArchive(new Uint8Array(await file.arrayBuffer()), 'zip'))
  }

  const onFolder = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = [...(event.target.files ?? [])]
    if (files.length === 0) return
    void mutate(async () => {
      const entries: Record<string, Uint8Array> = {}
      for (const file of files) {
        const relativePath = file.webkitRelativePath || file.name
        entries[relativePath] = new Uint8Array(await file.arrayBuffer())
      }
      return await uploadArchive(zipSync(entries, { level: 6 }), 'folder')
    })
  }

  const triggerUpload = (kind: 'folder' | 'zip', replace: string | null): void => {
    pendingUpdate.current = replace
    const input = kind === 'folder' ? folderInput.current : zipInput.current
    input?.click()
  }

  const runAction = (skill: SkillManagerItem, action: 'enable' | 'disable' | 'uninstall'): void => {
    if (action === 'uninstall' && !window.confirm(t('confirmUninstall'))) return
    void mutate(async () => await requestJson<SkillMutationResult>(
      action === 'uninstall'
        ? `${SKILL_MANAGER_ROUTE}/skills/${encodeURIComponent(skill.name)}`
        : `${SKILL_MANAGER_ROUTE}/skills/${encodeURIComponent(skill.name)}/${action}`,
      { method: action === 'uninstall' ? 'DELETE' : 'POST' },
    ))
  }

  return <section className="dsm-page">
    <header className="dsm-hero">
      <div><p className="dsm-kicker">{t('kicker')}</p><h2>{t('title')}</h2><p>{t('intro')}</p></div>
      <div className="dsm-count"><strong>{snapshot?.skills.length ?? '—'}</strong><span>{t('installed')}</span></div>
    </header>
    <div className="dsm-toolbar">
      <div className="dsm-actions">
        <button className="dsm-button" data-primary="true" disabled={busy} onClick={() => { triggerUpload('folder', null) }}>{t('chooseFolder')}</button>
        <button className="dsm-button" disabled={busy} onClick={() => { triggerUpload('zip', null) }}>{t('chooseZip')}</button>
        <button className="dsm-button" disabled={busy} onClick={() => { void load() }}>{t('refresh')}</button>
      </div>
      <input className="dsm-search" value={query} placeholder={t('search')} onChange={event => { setQuery(event.target.value) }} />
      <input ref={zipInput} className="dsm-hidden-input" type="file" accept=".zip,application/zip" onChange={onZip} />
      <input ref={folderInput} className="dsm-hidden-input" type="file" multiple onChange={onFolder} {...({ webkitdirectory: '' } as object)} />
    </div>
    {notice === null ? null : <div className="dsm-notice" data-kind={notice.kind}>{notice.text}</div>}
    <div className="dsm-grid">
      {snapshot === null ? <div className="dsm-empty">{t('loading')}</div> : filtered.length === 0 ? <div className="dsm-empty">{t('empty')}</div> : filtered.map(skill =>
        <SkillCard key={`${skill.name}:${skill.status}:${skill.path ?? skill.provider}`} skill={skill} busy={busy} t={t}
          onUpload={triggerUpload} onAction={runAction} />)}
    </div>
  </section>
}

function SkillCard(props: {
  skill: SkillManagerItem
  busy: boolean
  t: Injected['t']
  onUpload(kind: 'folder' | 'zip', replace: string | null): void
  onAction(skill: SkillManagerItem, action: 'enable' | 'disable' | 'uninstall'): void
}): ReactNode {
  const { skill, busy, t, onUpload, onAction } = props
  return <article className="dsm-card" data-managed={skill.managed ? 'true' : undefined}>
    <div className="dsm-card-head"><div><h3>{skill.name}</h3><p>{skill.description}</p></div><div className="dsm-badges">
      <span className="dsm-badge" data-tone={skill.managed ? 'brand' : undefined}>{skill.managed ? t('managed') : t('readOnly')}</span>
      <span className="dsm-badge">{skill.status === 'active' ? t('active') : skill.status === 'disabled' ? t('disabled') : skill.source}</span>
      {!skill.effective && skill.status === 'active' ? <span className="dsm-badge">{t('shadowed')}</span> : null}
    </div></div>
    <dl className="dsm-meta"><dt>{t('source')}</dt><dd>{skill.source}</dd><dt>{t('provider')}</dt><dd>{skill.provider}</dd><dt>{t('invocation')}</dt><dd>{skill.modelInvocable ? t('model') : '—'} · {skill.userInvocable ? t('user') : '—'}</dd></dl>
    {skill.managed ? <div className="dsm-card-actions">
      <button className="dsm-button" disabled={busy} onClick={() => { onUpload('folder', skill.name) }}>{t('updateFolder')}</button>
      <button className="dsm-button" disabled={busy} onClick={() => { onUpload('zip', skill.name) }}>{t('updateZip')}</button>
      <button className="dsm-button" disabled={busy} onClick={() => { onAction(skill, skill.status === 'disabled' ? 'enable' : 'disable') }}>{skill.status === 'disabled' ? t('enable') : t('disable')}</button>
      <button className="dsm-button" data-danger="true" disabled={busy} onClick={() => { onAction(skill, 'uninstall') }}>{t('uninstall')}</button>
    </div> : null}
  </article>
}

function requireInjected(props: Props): Injected {
  if (props.t === undefined) throw new Error('skill-manager settings section mounted without injection')
  return { t: props.t }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  let value: unknown
  try { value = await response.json() } catch { value = undefined }
  if (!response.ok) {
    const message = typeof value === 'object' && value !== null && 'error' in value && typeof value.error === 'string'
      ? value.error
      : 'Skill 管理请求失败。'
    throw new Error(message)
  }
  return value as T
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
