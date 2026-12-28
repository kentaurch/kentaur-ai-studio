/**
 * Kentaur AI Studio (`kentaur-ai-studio`) by Kentaur Soft Inc. — Host half.
 *
 * Registers same-origin, connection-admitted, workspace-scoped studio routes:
 *   - GET  /kentaur-ai-studio/api/health
 *   - GET  /kentaur-ai-studio/api/targets?session=<id>&refresh=1
 *   - POST /kentaur-ai-studio/api/preview        (create isolated preview origin)
 *   - POST /kentaur-ai-studio/api/screenshot
 * Previewed apps are served from a separate `<id>.localhost` / configured
 * preview-domain origin by `host/preview-origin.js`, not from the DSH origin.
 *
 * @module kentaur-ai-studio
 */

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { normalizeConfig } from './host/config.js'
import { authorizeRequest, headerOf } from './host/auth.js'
import {
  checkListenerLoopback,
  createDynamicPortRegistry,
  sanitizeTargetPath,
  validateSessionId,
  validateTargetPort,
} from './host/allowlist.js'
import {
  discoverWorkspaceEntry,
  readWorkspaceManifest,
  resolveSessionCwd,
  resolveTargetsForSession,
} from './host/workspace.js'
import { filterInboundCookies, startPreviewOriginManager } from './host/preview-origin.js'
import { captureLoopbackScreenshot, createCaptureLimiter, findChromiumBinary } from './host/screenshot.js'
import { DEFAULT_CAPTURE_DIR, writeCapturePng } from './host/capture-store.js'

export const name = 'kentaur-ai-studio'
export const inject = ['webServer', 'connection']

const VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
const LOOPBACK_HOST = '127.0.0.1'
const BASE_PARSE_ORIGIN = ['http:', '', LOOPBACK_HOST].join('/')
const TARGET_CACHE_TTL_MS = 10000

const PREFIX = '/kentaur-ai-studio'
const HEALTH_PATH = `${PREFIX}/api/health`
const TARGETS_PATH = `${PREFIX}/api/targets`
const SCREENSHOT_PATH = `${PREFIX}/api/screenshot`
const PREVIEW_API_PATH = `${PREFIX}/api/preview`

const JSON_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  Pragma: 'no-cache',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
})

function sendJson(res, status, value, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(value), 'utf8')
  res.writeHead(status, { ...JSON_HEADERS, ...extraHeaders, 'Content-Length': String(body.length) })
  res.end(body)
}

function readJsonBody(req, maxBytes = 24576) {
  return new Promise((resolve) => {
    const chunks = []
    let total = 0
    let done = false
    const finish = (result) => {
      if (done) return
      done = true
      resolve(result)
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
        finish({ ok: true, body: parsed && typeof parsed === 'object' ? parsed : {} })
      } catch {
        finish({ ok: false, status: 400, reason: 'invalid JSON body' })
      }
    })
    req.on('error', () => finish({ ok: false, status: 400, reason: 'body read error' }))
  })
}

export function apply(ctx, rawConfig) {
  let origin = ''
  try {
    origin = ctx.webServer.getOrigin()
  } catch {
    origin = ''
  }

  // Dynamically block DSH's own listener port alongside universal/host blocks
  const config = normalizeConfig(rawConfig, { listenerOrigin: origin })
  const log = (line) => {
    try {
      ctx.logger?.info?.(`kentaur-ai-studio: ${line}`)
    } catch {
      /* ignore */
    }
  }
  const warn = (line) => {
    try {
      ctx.logger?.warn?.(`kentaur-ai-studio: ${line}`)
    } catch {
      /* ignore */
    }
  }

  const listener = checkListenerLoopback(origin, {
    requireLoopbackListener: config.proxy.requireLoopbackListener,
  })
  const proxyEnabled = listener.ok === true
  if (!proxyEnabled) {
    warn(`preview proxy disabled: ${listener.reason}`)
  }
  const captureDir = process.env.KENTAUR_AI_STUDIO_CAPTURE_DIR || DEFAULT_CAPTURE_DIR

  // TTL-bound dynamic workspace ports, capture limiter, target cache, and cleanup
  const dynamicAllowedPorts = createDynamicPortRegistry({ ttlMs: config.proxy.dynamicPortTtlMs })
  const captureLimiter = createCaptureLimiter({
    maxConcurrent: config.screenshot.maxConcurrent,
    maxPending: config.screenshot.maxPending,
    waitTimeoutMs: config.screenshot.timeoutMs,
  })
  const activeChromiumChildren = new Set()
  const targetCache = new Map()
  const targetInflight = new Map()
  let previewManagerPromise = null

  // Dispose running Chromium processes, upstream WebSocket routes, queues, and caches on unload
  ctx.effect(
    () => () => {
      for (const child of activeChromiumChildren) {
        try {
          if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL')
          else child.kill('SIGKILL')
        } catch {
          /* ignore */
        }
      }
      activeChromiumChildren.clear()
      captureLimiter.clear()
      dynamicAllowedPorts.clear()
      targetCache.clear()
      targetInflight.clear()
      if (previewManagerPromise !== null) {
        const pending = previewManagerPromise
        previewManagerPromise = null
        return pending.then((manager) => manager.close()).catch(() => {})
      }
      return undefined
    },
    'kentaur-ai-studio: cleanup',
  )

  const registerDynamicPorts = (ports) => {
    for (const raw of ports || []) {
      const p = Number(raw)
      if (!Number.isInteger(p) || p < 1024 || p > 65535) continue
      dynamicAllowedPorts.add([p])
    }
  }

  const ensurePreviewManager = () => {
    if (previewManagerPromise === null) {
      previewManagerPromise = startPreviewOriginManager({
        proxyConfig: config.proxy,
        previewConfig: config.preview,
        getDynamicAllowedPorts: () => dynamicAllowedPorts.toSet(),
        log,
      })
      previewManagerPromise.catch(() => { previewManagerPromise = null })
    }
    return previewManagerPromise
  }

  // Short TTL cache with in-flight de-duplication so UI auto-refresh does not
  // re-scan listeners on every poll; manual refresh bypasses the cache.
  const resolveTargetsCached = async (sessionId, forceRefresh = false) => {
    const key = sessionId || ''
    if (!forceRefresh) {
      const hit = targetCache.get(key)
      if (hit && hit.expiresAt > Date.now()) return hit.data
      const inflight = targetInflight.get(key)
      if (inflight) return inflight
    }
    const task = (async () => {
      const data = await resolveTargetsForSession({
        ctx,
        sessionId,
        proxyConfig: config.proxy,
        onDynamicPorts: registerDynamicPorts,
      })
      if (targetCache.size > 200) targetCache.clear()
      targetCache.set(key, { expiresAt: Date.now() + TARGET_CACHE_TTL_MS, data })
      return data
    })()
    targetInflight.set(key, task)
    try {
      return await task
    } finally {
      if (targetInflight.get(key) === task) targetInflight.delete(key)
    }
  }

  // 1) Health & capabilities endpoint
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: HEALTH_PATH,
        handler: async (req, res) => {
          const auth = authorizeRequest({
            request: req,
            connection: ctx.connection,
            mutating: false,
            allowForwardedHeaders: config.proxy.allowForwardedHeaders,
          })
          if (!auth.ok) {
            sendJson(res, auth.status, { ok: false, message: auth.reason })
            return
          }
          const chromeFound = config.screenshot.enabled
            ? Boolean(await findChromiumBinary(config.screenshot.chromePath, { cacheRoot: config.screenshot.chromiumCacheDir || undefined }))
            : false
          const previewManager = await ensurePreviewManager().catch(() => null)
          sendJson(res, 200, {
            ok: true,
            name: 'Kentaur AI Studio',
            vendor: 'Kentaur Soft Inc.',
            version: VERSION,
            proxy: {
              enabled: proxyEnabled,
              allowMutations: config.proxy.allowMutations,
              streaming: true,
              websocket: proxyEnabled,
              dynamicPortTtlMs: config.proxy.dynamicPortTtlMs,
              reason: listener.reason,
            },
            preview: {
              isolatedOrigin: true,
              port: previewManager ? previewManager.port : null,
              baseDomain: config.preview.baseDomain || null,
              localOriginSuffix: config.preview.baseDomain ? null : '.localhost',
            },
            screenshot: {
              enabled: config.screenshot.enabled && chromeFound,
              busy: captureLimiter.active > 0,
              pending: captureLimiter.pending,
              queueLimit: config.screenshot.maxPending,
              forwardCookies: config.screenshot.forwardCookies,
            },
            tools: {
              enabled: config.tools.enabled,
            },
          })
        },
      }),
    'kentaur-ai-studio: health route',
  )

  // 2) Strictly workspace-scoped target resolution endpoint
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: TARGETS_PATH,
        handler: async (req, res) => {
          const auth = authorizeRequest({
            request: req,
            connection: ctx.connection,
            mutating: false,
            allowForwardedHeaders: config.proxy.allowForwardedHeaders,
          })
          if (!auth.ok) {
            sendJson(res, auth.status, { ok: false, message: auth.reason })
            return
          }
          let rawSid = ''
          let refresh = false
          try {
            const parsed = new URL(String(req.url || '/'), BASE_PARSE_ORIGIN)
            rawSid = (parsed.searchParams.get('session') || '').trim()
            refresh = parsed.searchParams.get('refresh') === '1'
          } catch {
            rawSid = ''
          }
          if (!rawSid) {
            sendJson(res, 200, {
              ok: true,
              sessionId: '',
              projectName: '',
              hasWorkspace: false,
              defaultTargetId: null,
              targets: [],
            })
            return
          }
          const sidCheck = validateSessionId(rawSid)
          if (!sidCheck.ok) {
            sendJson(res, sidCheck.status, { ok: false, message: sidCheck.reason })
            return
          }
          const resolved = await resolveTargetsCached(sidCheck.sessionId, refresh)
          sendJson(res, 200, { ok: true, ...resolved })
        },
      }),
    'kentaur-ai-studio: targets route',
  )

  // 2b) Create an isolated preview-origin endpoint for one validated target
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: PREVIEW_API_PATH,
        handler: async (req, res) => {
          if (String(req.method || '').toUpperCase() !== 'POST') {
            res.setHeader?.('Allow', 'POST')
            sendJson(res, 405, { ok: false, message: 'POST is required' })
            return
          }
          const auth = authorizeRequest({
            request: req,
            connection: ctx.connection,
            mutating: true,
            allowForwardedHeaders: config.proxy.allowForwardedHeaders,
          })
          if (!auth.ok) {
            sendJson(res, auth.status, { ok: false, message: auth.reason })
            return
          }
          if (!proxyEnabled) {
            sendJson(res, 503, { ok: false, message: listener.reason || 'proxy disabled' })
            return
          }
          const parsed = await readJsonBody(req)
          if (!parsed.ok) {
            sendJson(res, parsed.status, { ok: false, message: parsed.reason })
            return
          }
          const body = parsed.body
          const parentOrigin = headerOf(req, 'origin') || origin
          try {
            let target
            const kind = body.kind === 'workspace' ? 'workspace' : 'port'
            if (kind === 'workspace') {
              const sidCheck = validateSessionId(body.sessionId)
              if (!sidCheck.ok) {
                sendJson(res, sidCheck.status, { ok: false, message: sidCheck.reason })
                return
              }
              const cwd = await resolveSessionCwd(ctx, sidCheck.sessionId)
              if (!cwd) {
                sendJson(res, 404, { ok: false, message: 'workspace not found for session' })
                return
              }
              const manifest = await readWorkspaceManifest(cwd)
              const entry = await discoverWorkspaceEntry(cwd, manifest.manifestEntry)
              if (!entry) {
                sendJson(res, 404, { ok: false, message: 'no web index.html found in active session workspace' })
                return
              }
              target = { kind: 'workspace', workspaceRootDir: entry.rootDir, sessionId: sidCheck.sessionId }
            } else {
              const portCheck = validateTargetPort(body.port, config.proxy, {
                dynamicAllowedPorts: dynamicAllowedPorts.toSet(),
              })
              if (!portCheck.ok) {
                sendJson(res, portCheck.status, { ok: false, message: portCheck.reason })
                return
              }
              dynamicAllowedPorts.refresh(portCheck.port)
              target = { kind: 'port', port: portCheck.port }
            }
            const manager = await ensurePreviewManager()
            const preview = await manager.createPreview({ target, parentOrigin })
            sendJson(res, 200, { ok: true, ...preview })
          } catch (error) {
            sendJson(res, 400, { ok: false, message: error instanceof Error ? error.message : String(error) })
          }
        },
      }),
    'kentaur-ai-studio: preview API route',
  )

  // Shared screenshot capture handler for the public API route.
  const handleScreenshotCapture = async (req, res, forced = null) => {
    if (String(req.method || '').toUpperCase() !== 'POST') {
      res.setHeader?.('Allow', 'POST')
      sendJson(res, 405, { ok: false, message: 'POST is required' })
      return
    }
    const auth = authorizeRequest({
      request: req,
      connection: ctx.connection,
      mutating: true,
      allowForwardedHeaders: config.proxy.allowForwardedHeaders,
    })
    if (!auth.ok) {
      sendJson(res, auth.status, { ok: false, message: auth.reason })
      return
    }
    if (!proxyEnabled) {
      sendJson(res, 503, { ok: false, message: listener.reason || 'proxy disabled' })
      return
    }

    const parsed = await readJsonBody(req)
    if (!parsed.ok) {
      sendJson(res, parsed.status, { ok: false, message: parsed.reason })
      return
    }

    const body = parsed.body
    const kind = forced && forced.kind ? forced.kind : (body.kind === 'workspace' ? 'workspace' : 'port')
    const pathCheck = sanitizeTargetPath(body.path || '/')
    if (!pathCheck.ok) {
      sendJson(res, 400, { ok: false, message: pathCheck.reason })
      return
    }

    let release
    try {
      release = await captureLimiter.acquire()
    } catch (err) {
      const code = err && err.code
      if (code === 'QUEUE_FULL' || code === 'QUEUE_TIMEOUT') {
        sendJson(
          res,
          429,
          {
            ok: false,
            message: code === 'QUEUE_FULL'
              ? 'screenshot queue is full; retry shortly'
              : 'timed out waiting for the active screenshot capture; retry shortly',
          },
          { 'Retry-After': '5' },
        )
        return
      }
      throw err
    }

    const rawCookie = String(headerOf(req, 'cookie') || '')
    const forwardedCookies = config.screenshot.forwardCookies ? filterInboundCookies(rawCookie) : ''
    const common = {
      targetPath: pathCheck.path,
      width: body.width,
      height: body.height,
      deviceScaleFactor: body.deviceScaleFactor,
      scrollX: body.scrollX,
      scrollY: body.scrollY,
      colorScheme: body.colorScheme === 'light' ? 'light' : 'dark',
      cookies: forwardedCookies,
      config: config.screenshot,
      activeChildren: activeChromiumChildren,
    }

    try {
      if (kind === 'workspace') {
        const rawSid = forced && forced.kind === 'workspace' ? forced.sessionId : body.sessionId
        const sidCheck = validateSessionId(rawSid)
        if (!sidCheck.ok) {
          sendJson(res, sidCheck.status, { ok: false, message: sidCheck.reason })
          return
        }
        const cwd = await resolveSessionCwd(ctx, sidCheck.sessionId)
        if (!cwd) {
          sendJson(res, 404, { ok: false, message: 'workspace not found for session' })
          return
        }
        const manifest = await readWorkspaceManifest(cwd)
        const entry = await discoverWorkspaceEntry(cwd, manifest.manifestEntry)
        if (!entry) {
          sendJson(res, 404, { ok: false, message: 'no web index.html found in active workspace' })
          return
        }
        const shot = await captureLoopbackScreenshot({
          ...common,
          workspaceRootDir: entry.rootDir,
        })
        if (!shot.ok) {
          sendJson(res, shot.status, { ok: false, message: shot.reason })
          return
        }
        sendJson(res, 200, shot)
        return
      }

      const rawPort = forced && forced.kind === 'port' ? forced.port : body.port
      const portCheck = validateTargetPort(rawPort, config.proxy, {
        dynamicAllowedPorts: dynamicAllowedPorts.toSet(),
      })
      if (!portCheck.ok) {
        sendJson(res, portCheck.status, { ok: false, message: portCheck.reason })
        return
      }
      dynamicAllowedPorts.refresh(portCheck.port)
      // DSH/SSO cookies are always stripped by filterInboundCookies; only
      // app-scoped cookies are forwarded when screenshot.forwardCookies is set.
      const shot = await captureLoopbackScreenshot({
        ...common,
        port: portCheck.port,
      })
      if (!shot.ok) {
        sendJson(res, shot.status, { ok: false, message: shot.reason })
        return
      }
      sendJson(res, 200, shot)
    } finally {
      release()
    }
  }

  // 3) Hardened exact-state Chromium CDP screenshot capture endpoint (single-flight)
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: SCREENSHOT_PATH,
        handler: (req, res) => handleScreenshotCapture(req, res, null),
      }),
    'kentaur-ai-studio: screenshot route',
  )

  // 6) Workspace-scoped agent tools for automation
  if (config.tools.enabled === true) {
    ctx.inject(['tools'], (toolCtx) => {
      const renderJson = (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }]
      const targetsDef = {
        name: 'kentaur_ai_studio_targets',
        description:
          'Discover previewable web-app servers or static index.html entries belonging strictly to the active DeepSeek Harness session workspace. Returns targets with confidence/source metadata and studio capabilities.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {},
        },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: renderJson,
        },
        async execute(_args, exec) {
          const sid = String(exec?.agent?.session?.id || '').trim()
          if (!sid) return { ok: false, error: 'no active session id available' }
          const resolved = await resolveTargetsCached(sid, false)
          return {
            ok: true,
            projectName: resolved.projectName,
            hasWorkspace: resolved.hasWorkspace,
            defaultTargetId: resolved.defaultTargetId,
            targets: resolved.targets,
            capabilities: {
              allowMutations: config.proxy.allowMutations,
              screenshot: config.screenshot.enabled,
              forwardCookies: config.screenshot.forwardCookies,
            },
          }
        },
      }
      toolCtx.effect(() => toolCtx.tools.register(targetsDef), 'kentaur-ai-studio: tool kentaur_ai_studio_targets')

      const screenshotDef = {
        name: 'kentaur_ai_studio_screenshot',
        description:
          'Capture a PNG screenshot of a workspace-scoped web preview target for the active DeepSeek Harness session. Saves the PNG to a host temp path and returns metadata; use read_image on that path to inspect it.',
        parameters: {
          type: 'object',
          additionalProperties: false,
          properties: {
            targetId: { type: 'string', description: 'Optional target id from kentaur_ai_studio_targets; defaults to the confirmed workspace target.' },
            path: { type: 'string', description: 'Optional app route path beginning with / (defaults to the target defaultPath).' },
            width: { type: 'number', description: 'Viewport width in CSS pixels (clamped by server policy).' },
            height: { type: 'number', description: 'Viewport height in CSS pixels (clamped by server policy).' },
            colorScheme: { type: 'string', enum: ['dark', 'light'], description: 'Emulated prefers-color-scheme.' },
          },
        },
        output: {
          schema: { type: 'object', additionalProperties: true },
          render: renderJson,
        },
        async execute(rawArgs, exec) {
          const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {}
          const sid = String(exec?.agent?.session?.id || '').trim()
          if (!sid) return { ok: false, error: 'no active session id available' }
          if (!proxyEnabled) return { ok: false, error: listener.reason || 'preview proxy disabled' }
          const resolved = await resolveTargetsCached(sid, false)
          const targets = Array.isArray(resolved.targets) ? resolved.targets : []
          let target = null
          if (typeof args.targetId === 'string' && args.targetId.trim()) {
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
                : 'no active workspace found for this session',
              targets: targets.map((item) => ({ id: item.id, label: item.label, confidence: item.confidence })),
            }
          }
          const pathCheck = sanitizeTargetPath(args.path || target.defaultPath || '/')
          if (!pathCheck.ok) return { ok: false, error: pathCheck.reason }

          let release
          try {
            release = await captureLimiter.acquire()
          } catch (err) {
            return { ok: false, error: err instanceof Error ? err.message : 'screenshot limiter unavailable' }
          }
          try {
            const common = {
              targetPath: pathCheck.path,
              width: args.width,
              height: args.height,
              deviceScaleFactor: 1,
              scrollX: 0,
              scrollY: 0,
              colorScheme: args.colorScheme === 'light' ? 'light' : 'dark',
              config: config.screenshot,
              activeChildren: activeChromiumChildren,
            }
            let shot
            if (target.kind === 'workspace') {
              const cwd = await resolveSessionCwd(ctx, target.sessionId || sid)
              if (!cwd) return { ok: false, error: 'workspace not found for session' }
              const manifest = await readWorkspaceManifest(cwd)
              const entry = await discoverWorkspaceEntry(cwd, manifest.manifestEntry)
              if (!entry) return { ok: false, error: 'no web index.html found in active workspace' }
              shot = await captureLoopbackScreenshot({ ...common, workspaceRootDir: entry.rootDir })
            } else {
              const portCheck = validateTargetPort(target.port, config.proxy, {
                dynamicAllowedPorts: dynamicAllowedPorts.toSet(),
              })
              if (!portCheck.ok) return { ok: false, error: portCheck.reason }
              dynamicAllowedPorts.refresh(portCheck.port)
              shot = await captureLoopbackScreenshot({ ...common, port: portCheck.port })
            }
            if (!shot.ok) return { ok: false, error: shot.reason }
            const safeSid = sid.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80) || 'session'
            const base64 = shot.dataUrl.slice(shot.dataUrl.indexOf(',') + 1)
            const filePath = await writeCapturePng(
              captureDir,
              `${safeSid}-${Date.now()}.png`,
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
              target: {
                id: target.id,
                label: target.label,
                kind: target.kind,
                port: target.port,
                path: pathCheck.path,
              },
            }
          } finally {
            release()
          }
        },
      }
      toolCtx.effect(() => toolCtx.tools.register(screenshotDef), 'kentaur-ai-studio: tool kentaur_ai_studio_screenshot')
      log('agent tools registered (kentaur_ai_studio_targets, kentaur_ai_studio_screenshot)')
    })
  }

  log(`activated Kentaur AI Studio v${VERSION} by Kentaur Soft Inc.`)
}
