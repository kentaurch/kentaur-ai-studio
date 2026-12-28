/**
 * Authenticated loopback-only HTTP reverse proxy for Kentaur AI Studio live previews.
 *
 * Security & fidelity controls:
 *   - Fail-closed admission via authorizeRequest()
 *   - Strict GET/HEAD default (proxy.allowMutations: false); opt-in mutations
 *     require same-origin Origin/Sec-Fetch-Site evidence
 *   - Strips Service-Worker-Allowed and blocks Service-Worker script registration
 *   - Strips DSH/SSO cookies inbound and scopes Set-Cookie outbound to the preview mount
 *   - Rewrites relative and same-port loopback Location redirects; blocks cross-host/cross-port redirects
 *   - Streams non-document responses (SSE, streaming, binary) without buffering
 *   - Rewrites HTML, CSS, and JS root-absolute URLs for path-mounted previews
 *   - Proxies WebSocket upgrades through `/preview/<port>/__ws__?to=<path>`
 *   - Strips X-Frame-Options, Refresh, and framing-blocking CSP while setting Referrer-Policy: no-referrer
 *
 * @module kentaur-ai-studio/host/proxy
 */

import http from 'node:http'
import net from 'node:net'
import { authorizeRequest, headerOf, sameOrigin, CLIENT_HEADER } from './auth.js'
import { sanitizeTargetPath, validateTargetPort } from './allowlist.js'

const LOOPBACK_HOST = '127.0.0.1'
const BASE_PARSE_ORIGIN = ['http:', '', LOOPBACK_HOST].join('/')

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
  'content-length',
  'content-encoding',
  'service-worker-allowed',
  'refresh',
])

/** Cookie prefixes/names belonging to DSH or SSO gateways that must never reach previewed apps. */
const DSH_COOKIE_RE = /^(?:__host-|__secure-|dsh[_-]|better-auth|session_token|caddy|cf_)/i

/** Parse `/kentaur-ai-studio/preview/<port>/<rest>` into `{ portStr, targetPath }`. */
export function parsePreviewRoute(rawUrl, previewPrefix) {
  let parsed
  try {
    parsed = new URL(String(rawUrl ?? '/'), BASE_PARSE_ORIGIN)
  } catch {
    return { ok: false, status: 400, reason: 'malformed preview URL' }
  }
  const base = previewPrefix.endsWith('/') ? previewPrefix : `${previewPrefix}/`
  if (!parsed.pathname.startsWith(base)) {
    return { ok: false, status: 404, reason: 'not a preview path' }
  }
  const tail = parsed.pathname.slice(base.length)
  const slashIdx = tail.indexOf('/')
  const portStr = slashIdx === -1 ? tail : tail.slice(0, slashIdx)
  const restPath = slashIdx === -1 ? '/' : tail.slice(slashIdx)
  const targetWithQuery = `${restPath || '/'}${parsed.search || ''}`
  const safePath = sanitizeTargetPath(targetWithQuery)
  if (!safePath.ok) {
    return { ok: false, status: 400, reason: safePath.reason }
  }
  return { ok: true, portStr, targetPath: safePath.path }
}

/** Remove the client cache-buster query parameter before forwarding upstream. */
export function stripCacheBuster(rawPath) {
  const input = typeof rawPath === 'string' && rawPath ? rawPath : '/'
  try {
    const parsed = new URL(input, BASE_PARSE_ORIGIN)
    if (!parsed.searchParams.has('_kas')) return input
    parsed.searchParams.delete('_kas')
    return `${parsed.pathname}${parsed.search}`
  } catch {
    return input
  }
}

/**
 * Rewrite an upstream `Location` header into the preview mount when it targets the
 * same loopback port (relative, `../`, or absolute `http://127.0.0.1:<port>/...` /
 * `localhost:<port>` / `[::1]:<port>`). Rejects external hosts, different ports,
 * credentials in URL, or non-HTTP schemes.
 */
export function rewriteLocationHeader(rawLocation, port, mount, currentPath = '/') {
  if (typeof rawLocation !== 'string') return { ok: false, reason: 'empty redirect location' }
  const loc = rawLocation.trim()
  if (!loc || /[\u0000-\u001f\u007f\\]/.test(loc)) {
    return { ok: false, reason: 'redirect location contains forbidden control characters' }
  }

  const baseOrigin = ['http:', '', `${LOOPBACK_HOST}:${port}`].join('/')
  const safeCurrent = currentPath.startsWith('/') ? currentPath : '/'
  let resolved
  try {
    resolved = new URL(loc, `${baseOrigin}${safeCurrent}`)
  } catch {
    return { ok: false, reason: 'unparseable redirect location' }
  }

  if (resolved.protocol !== 'http:') {
    return { ok: false, reason: `blocked non-http redirect scheme (${resolved.protocol})` }
  }
  if (resolved.username !== '' || resolved.password !== '') {
    return { ok: false, reason: 'blocked redirect carrying URL credentials' }
  }

  const host = resolved.hostname.toLowerCase().replace(/\.$/, '')
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
  const resolvedPort = resolved.port ? Number(resolved.port) : 80
  if (!isLoopback || resolvedPort !== port) {
    return {
      ok: false,
      reason: `blocked cross-origin or cross-port redirect to ${host}:${resolvedPort}`,
    }
  }

  const cleanMount = mount.endsWith('/') ? mount.slice(0, -1) : mount
  const dest = `${cleanMount}${resolved.pathname}${resolved.search}${resolved.hash}`
  return { ok: true, location: dest }
}

/** Strip DSH/gateway cookies before forwarding to a previewed loopback app. */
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

/** Scope upstream `Set-Cookie` headers strictly to the preview mount and drop `Domain`. */
export function rewriteSetCookieHeaders(rawSetCookie, mount) {
  const list = Array.isArray(rawSetCookie) ? rawSetCookie : [rawSetCookie]
  const cleanMount = mount.endsWith('/') ? mount : `${mount}/`
  const out = []
  for (const raw of list) {
    if (typeof raw !== 'string' || !raw.trim()) continue
    const segments = raw.split(';').map((s) => s.trim()).filter(Boolean)
    if (segments.length === 0) continue
    const pair = segments[0]
    const eq = pair.indexOf('=')
    const name = eq === -1 ? '' : pair.slice(0, eq).trim()
    // Refuse cookies attempting to impersonate __Host- or DSH/SSO session names
    if (!name || DSH_COOKIE_RE.test(name)) continue
    const attrs = segments.slice(1).filter((attr) => {
      const lower = attr.toLowerCase()
      return !lower.startsWith('domain=') && !lower.startsWith('path=')
    })
    attrs.push(`Path=${cleanMount}`)
    if (!attrs.some((a) => a.toLowerCase().startsWith('samesite='))) {
      attrs.push('SameSite=Lax')
    }
    out.push([pair, ...attrs].join('; '))
  }
  return out
}

function prefixMountPath(mount, relPath) {
  if (relPath === mount || relPath.startsWith(`${mount}/`) || relPath.startsWith(`${mount}?`)) return relPath
  return `${mount}${relPath}`
}

/** Rewrite root-relative `url(/...)` and `@import "/..."` references inside CSS. */
export function rewriteCssForPreview(css, previewMount) {
  const mount = previewMount.endsWith('/') ? previewMount.slice(0, -1) : previewMount
  if (typeof css !== 'string' || !css) return css
  return css
    .replace(/url\(\s*(["']?)(\/(?!\/)[^"')]*)\1\s*\)/gi, (_m, quote, rel) => {
      const next = prefixMountPath(mount, rel)
      return `url(${quote}${next}${quote})`
    })
    .replace(/@import\s+(["'])(\/(?!\/)[^"']*)\1/gi, (_m, quote, rel) => {
      return `@import ${quote}${prefixMountPath(mount, rel)}${quote}`
    })
}

/** Rewrite root-absolute ES module / worker import specifiers inside JavaScript. */
export function rewriteJsForPreview(js, previewMount) {
  const mount = previewMount.endsWith('/') ? previewMount.slice(0, -1) : previewMount
  if (typeof js !== 'string' || !js) return js
  const replaceSpecifier = (quote, rel) => `${quote}${prefixMountPath(mount, rel)}${quote}`
  let out = js
  // `import ... from "/x"`, `export ... from "/x"`
  out = out.replace(/(\b(?:import|export)\b[^"'`;]*?\bfrom\s*)(["'])(\/(?!\/)[^"']*)\2/g, (_m, head, quote, rel) => {
    return `${head}${replaceSpecifier(quote, rel)}`
  })
  // dynamic `import("/x")`
  out = out.replace(/(\bimport\s*\(\s*)(["'])(\/(?!\/)[^"']*)\2(\s*\))/g, (_m, head, quote, rel, tail) => {
    return `${head}${replaceSpecifier(quote, rel)}${tail}`
  })
  // side-effect `import "/x"`
  out = out.replace(/(\bimport\s+)(["'])(\/(?!\/)[^"']*)\2/g, (_m, head, quote, rel) => {
    return `${head}${replaceSpecifier(quote, rel)}`
  })
  // `importScripts("/x")`, `new Worker("/x")`, `new SharedWorker("/x")`
  out = out.replace(
    /(\b(?:importScripts|Worker|SharedWorker)\s*\(\s*)(["'])(\/(?!\/)[^"']*)\2/g,
    (_m, head, quote, rel) => `${head}${replaceSpecifier(quote, rel)}`,
  )
  return out
}

function rewriteSrcset(value, mount) {
  return value
    .split(',')
    .map((entry) => {
      const m = entry.match(/^(\s*)(\/(?!\/)\S*)([\s\S]*)$/)
      if (!m) return entry
      return `${m[1]}${prefixMountPath(mount, m[2])}${m[3]}`
    })
    .join(',')
}

/**
 * Rewrite root-relative HTML attributes (`src="/"`, `href="/"`, `action="/"`,
 * unquoted variants, `srcset`, inline CSS), rewrite meta-refresh targets, and
 * inject the live-studio bridge script early in <head> so its URL shims run
 * before application scripts.
 */
export function rewriteHtmlForPreview(html, previewMount, bridgePath) {
  const mount = previewMount.endsWith('/') ? previewMount.slice(0, -1) : previewMount
  const shouldSkip = (relPath) =>
    relPath.startsWith(`${mount}/`) || relPath === mount || relPath === bridgePath

  let out = String(html ?? '')
  out = out.replace(/\b(href|src|action|poster)=("|')(\/(?!\/)[^"']*)\2/gi, (match, attr, quote, relPath) => {
    if (shouldSkip(relPath)) return match
    return `${attr}=${quote}${mount}${relPath}${quote}`
  })
  out = out.replace(/\b(href|src|action|poster)=(\/(?!\/)[^\s"'=<>`]+)/gi, (match, attr, relPath) => {
    if (shouldSkip(relPath)) return match
    return `${attr}=${mount}${relPath}`
  })
  out = out.replace(/\bsrcset=(?:"([^"]*)"|'([^']*)')/gi, (_match, dq, sq) => {
    const quote = dq !== undefined ? '"' : "'"
    const value = dq !== undefined ? dq : sq
    return `srcset=${quote}${rewriteSrcset(value, mount)}${quote}`
  })
  out = out.replace(/\bstyle=(?:"([^"]*)"|'([^']*)')/gi, (match, dq, sq) => {
    const quote = dq !== undefined ? '"' : "'"
    const value = dq !== undefined ? dq : sq
    if (!/url\(\s*["']?\//i.test(value)) return match
    return `style=${quote}${rewriteCssForPreview(value, mount)}${quote}`
  })
  // <meta http-equiv="refresh" content="0;url=/path">
  out = out.replace(
    /(<meta\b[^>]*http-equiv=["']?refresh["']?[^>]*content=["']?[^"'>]*?url=)(\/(?!\/)[^"';\s>]*)/gi,
    (_m, head, rel) => `${head}${prefixMountPath(mount, rel)}`,
  )

  const bridgeTag = `<script src="${bridgePath}" data-kentaur-ai-studio-ui="1"></script>`
  if (!out.includes(`src="${bridgePath}"`) && !out.includes(`src='${bridgePath}'`)) {
    if (/<head\b[^>]*>/i.test(out)) {
      out = out.replace(/<head\b[^>]*>/i, (m) => `${m}${bridgeTag}`)
    } else if (/<html\b[^>]*>/i.test(out)) {
      out = out.replace(/<html\b[^>]*>/i, (m) => `${m}${bridgeTag}`)
    } else if (/<\/body>/i.test(out)) {
      out = out.replace(/<\/body>/i, `${bridgeTag}</body>`)
    } else if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `${bridgeTag}</head>`)
    } else {
      out += bridgeTag
    }
  }
  return out
}

function sendText(res, status, text) {
  const body = Buffer.from(text, 'utf8')
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

function mutationEvidenceIsSameOrigin(req) {
  const site = String(headerOf(req, 'sec-fetch-site') ?? '').toLowerCase()
  if (site === 'cross-site' || site === 'same-site') return false
  const origin = headerOf(req, 'origin')
  if (origin !== undefined) return sameOrigin(origin, headerOf(req, 'host')) === true
  if (site === 'same-origin') return true
  if (headerOf(req, CLIENT_HEADER) === '1') return true
  return false
}

/** Create the preview proxy route handler. */
export function createPreviewProxyHandler(options) {
  const {
    connection,
    proxyConfig,
    proxyEnabled,
    proxyDisabledReason,
    previewPrefix,
    bridgePath,
    getDynamicAllowedPorts = () => undefined,
    onInternalRequest = null,
    log = () => {},
  } = options

  return function handlePreviewProxy(req, res) {
    const method = String(req.method || 'GET').toUpperCase()

    // Mount-scoped internal studio endpoint (receives preview-scoped app cookies)
    if (typeof onInternalRequest === 'function' && method === 'POST') {
      const internalRoute = parsePreviewRoute(req.url, previewPrefix)
      if (internalRoute.ok && internalRoute.targetPath.split('?')[0] === '/__kas_screenshot') {
        if (!proxyEnabled) {
          sendText(res, 503, proxyDisabledReason || 'preview proxy disabled')
          return
        }
        const internalPort = validateTargetPort(internalRoute.portStr, proxyConfig, {
          dynamicAllowedPorts: getDynamicAllowedPorts(),
        })
        if (!internalPort.ok) {
          sendText(res, internalPort.status, internalPort.reason)
          return
        }
        Promise.resolve(onInternalRequest(req, res, { kind: 'port', port: internalPort.port })).catch(() => {
          if (!res.headersSent) sendText(res, 500, 'internal studio request failed')
        })
        return
      }
    }

    const isReadMethod = method === 'GET' || method === 'HEAD'
    if (!isReadMethod && proxyConfig.allowMutations !== true) {
      res.setHeader?.('Allow', 'GET, HEAD')
      sendText(res, 405, 'preview proxy is read-only (set proxy.allowMutations: true to enable POST/PUT/DELETE)')
      return
    }

    // Never allow a previewed app to register a Service Worker under DSH's origin
    if (String(headerOf(req, 'service-worker') || '').toLowerCase() === 'script') {
      sendText(res, 403, 'service worker registration is blocked inside Kentaur AI Studio preview')
      return
    }

    const auth = authorizeRequest({
      request: req,
      connection,
      mutating: false,
      allowForwardedHeaders: proxyConfig.allowForwardedHeaders,
    })
    if (!auth.ok) {
      log(`preview ${auth.status}: ${auth.reason}`)
      sendText(res, auth.status, auth.reason)
      return
    }
    if (!isReadMethod && !mutationEvidenceIsSameOrigin(req)) {
      sendText(res, 403, 'cross-site mutation blocked: preview writes require same-origin Origin or Sec-Fetch-Site evidence')
      return
    }
    if (!proxyEnabled) {
      sendText(res, 503, proxyDisabledReason || 'preview proxy disabled')
      return
    }
    const route = parsePreviewRoute(req.url, previewPrefix)
    if (!route.ok) {
      sendText(res, route.status, route.reason)
      return
    }
    const portCheck = validateTargetPort(route.portStr, proxyConfig, {
      dynamicAllowedPorts: getDynamicAllowedPorts(),
    })
    if (!portCheck.ok) {
      log(`preview blocked port ${route.portStr}: ${portCheck.reason}`)
      sendText(res, portCheck.status, portCheck.reason)
      return
    }

    const port = portCheck.port
    const mount = `${previewPrefix.replace(/\/$/, '')}/${port}`
    const targetPath = stripCacheBuster(route.targetPath)
    const upstreamOrigin = proxyConfig.upstreamOrigin || `${['http:', '', `${LOOPBACK_HOST}:${port}`].join('/')}`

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
    if (req.headers && req.headers.referer) upstreamHeaders.referer = `${upstreamOrigin}${targetPath}`

    const upstreamReq = http.request(
      {
        hostname: LOOPBACK_HOST,
        port,
        method,
        path: targetPath,
        headers: upstreamHeaders,
        timeout: proxyConfig.requestTimeoutMs,
      },
      (upstreamRes) => {
        const status = upstreamRes.statusCode || 502
        const contentType = String(upstreamRes.headers['content-type'] || '')
        const contentTypeLower = contentType.toLowerCase()
        const isHtml = contentTypeLower.includes('text/html')
        const isCss = contentTypeLower.includes('text/css')
        const isJs = contentTypeLower.includes('javascript') || contentTypeLower.includes('ecmascript')

        const outHeaders = {}
        for (const [k, v] of Object.entries(upstreamRes.headers)) {
          const lower = k.toLowerCase()
          if (STRIPPED_RESPONSE_HEADERS.has(lower) || v === undefined) continue
          if (lower === 'location' && typeof v === 'string') {
            const rewrittenLoc = rewriteLocationHeader(v, port, mount, targetPath)
            if (!rewrittenLoc.ok) {
              upstreamRes.resume()
              log(`preview redirect blocked on :${port}: ${rewrittenLoc.reason}`)
              sendText(res, 502, rewrittenLoc.reason)
              return
            }
            outHeaders[lower] = rewrittenLoc.location
            continue
          }
          if (lower === 'set-cookie') {
            const scoped = rewriteSetCookieHeaders(v, mount)
            if (scoped.length > 0) outHeaders['set-cookie'] = scoped
            continue
          }
          outHeaders[lower] = v
        }
        outHeaders['cache-control'] = 'no-store'
        outHeaders['referrer-policy'] = 'no-referrer'
        outHeaders['x-content-type-options'] = 'nosniff'

        if (isHtml || isCss || isJs) {
          const chunks = []
          let totalBytes = 0
          let aborted = false

          upstreamRes.on('data', (chunk) => {
            totalBytes += chunk.length
            if (totalBytes > proxyConfig.maxResponseBytes) {
              aborted = true
              upstreamRes.destroy()
              if (!res.headersSent) {
                sendText(res, 502, 'upstream response exceeded maximum preview size limit')
              }
              return
            }
            chunks.push(chunk)
          })

          upstreamRes.on('end', () => {
            if (aborted || res.headersSent) return
            let body = Buffer.concat(chunks)
            if (isHtml) {
              const rewritten = rewriteHtmlForPreview(body.toString('utf8'), mount, bridgePath)
              body = Buffer.from(rewritten, 'utf8')
              outHeaders['content-type'] = 'text/html; charset=utf-8'
            } else if (isCss) {
              body = Buffer.from(rewriteCssForPreview(body.toString('utf8'), mount), 'utf8')
            } else if (isJs) {
              body = Buffer.from(rewriteJsForPreview(body.toString('utf8'), mount), 'utf8')
            }
            outHeaders['content-length'] = String(body.length)
            res.writeHead(status, outHeaders)
            res.end(method === 'HEAD' ? undefined : body)
          })

          upstreamRes.on('error', () => {
            if (!res.headersSent) sendText(res, 502, 'upstream response stream failed')
          })
          return
        }

        // Non-document responses stream through immediately (SSE, NDJSON, files, binary)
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
        upstreamRes.on('error', () => {
          if (!failed) res.destroy()
        })
        upstreamRes.pipe(res)
      },
    )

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

    if (isReadMethod) {
      upstreamReq.end()
    } else {
      req.pipe(upstreamReq)
    }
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

/**
 * Create the WebSocket upgrade proxy handler for `/preview/<port>/__ws__?to=<path>`.
 * The injected bridge shim rewrites same-origin WebSocket URLs to this endpoint so
 * Vite/Next HMR and app sockets work without exposing arbitrary cross-origin sockets.
 */
export function createUpgradeProxyHandler(options) {
  const {
    connection,
    proxyConfig,
    proxyEnabled,
    proxyDisabledReason,
    previewPrefix,
    getDynamicAllowedPorts = () => undefined,
    log = () => {},
  } = options
  const prefix = `${previewPrefix.replace(/\/$/, '')}/`

  return function handleUpgradeProxy(req, socket, head) {
    let parsed
    try {
      parsed = new URL(String(req.url || '/'), BASE_PARSE_ORIGIN)
    } catch {
      rejectUpgrade(socket, 400, 'malformed upgrade URL')
      return
    }
    if (!parsed.pathname.startsWith(`${prefix}`)) {
      rejectUpgrade(socket, 404, 'not a preview upgrade path')
      return
    }
    const tail = parsed.pathname.slice(prefix.length)
    const m = tail.match(/^(\d{4,5})\/__ws__$/)
    if (!m) {
      rejectUpgrade(socket, 404, 'unsupported preview upgrade path')
      return
    }
    const auth = authorizeRequest({
      request: req,
      connection,
      mutating: false,
      allowForwardedHeaders: proxyConfig.allowForwardedHeaders,
    })
    if (!auth.ok) {
      rejectUpgrade(socket, auth.status, auth.reason)
      return
    }
    if (!proxyEnabled) {
      rejectUpgrade(socket, 503, proxyDisabledReason || 'preview proxy disabled')
      return
    }
    const portCheck = validateTargetPort(m[1], proxyConfig, {
      dynamicAllowedPorts: getDynamicAllowedPorts(),
    })
    if (!portCheck.ok) {
      log(`ws upgrade blocked port ${m[1]}: ${portCheck.reason}`)
      rejectUpgrade(socket, portCheck.status, portCheck.reason)
      return
    }
    const to = parsed.searchParams.get('to') || '/'
    const safePath = sanitizeTargetPath(to)
    if (!safePath.ok) {
      rejectUpgrade(socket, 400, safePath.reason)
      return
    }
    const port = portCheck.port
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
      if (Array.isArray(v)) {
        for (const item of v) lines.push(`${k}: ${item}`)
      } else {
        lines.push(`${k}: ${v}`)
      }
    }
    lines.push(`Origin: ${proxyConfig.upstreamOrigin || `http://${LOOPBACK_HOST}:${port}`}`)
    lines.push('Connection: Upgrade')
    lines.push('Upgrade: websocket')
    lines.push('', '')
    const requestHead = Buffer.from(lines.join('\r\n'), 'utf8')

    let upstream
    let connected = false
    try {
      upstream = net.connect({ host: LOOPBACK_HOST, port })
    } catch (err) {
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
      if (!connected) {
        rejectUpgrade(socket, 502, `failed to connect to upstream websocket on ${LOOPBACK_HOST}:${port}`)
      } else {
        closeBoth()
      }
    })
    upstream.on('close', () => {
      try { socket.destroy() } catch { /* ignore */ }
    })
    socket.on('error', () => {
      try { upstream.destroy() } catch { /* ignore */ }
    })
    socket.on('close', () => {
      try { upstream.destroy() } catch { /* ignore */ }
    })
  }
}
