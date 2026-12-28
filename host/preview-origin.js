/**
 * Isolated preview-origin server for Kentaur AI Studio.
 *
 * Each preview target gets a dedicated hostname-based origin (`<id>.localhost`
 * locally, or `<id>.<preview.baseDomain>` behind a configured wildcard reverse
 * proxy). The preview origin is deliberately separate from the studio/DSH origin:
 *   - untrusted preview pages cannot read or modify the studio or Harness DOM,
 *     cookies, or same-origin APIs;
 *   - the preview is served at `/` with no HTML/JS/CSS URL rewriting; only the
 *     tiny bridge <script> tag is injected into HTML documents;
 *   - WebSocket/HMR upgrades pass directly to the target at `/`;
 *   - the listener binds loopback only and accepts only hosts registered in the
 *     active preview map, with same-origin checks for mutations/upgrades.
 *
 * @module kentaur-ai-studio/host/preview-origin
 */

import crypto from 'node:crypto'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'

import { headerOf, sameOrigin } from './auth.js'
import { sanitizeTargetPath, validateTargetPort } from './allowlist.js'
import { buildBridgeScript } from './bridge-script.js'
import { isSafeWorkspaceRelPath } from './workspace.js'

const LOOPBACK_HOST = '127.0.0.1'
const BASE_PARSE_ORIGIN = ['http:', '', LOOPBACK_HOST].join('/')
export const PREVIEW_BRIDGE_PATH = '/__kentaur_ai_studio_bridge.js'

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
])

const STRIPPED_RESPONSE_HEADERS = new Set([
  ...HOP_BY_HOP_HEADERS,
  'x-frame-options',
  'content-security-policy',
  'content-security-policy-report-only',
  'service-worker-allowed',
  'refresh',
])

const DSH_COOKIE_RE = /^(?:__host-|__secure-|dsh[_-]|better-auth|session_token|caddy|cf_)/i

const DEFAULT_MIME = 'application/octet-stream'
const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.htm', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.cjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.wasm', 'application/wasm'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.xml', 'application/xml; charset=utf-8'],
])

function sendText(res, status, text) {
  const body = Buffer.from(String(text), 'utf8')
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

function isLoopbackAddress(address) {
  const value = String(address || '').replace(/^::ffff:/, '')
  return value === '::1' || value === '127.0.0.1' || value.startsWith('127.')
}

/** Remove DSH/SSO/gateway cookies before forwarding to an untrusted previewed app. */
export function filterInboundCookies(rawCookieHeader) {
  if (typeof rawCookieHeader !== 'string' || rawCookieHeader.trim() === '') return ''
  const kept = []
  for (const part of rawCookieHeader.split(';')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const eq = trimmed.indexOf('=')
    const name = eq === -1 ? trimmed : trimmed.slice(0, eq).trim()
    if (!name || DSH_COOKIE_RE.test(name)) continue
    kept.push(trimmed)
  }
  return kept.join('; ')
}

/** Keep only preview-app cookies, stripping Domain so cookies stay host-only on the preview origin. */
export function filterSetCookieHeaders(rawSetCookie) {
  const list = Array.isArray(rawSetCookie) ? rawSetCookie : [rawSetCookie]
  const out = []
  for (const raw of list) {
    if (typeof raw !== 'string' || !raw.trim()) continue
    const segments = raw.split(';').map((s) => s.trim()).filter(Boolean)
    if (segments.length === 0) continue
    const pair = segments[0]
    const eq = pair.indexOf('=')
    const name = eq === -1 ? '' : pair.slice(0, eq).trim()
    if (!name || DSH_COOKIE_RE.test(name)) continue
    const attrs = segments.slice(1).filter((attr) => !attr.toLowerCase().startsWith('domain='))
    if (!attrs.some((a) => a.toLowerCase().startsWith('path='))) attrs.push('Path=/')
    if (!attrs.some((a) => a.toLowerCase().startsWith('samesite='))) attrs.push('SameSite=Lax')
    out.push([pair, ...attrs].join('; '))
  }
  return out
}

/**
 * Rewrite a same-target loopback redirect to a relative path on the preview origin;
 * reject cross-origin/cross-port/non-HTTP redirects.
 */
export function rewritePreviewLocationHeader(rawLocation, targetPort, currentPath = '/') {
  if (typeof rawLocation !== 'string') return { ok: false, reason: 'empty redirect location' }
  const loc = rawLocation.trim()
  if (!loc || /[\u0000-\u001f\u007f\\]/.test(loc)) return { ok: false, reason: 'redirect location contains forbidden control characters' }
  let resolved
  try {
    resolved = new URL(loc, `${['http:', '', `${LOOPBACK_HOST}:${targetPort}`].join('/')}${currentPath.startsWith('/') ? currentPath : '/'}`)
  } catch {
    return { ok: false, reason: 'unparseable redirect location' }
  }
  if (resolved.protocol !== 'http:') return { ok: false, reason: `blocked non-http redirect scheme (${resolved.protocol})` }
  if (resolved.username !== '' || resolved.password !== '') return { ok: false, reason: 'blocked redirect carrying URL credentials' }
  const host = resolved.hostname.toLowerCase().replace(/\.$/, '')
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
  const resolvedPort = resolved.port ? Number(resolved.port) : 80
  if (!isLoopback || resolvedPort !== targetPort) {
    return { ok: false, reason: `blocked cross-origin or cross-port redirect to ${host}:${resolvedPort}` }
  }
  return { ok: true, location: `${resolved.pathname}${resolved.search}${resolved.hash}` }
}

/** Inject only the preview bridge script tag into HTML; leave all other bytes untouched. */
export function injectBridgeScript(html, bridgePath = PREVIEW_BRIDGE_PATH) {
  const input = String(html ?? '')
  const tag = `<script src="${bridgePath}" data-kentaur-ai-studio-ui="1"></script>`
  if (input.includes('data-kentaur-ai-studio-ui="1"')) return input
  const head = /<head\b[^>]*>/i.exec(input)
  if (head) {
    const idx = head.index + head[0].length
    return input.slice(0, idx) + tag + input.slice(idx)
  }
  const htmlTag = /<html\b[^>]*>/i.exec(input)
  if (htmlTag) {
    const idx = htmlTag.index + htmlTag[0].length
    return input.slice(0, idx) + tag + input.slice(idx)
  }
  const bodyEnd = /<\/body>/i.exec(input)
  if (bodyEnd) return input.slice(0, bodyEnd.index) + tag + input.slice(bodyEnd.index)
  return input + tag
}

export function normalizeParentOrigin(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return ''
  try {
    const url = new URL(raw.trim())
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.origin !== url.href.replace(/\/$/, '')) return ''
    return url.origin
  } catch {
    return ''
  }
}

function rejectUpgrade(socket, status, reason) {
  const body = `${reason}\n`
  const response =
    `HTTP/1.1 ${status} ${status === 403 ? 'Forbidden' : status === 404 ? 'Not Found' : status === 400 ? 'Bad Request' : 'Service Unavailable'}\r\n` +
    'Content-Type: text/plain; charset=utf-8\r\n' +
    `Content-Length: ${Buffer.byteLength(body)}\r\n` +
    'Connection: close\r\n\r\n' +
    body
  try {
    socket.end(response)
  } catch {
    try { socket.destroy() } catch { /* ignore */ }
  }
}

function hostnameOfHostHeader(value) {
  if (typeof value !== 'string' || value.trim() === '') return ''
  try {
    return new URL(`http://${value.trim()}`).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/**
 * Start the isolated preview-origin listener and return a manager used by both
 * the DSH plugin and the standalone local UI core.
 */
export async function startPreviewOriginManager(options = {}) {
  const proxyConfig = options.proxyConfig
  const previewConfig = options.previewConfig || {}
  const getDynamicAllowedPorts = typeof options.getDynamicAllowedPorts === 'function' ? options.getDynamicAllowedPorts : () => undefined
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const log = typeof options.log === 'function' ? options.log : () => {}
  const ttlMs = Number.isFinite(previewConfig.ttlMs) && previewConfig.ttlMs >= 60000 ? previewConfig.ttlMs : 1800000
  const maxPreviews = Number.isInteger(previewConfig.maxPreviews) && previewConfig.maxPreviews > 0 ? previewConfig.maxPreviews : 100
  const baseDomain = typeof previewConfig.baseDomain === 'string' && previewConfig.baseDomain !== '' ? previewConfig.baseDomain : ''
  const publicScheme = previewConfig.publicScheme === 'https' ? 'https' : 'http'
  const sessions = new Map()
  const byHost = new Map()
  const sockets = new Set()
  let boundPort = 0

  const removeSession = (id) => {
    const session = sessions.get(id)
    if (!session) return
    sessions.delete(id)
    byHost.delete(session.hostname)
  }
  const prune = () => {
    const cutoff = now() - ttlMs
    for (const [id, session] of sessions) {
      if (session.lastUsedAt < cutoff) removeSession(id)
    }
  }
  const evictOldest = () => {
    const oldest = [...sessions.values()].sort((a, b) => a.lastUsedAt - b.lastUsedAt)[0]
    if (oldest) removeSession(oldest.id)
  }
  const lookup = (req) => {
    prune()
    if (!isLoopbackAddress(req.socket?.remoteAddress)) return { ok: false, status: 403, reason: 'loopback preview connection required' }
    const hostname = hostnameOfHostHeader(headerOf(req, 'host'))
    const session = hostname ? byHost.get(hostname) : null
    if (!session) return { ok: false, status: 403, reason: 'unknown preview origin' }
    session.lastUsedAt = now()
    return { ok: true, session }
  }
  const originForHostname = (hostname) => baseDomain !== ''
    ? `${publicScheme}://${hostname}`
    : `http://${hostname}:${boundPort}`

  const createPreview = async ({ target, parentOrigin }) => {
    prune()
    while (sessions.size >= maxPreviews) evictOldest()
    const parent = normalizeParentOrigin(parentOrigin)
    if (parent === '') throw new Error('valid parent origin is required for preview creation')
    if (!target || typeof target !== 'object') throw new Error('preview target is required')
    let normalizedTarget
    if (target.kind === 'port') {
      const portCheck = validateTargetPort(target.port, proxyConfig, { dynamicAllowedPorts: getDynamicAllowedPorts() })
      if (!portCheck.ok) throw new Error(portCheck.reason)
      normalizedTarget = { kind: 'port', port: portCheck.port }
    } else if (target.kind === 'workspace') {
      if (typeof target.workspaceRootDir !== 'string' || !path.isAbsolute(target.workspaceRootDir)) {
        throw new Error('workspace preview requires an absolute workspaceRootDir')
      }
      const realRoot = await fs.realpath(target.workspaceRootDir)
      normalizedTarget = { kind: 'workspace', workspaceRootDir: realRoot, sessionId: typeof target.sessionId === 'string' ? target.sessionId : '' }
    } else {
      throw new Error('unsupported preview target kind')
    }
    let id
    do { id = crypto.randomBytes(12).toString('hex') } while (sessions.has(id))
    const hostname = baseDomain !== '' ? `${id}.${baseDomain}` : `${id}.localhost`
    const origin = originForHostname(hostname)
    const session = {
      id,
      hostname,
      origin,
      parentOrigin: parent,
      target: normalizedTarget,
      bridgeScript: buildBridgeScript(parent),
      createdAt: now(),
      lastUsedAt: now(),
    }
    sessions.set(id, session)
    byHost.set(hostname, session)
    return { id, origin, url: `${origin}/`, host: hostname }
  }

  const serveBridge = (req, res, session) => {
    const method = String(req.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD')
      sendText(res, 405, 'method not allowed')
      return
    }
    const body = Buffer.from(session.bridgeScript, 'utf8')
    res.writeHead(200, {
      'Content-Type': 'text/javascript; charset=utf-8',
      'Content-Length': String(body.length),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(method === 'HEAD' ? undefined : body)
  }

  const serveWorkspace = async (req, res, session, parsed) => {
    const method = String(req.method || 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD')
      sendText(res, 405, 'preview mutations are not supported for static workspaces')
      return
    }
    let pathname
    try {
      pathname = decodeURIComponent(parsed.pathname)
    } catch {
      sendText(res, 400, 'malformed preview path')
      return
    }
    if (pathname === '/' || pathname.endsWith('/')) pathname += 'index.html'
    const rel = pathname.replace(/^\/+/, '')
    if (!isSafeWorkspaceRelPath(rel)) {
      sendText(res, 403, 'forbidden workspace path')
      return
    }
    const root = session.target.workspaceRootDir
    try {
      const realTarget = await fs.realpath(path.resolve(root, rel))
      if (realTarget !== root && !realTarget.startsWith(root + path.sep)) {
        sendText(res, 403, 'forbidden workspace path')
        return
      }
      const stat = await fs.stat(realTarget)
      if (!stat.isFile()) {
        sendText(res, 404, 'not found')
        return
      }
      let body = await fs.readFile(realTarget)
      const ext = path.extname(realTarget).toLowerCase()
      const contentType = MIME_TYPES.get(ext) || DEFAULT_MIME
      if (contentType.includes('text/html')) {
        body = Buffer.from(injectBridgeScript(body.toString('utf8')), 'utf8')
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': String(body.length),
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(method === 'HEAD' ? undefined : body)
    } catch {
      sendText(res, 404, 'not found')
    }
  }

  const proxyPort = (req, res, session, parsed) => {
    const method = String(req.method || 'GET').toUpperCase()
    const isReadMethod = method === 'GET' || method === 'HEAD'
    if (!isReadMethod && proxyConfig.allowMutations !== true) {
      res.setHeader?.('Allow', 'GET, HEAD')
      sendText(res, 405, 'preview proxy is read-only (set proxy.allowMutations: true to enable POST/PUT/DELETE)')
      return
    }
    if (String(headerOf(req, 'service-worker') || '').toLowerCase() === 'script') {
      sendText(res, 403, 'service worker registration is blocked inside Kentaur AI Studio preview')
      return
    }
    if (!isReadMethod) {
      const origin = headerOf(req, 'origin')
      const host = headerOf(req, 'host')
      const site = String(headerOf(req, 'sec-fetch-site') ?? '').toLowerCase()
      const ok = (site === 'same-origin' || require_origin_match(origin, host, session))
      if (!ok) {
        sendText(res, 403, 'cross-site preview writes require same-origin Origin or Sec-Fetch-Site evidence')
        return
      }
    }
    const portCheck = validateTargetPort(session.target.port, proxyConfig, { dynamicAllowedPorts: getDynamicAllowedPorts() })
    if (!portCheck.ok) {
      sendText(res, portCheck.status, portCheck.reason)
      return
    }
    let rawTargetPath = `${parsed.pathname || '/'}${parsed.search || ''}`
    const safePath = sanitizeTargetPath(rawTargetPath)
    if (!safePath.ok) {
      sendText(res, 400, safePath.reason)
      return
    }
    // Strip UI cache-buster only; never alter path/query text otherwise.
    try {
      const u = new URL(safePath.path, BASE_PARSE_ORIGIN)
      if (u.searchParams.has('_kas')) {
        u.searchParams.delete('_kas')
        rawTargetPath = `${u.pathname}${u.search}`
      } else {
        rawTargetPath = safePath.path
      }
    } catch {
      rawTargetPath = safePath.path
    }
    const port = portCheck.port
    const upstreamOrigin = proxyConfig.upstreamOrigin || `http://${LOOPBACK_HOST}:${port}`
    const upstreamHeaders = {}
    for (const [k, v] of Object.entries(req.headers || {})) {
      const lower = k.toLowerCase()
      if (HOP_BY_HOP_HEADERS.has(lower)) continue
      if (lower === 'host' || lower === 'accept-encoding' || lower === 'origin' || lower === 'referer') continue
      if (lower.startsWith('x-forwarded-') || lower === 'forwarded' || lower === 'x-real-ip') continue
      if (lower === 'authorization') continue
      if (lower === 'cookie') {
        const filtered = filterInboundCookies(Array.isArray(v) ? v.join('; ') : String(v || ''))
        if (filtered) upstreamHeaders.cookie = filtered
        continue
      }
      upstreamHeaders[lower] = v
    }
    upstreamHeaders.host = `${LOOPBACK_HOST}:${port}`
    upstreamHeaders['accept-encoding'] = 'identity'
    if (!isReadMethod) upstreamHeaders.origin = upstreamOrigin
    if (req.headers?.referer) upstreamHeaders.referer = `${upstreamOrigin}${rawTargetPath}`

    const upstreamReq = http.request({
      hostname: LOOPBACK_HOST,
      port,
      method,
      path: rawTargetPath,
      headers: upstreamHeaders,
      timeout: proxyConfig.requestTimeoutMs,
    }, (upstreamRes) => {
      const status = upstreamRes.statusCode || 502
      const contentType = String(upstreamRes.headers['content-type'] || '')
      const isHtml = contentType.toLowerCase().includes('text/html')
      const outHeaders = {}
      for (const [k, v] of Object.entries(upstreamRes.headers)) {
        const lower = k.toLowerCase()
        if (STRIPPED_RESPONSE_HEADERS.has(lower) || v === undefined) continue
        if (lower === 'content-length' && isHtml) continue
        if (lower === 'content-encoding' && isHtml) continue
        if (lower === 'location' && typeof v === 'string') {
          const loc = rewritePreviewLocationHeader(v, port, rawTargetPath)
          if (!loc.ok) {
            upstreamRes.resume()
            log(`preview redirect blocked on :${port}: ${loc.reason}`)
            sendText(res, 502, loc.reason)
            return
          }
          outHeaders.location = loc.location
          continue
        }
        if (lower === 'set-cookie') {
          const filtered = filterSetCookieHeaders(v)
          if (filtered.length > 0) outHeaders['set-cookie'] = filtered
          continue
        }
        outHeaders[lower] = v
      }
      outHeaders['cache-control'] = 'no-store'
      outHeaders['referrer-policy'] = 'no-referrer'
      outHeaders['x-content-type-options'] = 'nosniff'
      if (!isHtml) {
        res.writeHead(status, outHeaders)
        if (method === 'HEAD') {
          upstreamRes.resume()
          res.end()
          return
        }
        let streamedBytes = 0
        let failed = false
        upstreamRes.on('data', (chunk) => {
          streamedBytes += chunk.length
          if (streamedBytes > proxyConfig.maxResponseBytes) {
            failed = true
            upstreamRes.destroy()
            res.destroy()
          }
        })
        upstreamRes.on('error', () => { if (!failed) res.destroy() })
        upstreamRes.pipe(res)
        return
      }
      const chunks = []
      let total = 0
      let aborted = false
      upstreamRes.on('data', (chunk) => {
        total += chunk.length
        if (total > proxyConfig.maxResponseBytes) {
          aborted = true
          upstreamRes.destroy()
          if (!res.headersSent) sendText(res, 502, 'upstream response exceeded maximum preview size limit')
          return
        }
        chunks.push(chunk)
      })
      upstreamRes.on('end', () => {
        if (aborted || res.headersSent) return
        const original = Buffer.concat(chunks).toString('utf8')
        const body = Buffer.from(injectBridgeScript(original), 'utf8')
        outHeaders['content-type'] = 'text/html; charset=utf-8'
        outHeaders['content-length'] = String(body.length)
        res.writeHead(status, outHeaders)
        res.end(method === 'HEAD' ? undefined : body)
      })
      upstreamRes.on('error', () => { if (!res.headersSent) sendText(res, 502, 'upstream response stream failed') })
    })
    upstreamReq.on('timeout', () => {
      upstreamReq.destroy()
      if (!res.headersSent) sendText(res, 504, `upstream ${LOOPBACK_HOST}:${port} timed out`)
    })
    upstreamReq.on('error', (err) => {
      if (!res.headersSent) {
        const msg = err && err.code === 'ECONNREFUSED'
          ? `Nothing is listening on ${LOOPBACK_HOST}:${port}. Start your dev server on that port first.`
          : `Failed to reach ${LOOPBACK_HOST}:${port}`
        sendText(res, 502, msg)
      }
    })
    if (isReadMethod) upstreamReq.end()
    else req.pipe(upstreamReq)
  }

  const require_origin_match = (origin, host, session) => {
    if (typeof origin !== 'string' || origin === '') return false
    try {
      const parsed = new URL(origin)
      if (parsed.origin !== session.origin) return false
      if (typeof host !== 'string' || host === '') return false
      return parsed.host === host.toLowerCase()
    } catch {
      return false
    }
  }

  const server = http.createServer(async (req, res) => {
    try {
      const found = lookup(req)
      if (!found.ok) {
        sendText(res, found.status, found.reason)
        return
      }
      const { session } = found
      let parsed
      try {
        parsed = new URL(String(req.url || '/'), session.origin)
      } catch {
        sendText(res, 400, 'malformed preview URL')
        return
      }
      if (parsed.pathname === PREVIEW_BRIDGE_PATH) {
        serveBridge(req, res, session)
        return
      }
      if (session.target.kind === 'workspace') {
        await serveWorkspace(req, res, session, parsed)
        return
      }
      proxyPort(req, res, session, parsed)
    } catch (error) {
      if (!res.headersSent) sendText(res, 500, error instanceof Error ? error.message : 'preview error')
      else res.destroy()
    }
  })

  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })

  server.on('upgrade', (req, socket, head) => {
    const found = lookup(req)
    if (!found.ok) {
      rejectUpgrade(socket, found.status, found.reason)
      return
    }
    const { session } = found
    if (session.target.kind !== 'port') {
      rejectUpgrade(socket, 404, 'static workspace preview has no WebSocket target')
      return
    }
    const origin = headerOf(req, 'origin')
    if (typeof origin !== 'string' || origin !== session.origin) {
      rejectUpgrade(socket, 403, 'preview WebSocket requires the exact preview Origin')
      return
    }
    const portCheck = validateTargetPort(session.target.port, proxyConfig, { dynamicAllowedPorts: getDynamicAllowedPorts() })
    if (!portCheck.ok) {
      rejectUpgrade(socket, portCheck.status, portCheck.reason)
      return
    }
    const port = portCheck.port
    const safePath = sanitizeTargetPath(String(req.url || '/'))
    if (!safePath.ok) {
      rejectUpgrade(socket, 400, safePath.reason)
      return
    }
    const upstreamOrigin = proxyConfig.upstreamOrigin || `http://${LOOPBACK_HOST}:${port}`
    const lines = [`GET ${safePath.path} HTTP/1.1`, `Host: ${LOOPBACK_HOST}:${port}`]
    for (const [k, v] of Object.entries(req.headers || {})) {
      const lower = k.toLowerCase()
      if (lower === 'host' || lower === 'connection' || lower === 'upgrade') continue
      if (lower === 'origin' || lower === 'referer') continue
      if (lower === 'authorization') continue
      if (lower.startsWith('x-forwarded-') || lower === 'forwarded' || lower === 'x-real-ip') continue
      if (lower === 'cookie') {
        const filtered = filterInboundCookies(Array.isArray(v) ? v.join('; ') : String(v || ''))
        if (filtered) lines.push(`Cookie: ${filtered}`)
        continue
      }
      if (v === undefined || v === null) continue
      if (Array.isArray(v)) for (const item of v) lines.push(`${k}: ${item}`)
      else lines.push(`${k}: ${v}`)
    }
    lines.push(`Origin: ${upstreamOrigin}`, 'Connection: Upgrade', 'Upgrade: websocket', '', '')
    const requestHead = Buffer.from(lines.join('\r\n'), 'utf8')
    let upstream
    let connected = false
    try {
      upstream = net.connect({ host: LOOPBACK_HOST, port })
    } catch {
      rejectUpgrade(socket, 502, 'failed to reach upstream websocket')
      return
    }
    const closeBoth = () => {
      try { upstream.destroy() } catch { /* ignore */ }
      try { socket.destroy() } catch { /* ignore */ }
    }
    upstream.setNoDelay(true)
    socket.setNoDelay?.(true)
    upstream.on('connect', () => {
      connected = true
      upstream.write(requestHead)
      if (head && head.length > 0) upstream.write(head)
      socket.pipe(upstream)
      upstream.pipe(socket)
    })
    upstream.on('error', () => {
      if (!connected) rejectUpgrade(socket, 502, `failed to connect to upstream websocket on ${LOOPBACK_HOST}:${port}`)
      else closeBoth()
    })
    upstream.on('close', () => { try { socket.destroy() } catch { /* ignore */ } })
    socket.on('error', () => { try { upstream.destroy() } catch { /* ignore */ } })
    socket.on('close', () => { try { upstream.destroy() } catch { /* ignore */ } })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(Number.isInteger(previewConfig.port) ? previewConfig.port : 0, LOOPBACK_HOST, resolve)
  })
  const address = server.address()
  boundPort = address && typeof address === 'object' ? address.port : 0

  return {
    port: boundPort,
    createPreview,
    removePreview: removeSession,
    getPreview(id) {
      const session = sessions.get(id)
      return session ? { id: session.id, origin: session.origin, url: `${session.origin}/`, host: session.hostname, parentOrigin: session.parentOrigin } : null
    },
    list() {
      prune()
      return [...sessions.values()].map((s) => ({ id: s.id, origin: s.origin, host: s.hostname, target: s.target }))
    },
    async close() {
      await new Promise((resolve) => {
        try { server.close(() => resolve()) } catch { resolve() }
        for (const socket of sockets) {
          try { socket.destroy() } catch { /* ignore */ }
        }
        try { server.closeAllConnections?.() } catch { /* ignore */ }
        try { server.closeIdleConnections?.() } catch { /* ignore */ }
      })
      sockets.clear()
      sessions.clear()
      byHost.clear()
    },
  }
}
