/** Browser settings page for manager-owned Skill lifecycle operations. */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import { zipSync } from 'fflate/browser'
import type { ConnectionHandle, SessionId, SkillEntry } from '@deepseek-ai/dsh-api-remotes/client'
import type { ClientContext, ISessions } from '@deepseek-ai/dsh-client-runtime/client'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { SkillManagerItem, SkillManagerSnapshot, SkillMutationResult } from '../types.ts'
import { SKILL_MANAGER_ROUTE } from '../types.ts'
import { installStyles } from './styles.ts'

const NS = 'settings.skill-manager'

const en = {
  nav: 'Skills', kicker: 'SKILL MANAGER', title: 'Skill library', intro: 'The current session catalog comes from Harness. Lifecycle actions apply only to Skills installed by this manager.',
  available: 'SESSION', managedCount: 'MANAGED', sessionTitle: 'Current session Skills', managedTitle: 'Manager-owned user Skills', noSession: 'Select a session to inspect its official Skill catalog.', sessionLoading: 'Loading the session catalog…', sessionEmpty: 'This session has no user-invocable Skills.',
  chooseFolder: 'Install folder', chooseZip: 'Install ZIP', search: 'Search Skills', loading: 'Loading managed Skills…', empty: 'No matching manager-owned Skills.',
  managed: 'MANAGED', sessionSkill: 'AVAILABLE', active: 'USER ROOT ACTIVE', disabled: 'DISABLED', source: 'Source', provider: 'Provider', invocation: 'Invocation', model: 'model', user: 'user', userOnly: 'user only', currentSession: 'Session',
  updateFolder: 'Update folder', updateZip: 'Update ZIP', disable: 'Disable', enable: 'Enable', uninstall: 'Uninstall', refresh: 'Refresh', confirmUninstall: 'Uninstall this manager-owned Skill? Its files will move to the manager trash.',
} as const

const zh: Record<keyof typeof en, string> = {
  nav: '技能', kicker: 'SKILL MANAGER', title: '技能库', intro: '当前会话目录由 Harness 官方接口提供；启停、更新与卸载只作用于本管理器安装的用户技能。',
  available: '会话可用', managedCount: '管理器拥有', sessionTitle: '当前会话可用技能', managedTitle: '管理器拥有的用户技能', noSession: '请选择一个会话，以查看它的官方技能目录。', sessionLoading: '正在读取当前会话技能…', sessionEmpty: '当前会话没有可由用户调用的技能。',
  chooseFolder: '安装文件夹', chooseZip: '安装 ZIP', search: '搜索技能', loading: '正在读取管理器技能…', empty: '没有匹配的管理器技能。',
  managed: '管理器拥有', sessionSkill: '当前可用', active: '用户目录已启用', disabled: '已停用', source: '来源', provider: '提供器', invocation: '调用', model: '模型', user: '用户', userOnly: '仅用户', currentSession: '会话',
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
  listSessionSkills(sessionId: SessionId, signal: AbortSignal): Promise<readonly SkillEntry[]>
}

type Props = Partial<PropsRuntime<'settings.section'> & InjectFace<Injected>>

export const inject = ['slots', 'locale', 'connection', 'sessions']

export function apply(ctx: ClientContext): void {
  installStyles(ctx)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'skill-manager: dictionaries')
  const t = ctx.locale.bind(NS) as Injected['t']
  installNavMarker(ctx, t)
  const skills = (ctx.get('connection') as ConnectionHandle).api.skills
  const sessions = ctx.get('sessions') as ISessions
  const listSessionSkills: Injected['listSessionSkills'] = async (sessionId, signal) => {
    if (sessions.subagentAddress(sessionId) !== undefined) return []
    const { result } = await skills.list({ sessionId }, signal)
    if (!result.ok) throw new Error(`skill.list failed: ${result.error.code}: ${result.error.message}`)
    return result.value.skills
  }
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'skill-manager',
    order: 19,
    label: () => t('nav'),
    inject: (): Injected => ({ t, listSessionSkills }),
  }, SkillManagerSection))
}

function installNavMarker(ctx: ClientContext, t: Injected['t']): void {
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => {}
    const attribute = 'data-dsm-skill-nav'
    const scan = (): void => {
      document.querySelectorAll<HTMLElement>(`[${attribute}]`).forEach(element => { element.removeAttribute(attribute) })
      const label = t('nav').trim()
      document.querySelectorAll<HTMLElement>('[role="dialog"] nav button').forEach(button => {
        if (button.textContent?.trim() === label) button.setAttribute(attribute, 'true')
      })
    }
    const observer = new MutationObserver(scan)
    observer.observe(document.documentElement, { childList: true, characterData: true, subtree: true })
    scan()
    return () => {
      observer.disconnect()
      document.querySelectorAll<HTMLElement>(`[${attribute}]`).forEach(element => { element.removeAttribute(attribute) })
    }
  }, 'skill-manager: settings navigation icon')
}

function SkillManagerSection(props: Props): ReactNode {
  const { t, listSessionSkills, useSessions } = requireInjected(props)
  const currentSessionId = useSessions(state => state.current)
  const currentSessionTitle = useSessions(state => currentSessionId === undefined
    ? undefined
    : state.byId[currentSessionId]?.displayTitle)
  const [snapshot, setSnapshot] = useState<SkillManagerSnapshot | null>(null)
  const [sessionSkills, setSessionSkills] = useState<readonly SkillEntry[] | null>(null)
  const [sessionError, setSessionError] = useState<string | null>(null)
  const [sessionCatalogRevision, setSessionCatalogRevision] = useState(0)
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
  const refreshAll = async (): Promise<void> => {
    await load()
    setSessionCatalogRevision(revision => revision + 1)
  }
  useEffect(() => { void load() }, [])
  useEffect(() => {
    setSessionError(null)
    if (currentSessionId === undefined) {
      setSessionSkills(null)
      return
    }
    const abort = new AbortController()
    setSessionSkills(null)
    void listSessionSkills(currentSessionId, abort.signal).then(
      value => { if (!abort.signal.aborted) setSessionSkills(value) },
      error => { if (!abort.signal.aborted) setSessionError(errorMessage(error)) },
    )
    return () => { abort.abort() }
  }, [currentSessionId, listSessionSkills, sessionCatalogRevision])

  const filteredManaged = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (snapshot === null || normalized.length === 0) return snapshot?.managedSkills ?? []
    return snapshot.managedSkills.filter(skill => `${skill.name} ${skill.description} ${skill.source}`.toLowerCase().includes(normalized))
  }, [query, snapshot])
  const filteredSession = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (sessionSkills === null || normalized.length === 0) return sessionSkills ?? []
    return sessionSkills.filter(skill => `${skill.name} ${skill.description} ${skill.whenToUse ?? ''}`.toLowerCase().includes(normalized))
  }, [query, sessionSkills])

  const mutate = async (operation: () => Promise<SkillMutationResult>): Promise<void> => {
    setBusy(true)
    setNotice(null)
    try {
      const result = await operation()
      setNotice({ kind: 'success', text: result.message })
      await refreshAll()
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
      <div className="dsm-counts">
        <div className="dsm-count"><strong>{currentSessionId === undefined ? '—' : sessionSkills?.length ?? '…'}</strong><span>{t('available')}</span></div>
        <div className="dsm-count"><strong>{snapshot?.managedSkills.length ?? '—'}</strong><span>{t('managedCount')}</span></div>
      </div>
    </header>
    <div className="dsm-search-row">
      <input className="dsm-search" value={query} placeholder={t('search')} onChange={event => { setQuery(event.target.value) }} />
    </div>
    <section className="dsm-library-section">
      <header className="dsm-section-head"><div><p className="dsm-section-kicker">{t('available')}</p><h3>{t('sessionTitle')}</h3></div>{currentSessionTitle === undefined ? null : <span>{t('currentSession')} · {currentSessionTitle}</span>}</header>
      <div className="dsm-grid">
        {currentSessionId === undefined
          ? <div className="dsm-empty">{t('noSession')}</div>
          : sessionError !== null
            ? <div className="dsm-empty" data-kind="error">{sessionError}</div>
            : sessionSkills === null
              ? <div className="dsm-empty">{t('sessionLoading')}</div>
              : filteredSession.length === 0
                ? <div className="dsm-empty">{t('sessionEmpty')}</div>
                : filteredSession.map(skill => <SessionSkillCard key={skill.name} skill={skill} t={t} />)}
      </div>
    </section>
    <section className="dsm-library-section">
      <header className="dsm-section-head"><div><p className="dsm-section-kicker">{t('managedCount')}</p><h3>{t('managedTitle')}</h3></div></header>
      <div className="dsm-toolbar">
      <div className="dsm-actions">
        <button className="dsm-button" disabled={busy} onClick={() => { triggerUpload('folder', null) }}>{t('chooseFolder')}</button>
        <button className="dsm-button" disabled={busy} onClick={() => { triggerUpload('zip', null) }}>{t('chooseZip')}</button>
        <button className="dsm-button" disabled={busy} onClick={() => { void refreshAll() }}>{t('refresh')}</button>
      </div>
      <input ref={zipInput} className="dsm-hidden-input" type="file" accept=".zip,application/zip" onChange={onZip} />
      <input ref={folderInput} className="dsm-hidden-input" type="file" multiple onChange={onFolder} {...({ webkitdirectory: '' } as object)} />
      </div>
      {notice === null ? null : <div className="dsm-notice" data-kind={notice.kind}>{notice.text}</div>}
      <div className="dsm-grid">
      {snapshot === null ? <div className="dsm-empty">{t('loading')}</div> : filteredManaged.length === 0 ? <div className="dsm-empty">{t('empty')}</div> : filteredManaged.map(skill =>
        <ManagedSkillCard key={`${skill.name}:${skill.status}:${skill.path ?? skill.provider}`} skill={skill} busy={busy} t={t}
          onUpload={triggerUpload} onAction={runAction} />)}
      </div>
    </section>
  </section>
}

function SessionSkillCard({ skill, t }: { skill: SkillEntry; t: Injected['t'] }): ReactNode {
  return <article className="dsm-card" data-session="true">
    <div className="dsm-card-head"><div><h3>{skill.name}</h3><p>{skill.description}</p></div><div className="dsm-badges">
      <span className="dsm-badge" data-tone="brand">{t('sessionSkill')}</span>
      <span className="dsm-badge">{skill.modelInvocable ? `${t('model')} + ${t('user')}` : t('userOnly')}</span>
    </div></div>
    {skill.whenToUse === undefined ? null : <p className="dsm-when">{skill.whenToUse}</p>}
  </article>
}

function ManagedSkillCard(props: {
  skill: SkillManagerItem
  busy: boolean
  t: Injected['t']
  onUpload(kind: 'folder' | 'zip', replace: string | null): void
  onAction(skill: SkillManagerItem, action: 'enable' | 'disable' | 'uninstall'): void
}): ReactNode {
  const { skill, busy, t, onUpload, onAction } = props
  return <article className="dsm-card" data-managed="true">
    <div className="dsm-card-head"><div><h3>{skill.name}</h3><p>{skill.description}</p></div><div className="dsm-badges">
      <span className="dsm-badge" data-tone="brand">{t('managed')}</span>
      <span className="dsm-badge">{skill.status === 'active' ? t('active') : t('disabled')}</span>
    </div></div>
    <dl className="dsm-meta"><dt>{t('source')}</dt><dd>{skill.source}</dd><dt>{t('provider')}</dt><dd>{skill.provider}</dd><dt>{t('invocation')}</dt><dd>{skill.modelInvocable ? t('model') : '—'} · {skill.userInvocable ? t('user') : '—'}</dd></dl>
    <div className="dsm-card-actions">
      <button className="dsm-button" disabled={busy} onClick={() => { onUpload('folder', skill.name) }}>{t('updateFolder')}</button>
      <button className="dsm-button" disabled={busy} onClick={() => { onUpload('zip', skill.name) }}>{t('updateZip')}</button>
      <button className="dsm-button" disabled={busy} onClick={() => { onAction(skill, skill.status === 'disabled' ? 'enable' : 'disable') }}>{skill.status === 'disabled' ? t('enable') : t('disable')}</button>
      <button className="dsm-button" data-danger="true" disabled={busy} onClick={() => { onAction(skill, 'uninstall') }}>{t('uninstall')}</button>
    </div>
  </article>
}

function requireInjected(props: Props): Injected & Pick<PropsRuntime<'settings.section'>, 'useSessions'> {
  if (props.t === undefined || props.listSessionSkills === undefined || props.useSessions === undefined) {
    throw new Error('skill-manager settings section mounted without injection')
  }
  return { t: props.t, listSessionSkills: props.listSessionSkills, useSessions: props.useSessions }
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
