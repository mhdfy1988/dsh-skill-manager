/** Host-side API for non-invasive file-based Skill lifecycle management. */

import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import type {} from '@deepseek-ai/dsh-skill'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import z from '@deepseek-ai/schemastery'
import { SkillBundleError } from './skill-bundle.ts'
import { SkillStore } from './skill-store.ts'
import type { SkillApiError, SkillArchiveMetadata } from './types.ts'
import { SKILL_MANAGER_ROUTE } from './types.ts'

export type * from './types.ts'
export { SkillStore } from './skill-store.ts'
export { SkillBundleError, validateSkillBundle } from './skill-bundle.ts'

export const name = 'skill-manager'
export const inject = ['skills', 'webServer']

export interface Config {
  dshHome?: string
  maxArchiveBytes?: number
}

export const Config = z.object({
  dshHome: z.string(),
  maxArchiveBytes: z.number().min(1).default(12 * 1024 * 1024),
})

export function apply(ctx: Context, config: Config = {}): void {
  const maxArchiveBytes = config.maxArchiveBytes ?? 12 * 1024 * 1024
  if (!Number.isSafeInteger(maxArchiveBytes) || maxArchiveBytes < 1) {
    throw new TypeError('skill-manager: maxArchiveBytes must be a positive safe integer')
  }
  const store = new SkillStore(ctx.skills, resolveDshHome(config.dshHome))
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: SKILL_MANAGER_ROUTE,
    handler: async (req, res) => { await handleRequest(ctx, store, maxArchiveBytes, req, res) },
  }), 'skill-manager: lifecycle API')
  ctx.effect(() => {
    void store.initialize()
    return () => {}
  }, 'skill-manager: storage roots')
}

async function handleRequest(
  ctx: Context,
  store: SkillStore,
  maxArchiveBytes: number,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://skill-manager.local')
  const relative = url.pathname.slice(SKILL_MANAGER_ROUTE.length)
  try {
    if (req.method === 'GET' && (relative === '' || relative === '/skills')) {
      sendJson(res, 200, await store.list())
      return
    }
    if (!isSameOriginMutation(req)) {
      req.resume()
      sendJson(res, 403, { error: '需要同源请求。' } satisfies SkillApiError)
      return
    }
    if (req.method === 'POST' && relative === '/archive') {
      const sourceKind = parseSourceKind(url.searchParams.get('source'))
      const replaceName = url.searchParams.get('replace') ?? undefined
      const archive = await readBody(req, maxArchiveBytes)
      const metadata: SkillArchiveMetadata = {
        sourceKind,
        ...(replaceName === undefined ? {} : { replaceName }),
      }
      sendJson(res, replaceName === undefined ? 201 : 200, await store.install(archive, metadata))
      return
    }
    const action = /^\/skills\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(enable|disable)$/.exec(relative)
    if (req.method === 'POST' && action !== null) {
      const skillName = action[1]
      const operation = action[2]
      if (skillName === undefined || operation === undefined) throw new SkillBundleError('Skill 操作路径无效。')
      sendJson(res, 200, operation === 'enable' ? await store.enable(skillName) : await store.disable(skillName))
      return
    }
    const removal = /^\/skills\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(relative)
    if (req.method === 'DELETE' && removal?.[1] !== undefined) {
      sendJson(res, 200, await store.uninstall(removal[1]))
      return
    }
    sendJson(res, 404, { error: '未找到 Skill 管理接口。' } satisfies SkillApiError)
  } catch (error) {
    if (error instanceof SkillBundleError || error instanceof RequestBodyError) {
      sendJson(res, error instanceof RequestBodyError ? error.status : 400, { error: error.message } satisfies SkillApiError)
      return
    }
    ctx.logger.warn(error instanceof Error ? error : new Error(String(error)))
    sendJson(res, 500, { error: 'Skill 管理操作失败。' } satisfies SkillApiError)
  }
}

class RequestBodyError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

async function readBody(req: IncomingMessage, maxBytes: number): Promise<Uint8Array> {
  const declared = req.headers['content-length']
  if (declared !== undefined && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    req.resume()
    throw new RequestBodyError(`安装包超过 ${String(maxBytes)} 字节限制。`, 413)
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array)
    size += buffer.byteLength
    if (size > maxBytes) throw new RequestBodyError(`安装包超过 ${String(maxBytes)} 字节限制。`, 413)
    chunks.push(buffer)
  }
  if (size === 0) throw new RequestBodyError('安装包为空。')
  return Buffer.concat(chunks)
}

function parseSourceKind(value: string | null): SkillArchiveMetadata['sourceKind'] {
  if (value === 'folder' || value === 'zip') return value
  throw new RequestBodyError('source 必须是 folder 或 zip。')
}

function isSameOriginMutation(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  if (origin === undefined) return true
  const host = req.headers.host
  if (host === undefined) return false
  try {
    const parsed = new URL(origin)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host === host
  } catch {
    return false
  }
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = Buffer.from(JSON.stringify(value))
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Length': String(body.byteLength),
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

export default apply
