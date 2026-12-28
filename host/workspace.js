/**
 * Generic, strictly workspace-scoped target discovery and confined static
 * `index.html` serving for Kentaur AI Studio (`kentaur-ai-studio`).
 *
 * Strictly isolates each DSH session to its own workspace `cwd`:
 *   Tier 1 — Project manifest `<cwd>/.kentaur-ai-studio.json` (read-only JSON)
 *   Tier 2 — Listening loopback server matching the active workspace
 *            (process cwd/cmdline, package.json port hint, or redirect-followed
 *             HTML <title> / `/api/health` identity for cross-UID services)
 *   Tier 3 — Confined static `index.html` inside the active workspace
 *   Tier 4 — Empty workspace-scoped state (NEVER leaks unrelated host projects)
 *
 * @module kentaur-ai-studio/host/workspace
 */

import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

import { authorizeRequest } from './auth.js'
import { probeAllowedPorts, probeLoopbackPort, validateSessionId } from './allowlist.js'
import { rewriteCssForPreview, rewriteHtmlForPreview, rewriteJsForPreview } from './proxy.js'

const LOOPBACK_HOST = '127.0.0.1'
const BASE_PARSE_ORIGIN = ['http:', '', LOOPBACK_HOST].join('/')

/** Generic non-user infrastructure binaries excluded from preview target discovery. */
const INFRA_PROCESS_RE = /\b(forgejo|gitea|filebrowser|caddy|nginx|haproxy|postgres|mysqld|redis-server|mongod|websockify|x11vnc|xtigervnc)\b/i

/** Generic words too broad for cross-UID title substring matching. */
const GENERIC_PROJECT_TOKENS = new Set([
  'app', 'web', 'site', 'src', 'dist', 'build', 'demo', 'test', 'dev',
  'main', 'home', 'root', 'files', 'workspace', 'project', 'projects',
  'admin', 'dashboard', 'frontend', 'backend', 'server', 'client', 'portal',
])

/** Candidate entry HTML paths inside a project workspace, checked in order. */
export const WORKSPACE_INDEX_CANDIDATES = Object.freeze([
  'index.html',
  'site/index.html',
  'dist/index.html',
  'public/index.html',
  'build/index.html',
  'out/index.html',
  'dashboard/dist/index.html',
  'web/index.html',
  'app/index.html',
  'src/index.html',
])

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

const BLOCKED_SEGMENTS = new Set([
  '.env',
  '.git',
  '.ssh',
  '.aws',
  '.kube',
  '.gnupg',
  '.npmrc',
  '.netrc',
  '.pypirc',
  '.docker',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'credentials',
  'secrets',
])

const BLOCKED_EXTENSIONS = new Set([
  '.pem',
  '.key',
  '.p12',
  '.pfx',
  '.jks',
  '.sqlite',
  '.sqlite3',
  '.db',
])

/** Check whether a relative workspace path attempts to access dotfiles, traversal, or secrets. */
export function isSafeWorkspaceRelPath(relPath) {
  if (typeof relPath !== 'string' || relPath.includes('\0') || relPath.includes('\\')) return false
  const parts = relPath.split('/').filter(Boolean)
  if (parts.length === 0) return false
  for (const seg of parts) {
    if (seg === '.' || seg === '..') return false
    const lower = seg.toLowerCase()
    if (BLOCKED_SEGMENTS.has(lower) || lower.startsWith('.env.')) return false
    if (lower.startsWith('.git')) return false
    const ext = path.extname(lower)
    if (ext && BLOCKED_EXTENSIONS.has(ext)) return false
  }
  return true
}

/** Resolve the absolute working directory (`cwd`) of a DSH session, if available. */
export async function resolveSessionCwd(ctx, sessionId) {
  const check = validateSessionId(sessionId)
  if (!check.ok || !ctx || typeof ctx.get !== 'function') return ''
  const id = check.sessionId
  const validPath = (val) => (typeof val === 'string' && path.isAbsolute(val) ? path.resolve(val) : '')
  try {
    const sessions = ctx.get('sessions')
    if (sessions && typeof sessions.get === 'function') {
      const one = sessions.get(id)
      const c = validPath(one?.header?.cwd)
      if (c) return c
    }
    if (sessions && typeof sessions.list === 'function') {
      const live = [...sessions.list()].find((s) => s && s.id === id)
      const c = validPath(live?.header?.cwd)
      if (c) return c
    }
  } catch {
    /* continue */
  }
  try {
    const query = ctx.get('sessionQuery')
    if (query && typeof query.listSessions === 'function') {
      const records = await query.listSessions()
      const rec = Array.isArray(records) ? records.find((r) => r && r.header && r.header.id === id) : null
      const c = validPath(rec?.header?.cwd)
      if (c) return c
    }
  } catch {
    /* continue */
  }
  return ''
}

/** Read optional `.kentaur-ai-studio.json` and `package.json` metadata (strictly read-only). */
export async function readWorkspaceManifest(cwd) {
  const result = {
    manifestPort: null,
    manifestPath: '/',
    manifestEntry: '',
    manifestLabel: '',
    packageName: '',
    packageHintPort: null,
  }
  if (!cwd || typeof cwd !== 'string') return result
  const resolved = path.resolve(cwd)

  try {
    const raw = await fs.readFile(path.join(resolved, '.kentaur-ai-studio.json'), 'utf8')
    if (raw.length <= 8192) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        const p = Number(parsed.port)
        if (Number.isInteger(p) && p >= 1024 && p <= 65535) result.manifestPort = p
        if (typeof parsed.path === 'string' && parsed.path.startsWith('/')) result.manifestPath = parsed.path
        if (typeof parsed.entry === 'string' && isSafeWorkspaceRelPath(parsed.entry)) result.manifestEntry = parsed.entry
        if (typeof parsed.label === 'string' && parsed.label.trim()) result.manifestLabel = parsed.label.trim().slice(0, 64)
      }
    }
  } catch {
    /* optional manifest */
  }

  try {
    const rawPkg = await fs.readFile(path.join(resolved, 'package.json'), 'utf8')
    if (rawPkg.length <= 65536) {
      const pkg = JSON.parse(rawPkg)
      if (pkg && typeof pkg === 'object') {
        if (typeof pkg.name === 'string' && pkg.name.trim()) {
          result.packageName = pkg.name.trim().replace(/^@[^/]+\//, '')
        }
        const scripts = pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {}
        const devCmd = String(scripts.dev || scripts.start || scripts.preview || '')
        const m = devCmd.match(/(?:--port|-p|PORT=)\s*=?\s*(\d{4,5})\b/)
        if (m) {
          const p = Number(m[1])
          if (Number.isInteger(p) && p >= 1024 && p <= 65535) result.packageHintPort = p
        }
      }
    }
  } catch {
    /* optional package.json */
  }

  return result
}

/** Locate the primary entry `index.html` inside a workspace directory. */
export async function discoverWorkspaceEntry(cwd, customEntry = '') {
  if (!cwd || typeof cwd !== 'string') return null
  const resolvedCwd = path.resolve(cwd)
  if (resolvedCwd === '/' || resolvedCwd === path.resolve(os.homedir())) return null

  const candidates = customEntry && isSafeWorkspaceRelPath(customEntry)
    ? [customEntry, ...WORKSPACE_INDEX_CANDIDATES]
    : WORKSPACE_INDEX_CANDIDATES

  for (const candidate of candidates) {
    const full = path.join(resolvedCwd, candidate)
    try {
      const st = await fs.stat(full)
      if (st.isFile()) {
        const mountDirRel = path.posix.dirname(candidate)
        const normalizedMount = mountDirRel === '.' ? '' : mountDirRel
        return {
          entryRel: candidate,
          mountDirRel: normalizedMount,
          projectName: path.basename(resolvedCwd) || 'Workspace',
          rootDir: normalizedMount ? path.join(resolvedCwd, normalizedMount) : resolvedCwd,
        }
      }
    } catch {
      /* try next */
    }
  }
  return null
}

/** Read listening TCP ports and PIDs from `ss -tlnp` (Linux) or `lsof` (macOS), no shell. */
function readListeningSockets() {
  return new Promise((resolve) => {
    execFile('ss', ['-tlnp'], { timeout: 1500, maxBuffer: 512 * 1024 }, (err, stdout) => {
      if (!err && stdout) {
        const map = new Map()
        for (const line of stdout.split('\n')) {
          const portMatch = line.match(/(?:127\.0\.0\.1|\[::\]|\[::1\]|0\.0\.0\.0|\*):(\d{4,5})\b/)
          if (!portMatch) continue
          const port = Number(portMatch[1])
          const pidMatch = line.match(/pid=(\d+)/)
          const procMatch = line.match(/\(\("([^"]+)"/)
          if (!map.has(port)) {
            map.set(port, {
              pid: pidMatch ? Number(pidMatch[1]) : null,
              procName: procMatch ? procMatch[1] : '',
            })
          }
        }
        resolve(map)
        return
      }
      // Fallback for macOS / environments without ss
      execFile('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN'], { timeout: 1500, maxBuffer: 512 * 1024 }, (lErr, lOut) => {
        if (lErr || !lOut) {
          resolve(new Map())
          return
        }
        const map = new Map()
        for (const line of lOut.split('\n').slice(1)) {
          const parts = line.trim().split(/\s+/)
          if (parts.length < 9) continue
          const procName = parts[0]
          const pid = Number(parts[1]) || null
          const portMatch = line.match(/:(\d{4,5})\s+\(LISTEN\)/)
          if (!portMatch) continue
          const port = Number(portMatch[1])
          if (!map.has(port)) map.set(port, { pid, procName })
        }
        resolve(map)
      })
    })
  })
}

async function readProcInfo(pid) {
  if (!pid) return { cmdline: '', procCwd: '' }
  let cmdline = ''
  let procCwd = ''
  try {
    const raw = await fs.readFile(`/proc/${pid}/cmdline`, 'utf8')
    cmdline = raw.replace(/\0+/g, ' ').trim()
  } catch {
    /* cross-uid or non-Linux */
  }
  try {
    procCwd = await fs.readlink(`/proc/${pid}/cwd`)
  } catch {
    /* cross-uid or non-Linux */
  }
  return { cmdline, procCwd }
}

function resolveSamePortRedirect(rawLocation, port, currentPath) {
  if (typeof rawLocation !== 'string' || !rawLocation.trim()) return null
  const baseOrigin = ['http:', '', `${LOOPBACK_HOST}:${port}`].join('/')
  try {
    const parsed = new URL(rawLocation.trim(), `${baseOrigin}${currentPath || '/'}`)
    if (parsed.protocol !== 'http:') return null
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
    const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
    const rPort = parsed.port ? Number(parsed.port) : 80
    if (!isLoopback || rPort !== port) return null
    return `${parsed.pathname}${parsed.search}`
  } catch {
    return null
  }
}

function fetchSingleLoopback(port, reqPath, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: LOOPBACK_HOST,
        port,
        method: 'GET',
        path: reqPath,
        headers: { Host: `${LOOPBACK_HOST}:${port}`, 'Accept-Encoding': 'identity' },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0
        const ct = String(res.headers['content-type'] || '').toLowerCase()
        const location = typeof res.headers.location === 'string' ? res.headers.location : ''
        if (status >= 300 && status < 400 && location) {
          res.resume()
          resolve({ status, ct, location, body: '' })
          return
        }
        if (!ct.includes('text/html') && !ct.includes('application/json')) {
          res.resume()
          resolve({ status, ct, location: '', body: '' })
          return
        }
        let buf = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          buf += chunk
          if (buf.length > 16384) res.destroy()
        })
        const done = () => resolve({ status, ct, location: '', body: buf })
        res.on('end', done)
        res.on('close', done)
        res.on('error', () => resolve({ status: 0, ct: '', location: '', body: '' }))
      },
    )
    req.on('timeout', () => {
      req.destroy()
      resolve({ status: 0, ct: '', location: '', body: '' })
    })
    req.on('error', () => resolve({ status: 0, ct: '', location: '', body: '' }))
    req.end()
  })
}

/**
 * Probe loopback GET / following up to 3 same-port redirects to extract `<title>`,
 * final relative path, and optional `/api/health` service name.
 */
export async function probeHttpMeta(port, options = {}) {
  const timeoutMs = options.timeoutMs || 800
  const maxRedirects = options.maxRedirects ?? 3
  let currentPath = '/'
  let title = ''
  let isHtml = false
  let status = 0

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const resp = await fetchSingleLoopback(port, currentPath, timeoutMs)
    status = resp.status
    if (resp.status >= 300 && resp.status < 400 && resp.location) {
      const next = resolveSamePortRedirect(resp.location, port, currentPath)
      if (!next || next === currentPath) break
      currentPath = next
      continue
    }
    if (resp.ct.includes('text/html')) {
      isHtml = true
      const m = resp.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
      if (m) title = m[1].replace(/\s+/g, ' ').trim().slice(0, 64)
    }
    break
  }

  let healthService = ''
  if (!title) {
    const hResp = await fetchSingleLoopback(port, '/api/health', Math.min(350, timeoutMs))
    if (hResp.status === 200 && hResp.ct.includes('application/json') && hResp.body.length <= 4096) {
      try {
        const parsed = JSON.parse(hResp.body)
        if (parsed && typeof parsed === 'object') {
          const candidate = parsed.service || parsed.app || parsed.name || ''
          if (typeof candidate === 'string') healthService = candidate.trim().slice(0, 64)
        }
      } catch {
        /* non-JSON health */
      }
    }
  }

  return { status, isHtml, title, finalPath: currentPath, healthService }
}

function normalizeToken(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function isDistinctProjectToken(norm) {
  return norm.length >= 4 && !GENERIC_PROJECT_TOKENS.has(norm)
}

/**
 * Determine whether a listening port belongs to the active workspace `cwd`.
 * Returns `{ matched: boolean, confidence: 'high' | 'medium' | 'none', source: string }`.
 */
export function matchPortToWorkspace({
  port,
  cwd,
  projectName,
  manifest,
  procCwd,
  cmdline,
  title,
  healthService,
}) {
  if (!cwd) return { matched: false, confidence: 'none', source: '' }

  // Rule A: Explicit workspace manifest `.kentaur-ai-studio.json`
  if (manifest && manifest.manifestPort === port) {
    return { matched: true, confidence: 'high', source: 'manifest' }
  }

  // Rule B: Verified OS process ownership (procCwd or cmdline inside workspace cwd)
  if (procCwd && (procCwd === cwd || procCwd.startsWith(cwd + path.sep))) {
    return { matched: true, confidence: 'high', source: 'process-cwd' }
  }
  if (cmdline && (cmdline.includes(`${cwd}/`) || cmdline.includes(`${cwd} `) || cmdline.endsWith(cwd))) {
    return { matched: true, confidence: 'high', source: 'process-cmdline' }
  }

  // If process cwd IS known and belongs to a DIFFERENT project directory, never cross-match by title
  if (procCwd && procCwd !== '/' && procCwd !== os.homedir() && !procCwd.startsWith(cwd + path.sep)) {
    return { matched: false, confidence: 'none', source: '' }
  }

  // Rule C: Package dev-script port hint when no conflicting process cwd exists
  if (manifest && manifest.packageHintPort === port) {
    return { matched: true, confidence: 'medium', source: 'package-script' }
  }

  // Rule D: Cross-UID identity match (when OS hides cross-UID PIDs) using distinct project tokens
  const candidateTokens = [normalizeToken(projectName), normalizeToken(manifest?.packageName)]
    .filter(isDistinctProjectToken)
  const normTitle = normalizeToken(title)
  const normHealth = normalizeToken(healthService)
  for (const tok of candidateTokens) {
    if ((normTitle && normTitle.includes(tok)) || (normHealth && normHealth.includes(tok))) {
      return { matched: true, confidence: 'medium', source: normTitle.includes(tok) ? 'http-title' : 'health-service' }
    }
  }

  return { matched: false, confidence: 'none', source: '' }
}

/**
 * Build strictly workspace-scoped preview targets for an active DSH session.
 * NEVER leaks unrelated host projects into `targets`.
 */
export async function resolveTargetsForSession({
  ctx,
  sessionId,
  proxyConfig,
  cwdOverride = '',
  onDynamicPorts = null,
}) {
  const cwd = cwdOverride || (await resolveSessionCwd(ctx, sessionId))
  const projectName = cwd ? path.basename(cwd) || 'Workspace' : ''

  if (!cwd) {
    return {
      sessionId: sessionId || '',
      projectName: '',
      hasWorkspace: false,
      defaultTargetId: null,
      targets: [],
    }
  }

  const blockedSet = new Set(proxyConfig.blockedPorts || [])
  const staticAllowedSet = new Set(proxyConfig.allowedPorts || [])
  const [manifest, sockets] = await Promise.all([
    readWorkspaceManifest(cwd),
    readListeningSockets(),
  ])
  const workspaceEntry = await discoverWorkspaceEntry(cwd, manifest.manifestEntry)

  // Live listener map. `ss`/`lsof` is authoritative when available; fall back
  // to TCP probes only when socket enumeration is unavailable.
  const liveMap = new Map()
  for (const [port, info] of sockets.entries()) {
    if (port >= 1024 && port <= 65535 && !blockedSet.has(port)) liveMap.set(port, info)
  }
  if (sockets.size === 0) {
    const fallbackPorts = new Set(staticAllowedSet)
    if (manifest.manifestPort) fallbackPorts.add(manifest.manifestPort)
    if (manifest.packageHintPort) fallbackPorts.add(manifest.packageHintPort)
    const probed = await probeAllowedPorts([...fallbackPorts].filter((p) => p >= 1024 && p <= 65535 && !blockedSet.has(p)))
    for (const item of probed) {
      if (item.listening) liveMap.set(item.port, { pid: null, procName: '' })
    }
  }

  const dynamicOwnedPorts = new Set()
  const matchedPortTargets = []

  await Promise.all(
    [...liveMap.entries()].map(async ([port, sock]) => {
      const { cmdline, procCwd } = await readProcInfo(sock.pid)
      if (INFRA_PROCESS_RE.test(`${sock.procName} ${cmdline}`)) return

      // Cheap ownership checks first: manifest, process cwd/cmdline, package hint.
      const baseMatch = matchPortToWorkspace({
        port,
        cwd,
        projectName,
        manifest,
        procCwd,
        cmdline,
        title: '',
        healthService: '',
      })

      const inStatic = staticAllowedSet.has(port)
      const inHint = manifest.manifestPort === port || manifest.packageHintPort === port
      if (!baseMatch.matched && !inStatic && !inHint) return

      // If OS process metadata proves the listener belongs to a DIFFERENT
      // project directory, never cross-match it by HTTP title.
      const conflictsWithOtherProject =
        procCwd &&
        procCwd !== '/' &&
        procCwd !== os.homedir() &&
        procCwd !== cwd &&
        !procCwd.startsWith(cwd + path.sep)
      if (!baseMatch.matched && conflictsWithOtherProject) return

      let match = baseMatch
      let meta = { title: '', finalPath: '/', healthService: '' }
      if (!match.matched || inStatic || inHint) {
        const probedMeta = await probeHttpMeta(port)
        if (INFRA_PROCESS_RE.test(probedMeta.title)) return
        meta = probedMeta
        if (!match.matched) {
          match = matchPortToWorkspace({
            port,
            cwd,
            projectName,
            manifest,
            procCwd,
            cmdline,
            title: meta.title,
            healthService: meta.healthService,
          })
        }
      }
      if (!match.matched) return

      // Record high-confidence workspace-owned ports so dynamic allowlisting stays strictly scoped
      if (match.confidence === 'high' && proxyConfig.allowDynamicWorkspacePorts) {
        dynamicOwnedPorts.add(port)
      }

      // Skip ports that are neither in static allowlist nor high-confidence workspace-owned
      if (!inStatic && !dynamicOwnedPorts.has(port)) return

      const labelBase = manifest.manifestPort === port && manifest.manifestLabel
        ? manifest.manifestLabel
        : (meta.title || projectName)

      matchedPortTargets.push({
        id: `port:${port}`,
        kind: 'port',
        port,
        label: `${labelBase} :${port}`,
        subtitle: `127.0.0.1:${port}`,
        listening: true,
        confidence: match.confidence,
        needsConfirmation: match.confidence !== 'high',
        source: match.source,
        defaultPath: manifest.manifestPort === port && manifest.manifestPath
          ? manifest.manifestPath
          : (meta.finalPath || '/'),
      })
    }),
  )

  if (typeof onDynamicPorts === 'function') {
    onDynamicPorts(dynamicOwnedPorts)
  }

  // Deterministic ranking: high confidence first, then manifest, then ascending port
  matchedPortTargets.sort((a, b) => {
    const confDiff = (a.confidence === 'high' ? 0 : 1) - (b.confidence === 'high' ? 0 : 1)
    if (confDiff !== 0) return confDiff
    const srcDiff = (a.source === 'manifest' ? 0 : 1) - (b.source === 'manifest' ? 0 : 1)
    if (srcDiff !== 0) return srcDiff
    return a.port - b.port
  })

  const targets = [...matchedPortTargets]

  if (workspaceEntry && sessionId) {
    targets.push({
      id: `workspace:${sessionId}`,
      kind: 'workspace',
      sessionId,
      label: `${workspaceEntry.projectName} (${workspaceEntry.entryRel})`,
      subtitle: workspaceEntry.mountDirRel ? `${workspaceEntry.mountDirRel}/` : 'Workspace root',
      listening: true,
      confidence: 'high',
      source: 'workspace-index',
      defaultPath: '/index.html',
      entryRel: workspaceEntry.entryRel,
    })
  }

  // Auto-select only confirmed (high-confidence) targets; heuristic title or
  // package-script candidates require an explicit user click in the UI.
  const defaultTargetId = (targets.find((t) => t.confidence === 'high') || {}).id || null

  return {
    sessionId: sessionId || '',
    projectName,
    hasWorkspace: true,
    defaultTargetId,
    targets,
  }
}

function sendPlain(res, status, message) {
  const body = Buffer.from(message, 'utf8')
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': String(body.length),
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

/**
 * Serve a confined static workspace root for `/kentaur-ai-studio/workspace/<sessionId>/<relPath>`.
 */
export function createWorkspaceStaticHandler(options) {
  const { ctx, connection, proxyConfig, workspacePrefix, bridgePath, onInternalRequest = null, log = () => {} } = options

  return async function handleWorkspaceStatic(req, res) {
    const method = String(req.method || 'GET').toUpperCase()

    // Mount-scoped internal studio endpoint (receives workspace-scoped app cookies)
    if (typeof onInternalRequest === 'function' && method === 'POST') {
      let parsedInternal
      try {
        parsedInternal = new URL(String(req.url || '/'), BASE_PARSE_ORIGIN)
      } catch {
        sendPlain(res, 400, 'malformed workspace URL')
        return
      }
      const base = workspacePrefix.endsWith('/') ? workspacePrefix : `${workspacePrefix}/`
      if (parsedInternal.pathname.startsWith(base)) {
        const tail = parsedInternal.pathname.slice(base.length)
        const slashIdx = tail.indexOf('/')
        const rawSessionId = slashIdx === -1 ? tail : tail.slice(0, slashIdx)
        const rest = slashIdx === -1 ? '' : tail.slice(slashIdx)
        if (rest === '/__kas_screenshot') {
          let sessionId
          try {
            sessionId = decodeURIComponent(rawSessionId)
          } catch {
            sendPlain(res, 400, 'invalid session id')
            return
          }
          const sidCheck = validateSessionId(sessionId)
          if (!sidCheck.ok) {
            sendPlain(res, sidCheck.status, sidCheck.reason)
            return
          }
          Promise.resolve(onInternalRequest(req, res, { kind: 'workspace', sessionId: sidCheck.sessionId })).catch(() => {
            if (!res.headersSent) sendPlain(res, 500, 'internal studio request failed')
          })
          return
        }
      }
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader?.('Allow', 'GET, HEAD')
      sendPlain(res, 405, 'method not allowed')
      return
    }
    const auth = authorizeRequest({
      request: req,
      connection,
      mutating: false,
      allowForwardedHeaders: proxyConfig.allowForwardedHeaders,
    })
    if (!auth.ok) {
      log(`workspace ${auth.status}: ${auth.reason}`)
      sendPlain(res, auth.status, auth.reason)
      return
    }

    let parsed
    try {
      parsed = new URL(String(req.url || '/'), BASE_PARSE_ORIGIN)
    } catch {
      sendPlain(res, 400, 'malformed workspace URL')
      return
    }
    const base = workspacePrefix.endsWith('/') ? workspacePrefix : `${workspacePrefix}/`
    if (!parsed.pathname.startsWith(base)) {
      sendPlain(res, 404, 'not found')
      return
    }
    const tail = parsed.pathname.slice(base.length)
    const slashIdx = tail.indexOf('/')
    const rawSessionId = slashIdx === -1 ? tail : tail.slice(0, slashIdx)
    let sessionId
    try {
      sessionId = decodeURIComponent(rawSessionId)
    } catch {
      sendPlain(res, 400, 'invalid session id')
      return
    }
    const sidCheck = validateSessionId(sessionId)
    if (!sidCheck.ok) {
      sendPlain(res, sidCheck.status, sidCheck.reason)
      return
    }

    const cwd = await resolveSessionCwd(ctx, sidCheck.sessionId)
    if (!cwd) {
      sendPlain(res, 404, 'workspace not found for session')
      return
    }
    const manifest = await readWorkspaceManifest(cwd)
    const entry = await discoverWorkspaceEntry(cwd, manifest.manifestEntry)
    if (!entry) {
      sendPlain(res, 404, 'no web index.html found in active session workspace')
      return
    }

    let relPath = slashIdx === -1 ? '/index.html' : tail.slice(slashIdx)
    try {
      relPath = decodeURIComponent(relPath)
    } catch {
      sendPlain(res, 400, 'invalid path encoding')
      return
    }
    if (relPath === '/' || relPath === '') relPath = '/index.html'
    if (relPath.endsWith('/')) relPath += 'index.html'

    const trimmedRel = relPath.replace(/^\/+/, '')
    if (!isSafeWorkspaceRelPath(trimmedRel)) {
      sendPlain(res, 403, 'forbidden workspace path')
      return
    }

    let realRoot
    let realTarget
    try {
      realRoot = await fs.realpath(entry.rootDir)
      const candidate = path.resolve(realRoot, trimmedRel)
      realTarget = await fs.realpath(candidate)
    } catch {
      sendPlain(res, 404, 'workspace file not found')
      return
    }

    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) {
      sendPlain(res, 403, 'path escapes workspace root')
      return
    }

    let stat
    try {
      stat = await fs.stat(realTarget)
    } catch {
      sendPlain(res, 404, 'not found')
      return
    }
    if (!stat.isFile()) {
      sendPlain(res, 404, 'not a file')
      return
    }
    if (stat.size > proxyConfig.maxResponseBytes) {
      sendPlain(res, 413, 'workspace file exceeds preview limit')
      return
    }

    const ext = path.extname(realTarget).toLowerCase()
    const contentType = MIME_TYPES.get(ext) || 'application/octet-stream'
    let body = await fs.readFile(realTarget)
    const mount = `${workspacePrefix.replace(/\/$/, '')}/${encodeURIComponent(sidCheck.sessionId)}`
    if (ext === '.html' || ext === '.htm') {
      const rewritten = rewriteHtmlForPreview(body.toString('utf8'), mount, bridgePath)
      body = Buffer.from(rewritten, 'utf8')
    } else if (ext === '.css') {
      body = Buffer.from(rewriteCssForPreview(body.toString('utf8'), mount), 'utf8')
    } else if (ext === '.js' || ext === '.mjs') {
      body = Buffer.from(rewriteJsForPreview(body.toString('utf8'), mount), 'utf8')
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': String(body.length),
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(method === 'HEAD' ? undefined : body)
  }
}

export { probeLoopbackPort }
