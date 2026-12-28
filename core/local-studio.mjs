/**
 * Harness-agnostic Kentaur AI Studio local core.
 *
 * Shared by the MCP stdio server and the standalone local web UI. Reuses the
 * same workspace-scoped target discovery, isolated preview-origin server,
 * and hardened Chromium screenshot capture as the native DSH plugin, without
 * requiring DeepSeek Harness services.
 *
 * @module kentaur-ai-studio/core/local-studio
 */

import { readFileSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import path from 'node:path'

import { normalizeConfig } from '../host/config.js'
import { createDynamicPortRegistry, sanitizeTargetPath, validateTargetPort } from '../host/allowlist.js'
import { startPreviewOriginManager } from '../host/preview-origin.js'
import {
  discoverWorkspaceEntry,
  readWorkspaceManifest,
  resolveTargetsForSession,
} from '../host/workspace.js'
import { captureLoopbackScreenshot, createCaptureLimiter } from '../host/screenshot.js'
import { DEFAULT_CAPTURE_DIR, writeCapturePng } from '../host/capture-store.js'

const PACKAGE_JSON = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
export const KENTAUR_AI_STUDIO_VERSION = PACKAGE_JSON.version
export const LOCAL_STUDIO_PREFIX = '/kentaur-ai-studio'
export const LOCAL_SESSION_ID = 'local'
export const MCP_SERVER_NAME = 'kentaur-ai-studio'

const TARGET_CACHE_TTL_MS = 10000
const MAX_BODY_BYTES = 24576
const UI_HTML_URL = new URL('../ui/index.html', import.meta.url)

function localConnection() {
  return {
    admit() {
      return { peer: { id: 'kentaur-ai-studio-local' } }
    },
  }
}

function localCtx(workspace) {
  return {
    get(name) {
      if (name !== 'sessions') return undefined
      return {
        get(id) {
          if (id !== LOCAL_SESSION_ID) return undefined
          return { header: { cwd: workspace } }
        },
      }
    },
  }
}

function sendJson(res, status, value, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(value), 'utf8')
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  })
  res.end(body)
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  const body = Buffer.from(String(text), 'utf8')
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve) => {
    const chunks = []
    let total = 0
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      resolve(value)
    }
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        finish({ ok: false, status: 413, reason: 'request body too large' })
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim()
        const parsed = raw ? JSON.parse(raw) : {}
        finish({ ok: true, body: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {} })
      } catch {
        finish({ ok: false, status: 400, reason: 'invalid JSON body' })
      }
    })
    req.on('error', () => finish({ ok: false, status: 400, reason: 'body read error' }))
  })
}

function headerOf(req, name) {
  const value = req?.headers?.[String(name).toLowerCase()]
  return Array.isArray(value) ? value[0] : value
}

function requireLoopbackHost(req) {
  const host = String(headerOf(req, 'host') || '')
  const hostname = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.split(':')[0]
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1'
}

function sameOriginPost(req) {
  const origin = headerOf(req, 'origin')
  const host = headerOf(req, 'host')
  if (!origin || !host) return false
  try {
    const parsed = new URL(origin)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.host === host.toLowerCase() : false
  } catch {
    return false
  }
}

/**
 * Create a workspace-scoped local studio core.
 * @param {{ workspace?: string, config?: object, targetCacheTtlMs?: number, captureDir?: string }} options
 */
export function createLocalStudio(options = {}) {
  const workspace = path.resolve(options.workspace || process.env.KENTAUR_AI_STUDIO_WORKSPACE || process.cwd())
  const config = normalizeConfig(options.config || {})
  const sessionId = LOCAL_SESSION_ID
  const captureDir = options.captureDir || process.env.KENTAUR_AI_STUDIO_CAPTURE_DIR || DEFAULT_CAPTURE_DIR
  const ctx = localCtx(workspace)
  const connection = localConnection()
  const captureLimiter = createCaptureLimiter({
    maxConcurrent: config.screenshot.maxConcurrent,
    maxPending: config.screenshot.maxPending,
    waitTimeoutMs: config.screenshot.timeoutMs,
  })
  const dynamicAllowedPorts = createDynamicPortRegistry({ ttlMs: config.proxy.dynamicPortTtlMs })
  const activeChildren = new Set()
  const cache = new Map()
  const inflight = new Map()
  const ttlMs = Number.isFinite(options.targetCacheTtlMs) ? Math.max(0, options.targetCacheTtlMs) : TARGET_CACHE_TTL_MS
  let disposed = false
  let previewManagerPromise = null

  async function ensurePreviewServer() {
    if (disposed) throw new Error('local studio is disposed')
    if (previewManagerPromise === null) {
      previewManagerPromise = startPreviewOriginManager({
        proxyConfig: config.proxy,
        previewConfig: config.preview,
        getDynamicAllowedPorts: () => dynamicAllowedPorts.toSet(),
        log: () => {},
      })
      previewManagerPromise.catch(() => { previewManagerPromise = null })
    }
    return previewManagerPromise
  }

  async function assertWorkspace() {
    const stat = await fs.stat(workspace)
    if (!stat.isDirectory()) throw new Error(`workspace is not a directory: ${workspace}`)
    return fs.realpath(workspace)
  }

  async function resolveTargets(forceRefresh = false) {
    const realWorkspace = await assertWorkspace()
    if (!forceRefresh && ttlMs > 0) {
      const hit = cache.get(realWorkspace)
      if (hit && hit.expiresAt > Date.now()) return hit.data
      const pending = inflight.get(realWorkspace)
      if (pending) return pending
    }
    const task = (async () => {
      const resolved = await resolveTargetsForSession({
        ctx,
        sessionId,
        proxyConfig: config.proxy,
        cwdOverride: realWorkspace,
        onDynamicPorts: (ports) => {
          for (const port of ports) dynamicAllowedPorts.add([port])
        },
      })
      const data = {
        ok: true,
        projectName: resolved.projectName,
        workspace: realWorkspace,
        hasWorkspace: resolved.hasWorkspace,
        defaultTargetId: resolved.defaultTargetId,
        targets: resolved.targets,
        capabilities: {
          allowMutations: config.proxy.allowMutations,
          screenshot: config.screenshot.enabled,
          forwardCookies: config.screenshot.forwardCookies,
          localCore: true,
          isolatedPreviewOrigin: true,
        },
      }
      cache.set(realWorkspace, { expiresAt: Date.now() + ttlMs, data })
      return data
    })()
    inflight.set(realWorkspace, task)
    try {
      return await task
    } finally {
      inflight.delete(realWorkspace)
    }
  }

  async function resolvePreviewTarget(input) {
    const request = input && typeof input === 'object' ? input : {}
    let target = null
    if (typeof request.targetId === 'string' && request.targetId.trim() !== '') {
      const resolved = await resolveTargets(false)
      target = (resolved.targets || []).find((item) => item.id === request.targetId.trim()) || null
      if (!target && request.kind !== 'port' && request.kind !== 'workspace') throw new Error('unknown preview target')
    }
    const kind = target ? target.kind : request.kind
    if (kind === 'port') {
      const rawPort = target ? target.port : request.port
      const portCheck = validateTargetPort(rawPort, config.proxy, { dynamicAllowedPorts: dynamicAllowedPorts.toSet() })
      if (!portCheck.ok) throw new Error(portCheck.reason)
      dynamicAllowedPorts.refresh(portCheck.port)
      return { kind: 'port', port: portCheck.port }
    }
    if (kind === 'workspace') {
      const realWorkspace = await assertWorkspace()
      const manifest = await readWorkspaceManifest(realWorkspace)
      const entry = await discoverWorkspaceEntry(realWorkspace, manifest.manifestEntry)
      if (!entry) throw new Error('no web index.html found in workspace')
      return { kind: 'workspace', workspaceRootDir: entry.rootDir, sessionId }
    }
    throw new Error('preview target must be a workspace index or validated local port')
  }

  async function createPreview(input, parentOrigin) {
    const target = await resolvePreviewTarget(input)
    const manager = await ensurePreviewServer()
    return manager.createPreview({ target, parentOrigin })
  }

  async function capture(args = {}) {
    if (!config.screenshot.enabled) return { ok: false, error: 'screenshot capture is disabled' }
    const resolved = await resolveTargets(false)
    const targets = Array.isArray(resolved.targets) ? resolved.targets : []
    let target = null
    if (typeof args.targetId === 'string' && args.targetId.trim() !== '') {
      target = targets.find((item) => item.id === args.targetId.trim()) || null
    } else if (resolved.defaultTargetId) {
      target = targets.find((item) => item.id === resolved.defaultTargetId) || null
    } else if (targets.length === 1) {
      target = targets[0]
    }
    if (!target) {
      return {
        ok: false,
        error: resolved.hasWorkspace
          ? 'no unambiguous preview target; call kentaur_ai_studio_targets and pass targetId explicitly'
          : 'no active workspace found',
        targets: targets.map((item) => ({ id: item.id, label: item.label, confidence: item.confidence })),
      }
    }
    const pathCheck = sanitizeTargetPath(args.path || target.defaultPath || '/')
    if (!pathCheck.ok) return { ok: false, error: pathCheck.reason }

    let release
    try {
      release = await captureLimiter.acquire()
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'screenshot limiter unavailable' }
    }
    try {
      const realWorkspace = await assertWorkspace()
      const common = {
        targetPath: pathCheck.path,
        width: args.width,
        height: args.height,
        deviceScaleFactor: 1,
        scrollX: 0,
        scrollY: 0,
        colorScheme: args.colorScheme === 'light' ? 'light' : 'dark',
        config: config.screenshot,
        activeChildren,
      }
      let shot
      if (target.kind === 'workspace') {
        const manifest = await readWorkspaceManifest(realWorkspace)
        const entry = await discoverWorkspaceEntry(realWorkspace, manifest.manifestEntry)
        if (!entry) return { ok: false, error: 'no web index.html found in workspace' }
        shot = await captureLoopbackScreenshot({ ...common, workspaceRootDir: entry.rootDir })
      } else {
        const portCheck = validateTargetPort(target.port, config.proxy, {
          dynamicAllowedPorts: dynamicAllowedPorts.toSet(),
        })
        if (!portCheck.ok) return { ok: false, error: portCheck.reason }
        dynamicAllowedPorts.refresh(portCheck.port)
        shot = await captureLoopbackScreenshot({ ...common, port: portCheck.port })
      }
      if (!shot.ok) return { ok: false, error: shot.reason, status: shot.status }
      const base64 = shot.dataUrl.slice(shot.dataUrl.indexOf(',') + 1)
      const filePath = await writeCapturePng(
        captureDir,
        `${sessionId}-${Date.now()}.png`,
        Buffer.from(base64, 'base64'),
        { maxFiles: config.screenshot.retentionMaxFiles, maxAgeMs: config.screenshot.retentionMaxAgeMs },
      )
      return {
        ok: true,
        path: filePath,
        mediaType: 'image/png',
        width: shot.width,
        height: shot.height,
        bytes: shot.bytes,
        colorScheme: shot.colorScheme,
        dataUrl: shot.dataUrl,
        target: {
          id: target.id,
          label: target.label,
          kind: target.kind,
          port: target.port ?? null,
          path: pathCheck.path,
        },
      }
    } finally {
      release()
    }
  }

  async function dispose() {
    if (disposed) return
    disposed = true
    for (const child of activeChildren) {
      try {
        if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL')
        else child.kill('SIGKILL')
      } catch {
        /* ignore */
      }
    }
    activeChildren.clear()
    captureLimiter.clear()
    dynamicAllowedPorts.clear()
    cache.clear()
    inflight.clear()
    if (previewManagerPromise !== null) {
      try {
        const manager = await previewManagerPromise
        await manager.close()
      } catch {
        /* ignore */
      }
      previewManagerPromise = null
    }
  }

  return {
    workspace,
    sessionId,
    config,
    resolveTargets,
    createPreview,
    capture,
    ensurePreviewServer,
    dispose,
    get uiPrefix() { return LOCAL_STUDIO_PREFIX },
  }
}

/**
 * Start the harness-agnostic local web UI for a workspace.
 * @param {{ workspace?: string, port?: number, host?: string, config?: object, studio?: object }} options
 */
export async function startLocalStudioUi(options = {}) {
  const studio = options.studio || createLocalStudio(options)
  const host = options.host || '127.0.0.1'
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    throw new Error('Kentaur AI Studio local UI must bind to a loopback host')
  }
  const html = await fs.readFile(UI_HTML_URL, 'utf8')
  let uiUrl = ''

  const server = http.createServer(async (req, res) => {
    if (!requireLoopbackHost(req)) {
      sendJson(res, 403, { ok: false, error: 'loopback host required' })
      return
    }
    const url = new URL(String(req.url || '/'), 'http://127.0.0.1')
    const method = String(req.method || 'GET').toUpperCase()
    try {
      if (url.pathname === '/' || url.pathname === `${LOCAL_STUDIO_PREFIX}/ui`) {
        if (method !== 'GET' && method !== 'HEAD') {
          sendText(res, 405, 'method not allowed')
          return
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': String(Buffer.byteLength(html)),
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'X-Content-Type-Options': 'nosniff',
        })
        res.end(method === 'HEAD' ? undefined : html)
        return
      }
      if (url.pathname === `${LOCAL_STUDIO_PREFIX}/api/health`) {
        const preview = await studio.ensurePreviewServer().catch(() => null)
        sendJson(res, 200, {
          ok: true,
          name: 'Kentaur AI Studio',
          version: KENTAUR_AI_STUDIO_VERSION,
          mode: 'local-mcp-core',
          workspace: studio.workspace,
          uiUrl,
          previewPort: preview ? preview.port : null,
          capabilities: {
            proxy: true,
            screenshot: studio.config.screenshot.enabled,
            websocket: true,
            isolatedPreviewOrigin: true,
          },
        })
        return
      }
      if (url.pathname === `${LOCAL_STUDIO_PREFIX}/api/targets`) {
        const resolved = await studio.resolveTargets(url.searchParams.get('refresh') === '1')
        sendJson(res, 200, { ...resolved, uiUrl })
        return
      }
      if (url.pathname === `${LOCAL_STUDIO_PREFIX}/api/preview`) {
        if (method !== 'POST') {
          sendText(res, 405, 'method not allowed')
          return
        }
        if (!sameOriginPost(req) || headerOf(req, 'x-kentaur-ai-studio') !== '1') {
          sendJson(res, 403, { ok: false, error: 'same-origin request with x-kentaur-ai-studio: 1 is required' })
          return
        }
        const parsed = await readJsonBody(req)
        if (!parsed.ok) {
          sendJson(res, parsed.status, { ok: false, error: parsed.reason })
          return
        }
        const parentOrigin = headerOf(req, 'origin')
        try {
          const preview = await studio.createPreview(parsed.body, parentOrigin)
          sendJson(res, 200, { ok: true, ...preview })
        } catch (error) {
          sendJson(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
        return
      }
      if (url.pathname === `${LOCAL_STUDIO_PREFIX}/api/screenshot`) {
        if (method !== 'POST') {
          sendText(res, 405, 'method not allowed')
          return
        }
        if (!sameOriginPost(req) || headerOf(req, 'x-kentaur-ai-studio') !== '1') {
          sendJson(res, 403, { ok: false, error: 'same-origin request with x-kentaur-ai-studio: 1 is required' })
          return
        }
        const parsed = await readJsonBody(req)
        if (!parsed.ok) {
          sendJson(res, parsed.status, { ok: false, error: parsed.reason })
          return
        }
        const result = await studio.capture(parsed.body)
        sendJson(res, result.ok ? 200 : 400, result)
        return
      }
      sendJson(res, 404, { ok: false, error: 'not found' })
    } catch (error) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    }
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(Number.isInteger(options.port) ? options.port : 0, host, resolve)
  })
  const address = server.address()
  const boundPort = address && typeof address === 'object' ? address.port : options.port
  uiUrl = `http://${host === '::1' ? '[::1]' : host}:${boundPort}/`
  return {
    server,
    studio,
    url: uiUrl,
    port: boundPort,
    async close() {
      await new Promise((resolve) => {
        try { server.close(() => resolve()) } catch { resolve() }
        try { server.closeAllConnections?.() } catch { /* ignore */ }
      })
      await studio.dispose()
    },
  }
}
