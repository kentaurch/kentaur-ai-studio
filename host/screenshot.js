/**
 * Hardened, exact-state headless Chromium screenshot capture via Chrome DevTools Protocol (CDP)
 * using Node 24's built-in WebSocket and zero external dependencies.
 *
 * Security hardening:
 *   - Never forwards DSH/SSO cookies
 *   - Minimal allowlisted environment passed to Chromium (no host process.env secrets)
 *   - Per-capture isolated temporary profile directory (removed in finally)
 *   - Strict CDP `Fetch.enable` request interception allowing ONLY the exact validated
 *     loopback target origin `127.0.0.1:<targetPort>` plus `data:`/`blob:` — blocks IP literals,
 *     cross-port loopback pivots, external network egress, and `file://`
 *   - Ephemeral workspace static server enforces `isSafeWorkspaceRelPath()` + `realpath`
 *     confinement + per-capture random auth token
 *   - Tracks active child processes so plugin unload kills them cleanly
 *
 * @module kentaur-ai-studio/host/screenshot
 */

import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

import { isSafeWorkspaceRelPath } from './workspace.js'

const LOOPBACK_HOST = '127.0.0.1'

const STATIC_CANDIDATES = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
]

const STATIC_MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.htm', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.wasm', 'application/wasm'],
])

/** Find an installed Chromium/Chrome binary (including Playwright's cached builds). */
export async function findChromiumBinary(configuredPath = '') {
  if (configuredPath) {
    try {
      await fs.access(configuredPath)
      return configuredPath
    } catch {
      return null
    }
  }
  const home = os.homedir()
  const pwDir = path.join(home, '.cache', 'ms-playwright')
  try {
    const entries = await fs.readdir(pwDir)
    const chromiumDirs = entries
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort()
      .reverse()
    for (const dir of chromiumDirs) {
      const candidate = path.join(pwDir, dir, 'chrome-linux64', 'chrome')
      try {
        await fs.access(candidate)
        return candidate
      } catch {
        /* continue */
      }
    }
  } catch {
    /* no playwright cache */
  }
  for (const candidate of STATIC_CANDIDATES) {
    try {
      await fs.access(candidate)
      return candidate
    } catch {
      /* continue */
    }
  }
  return null
}

function clampDim(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

/**
 * Bounded single-flight capture limiter with a small FIFO wait queue.
 * Returns a promise resolving to an idempotent release function.
 */
export function createCaptureLimiter(options = {}) {
  const maxConcurrent = Number.isInteger(options.maxConcurrent) && options.maxConcurrent > 0
    ? options.maxConcurrent
    : 1
  const maxPending = Number.isInteger(options.maxPending) && options.maxPending >= 0
    ? options.maxPending
    : 3
  const waitTimeoutMs = Number.isFinite(options.waitTimeoutMs) && options.waitTimeoutMs > 0
    ? options.waitTimeoutMs
    : 30000
  let active = 0
  const queue = []

  const makeRelease = () => {
    let released = false
    return () => {
      if (released) return
      released = true
      active = Math.max(0, active - 1)
      pump()
    }
  }

  const pump = () => {
    while (active < maxConcurrent && queue.length > 0) {
      const job = queue.shift()
      clearTimeout(job.timer)
      active += 1
      job.resolve(makeRelease())
    }
  }

  return {
    acquire() {
      if (active < maxConcurrent) {
        active += 1
        return Promise.resolve(makeRelease())
      }
      if (queue.length >= maxPending) {
        return Promise.reject(Object.assign(new Error('screenshot queue is full'), { code: 'QUEUE_FULL' }))
      }
      return new Promise((resolve, reject) => {
        const job = { resolve, reject, timer: null }
        job.timer = setTimeout(() => {
          const idx = queue.indexOf(job)
          if (idx !== -1) queue.splice(idx, 1)
          reject(Object.assign(new Error('timed out waiting for screenshot slot'), { code: 'QUEUE_TIMEOUT' }))
        }, waitTimeoutMs)
        if (typeof job.timer.unref === 'function') job.timer.unref()
        queue.push(job)
      })
    },
    get active() {
      return active
    },
    get pending() {
      return queue.length
    },
    clear() {
      for (const job of queue.splice(0)) {
        clearTimeout(job.timer)
        job.reject(Object.assign(new Error('screenshot limiter cleared'), { code: 'QUEUE_CLEARED' }))
      }
    },
  }
}

function clampScroll(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(100000, Math.round(n))
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Check whether a Chromium request URL is strictly confined to the validated loopback target. */
export function isAllowedCaptureUrl(rawUrl, allowedOrigin) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl === 'about:blank') return true
  try {
    const parsed = new URL(rawUrl)
    return parsed.origin === allowedOrigin
  } catch {
    return false
  }
}

/**
 * Open an ephemeral loopback static server for a workspace root during capture.
 * Enforces `isSafeWorkspaceRelPath()`, `fs.realpath()` confinement, and a per-capture token.
 */
export async function startEphemeralWorkspaceServer(rootDir) {
  const realRoot = await fs.realpath(rootDir)
  const token = crypto.randomBytes(18).toString('hex')
  const server = http.createServer(async (req, res) => {
    try {
      if (String(req.headers['x-kentaur-capture-token'] || '') !== token) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('forbidden')
        return
      }
      const parsed = new URL(String(req.url || '/'), ['http:', '', LOOPBACK_HOST].join('/'))
      let rel = decodeURIComponent(parsed.pathname)
      if (rel === '/' || rel === '') rel = '/index.html'
      if (rel.endsWith('/')) rel += 'index.html'
      const trimmedRel = rel.replace(/^\/+/, '')
      if (!isSafeWorkspaceRelPath(trimmedRel)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('forbidden workspace path')
        return
      }
      const candidate = path.resolve(realRoot, trimmedRel)
      const realTarget = await fs.realpath(candidate)
      if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('forbidden')
        return
      }
      const stat = await fs.stat(realTarget)
      if (!stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('not found')
        return
      }
      const bytes = await fs.readFile(realTarget)
      const ext = path.extname(realTarget).toLowerCase()
      res.writeHead(200, {
        'Content-Type': STATIC_MIME.get(ext) || 'application/octet-stream',
        'Content-Length': String(bytes.length),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(bytes)
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('not found')
    }
  })
  await new Promise((resolve) => server.listen(0, LOOPBACK_HOST, resolve))
  const port = server.address().port
  return {
    port,
    token,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}

/** Minimal CDP WebSocket client over Node 24's global WebSocket. */
function createCdpClient(wsUrl, timeoutMs) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let nextId = 1
    const pending = new Map()
    const onceListeners = new Map()
    const onListeners = new Map()

    const timer = setTimeout(() => {
      try { ws.close() } catch { /* ignore */ }
      reject(new Error('CDP WebSocket open timeout'))
    }, Math.min(8000, timeoutMs))

    ws.addEventListener('open', () => {
      clearTimeout(timer)
      resolve({
        send(method, params = {}) {
          return new Promise((res, rej) => {
            const id = nextId++
            const t = setTimeout(() => {
              pending.delete(id)
              rej(new Error(`CDP timeout: ${method}`))
            }, timeoutMs)
            pending.set(id, { res, rej, t })
            ws.send(JSON.stringify({ id, method, params }))
          })
        },
        on(method, handler) {
          onListeners.set(method, handler)
        },
        once(method, waitMs = 8000) {
          return new Promise((res) => {
            const t = setTimeout(() => {
              onceListeners.delete(method)
              res(null)
            }, waitMs)
            onceListeners.set(method, (params) => {
              clearTimeout(t)
              onceListeners.delete(method)
              res(params)
            })
          })
        },
        close() {
          for (const [, entry] of pending) {
            clearTimeout(entry.t)
          }
          pending.clear()
          onceListeners.clear()
          onListeners.clear()
          try { ws.close() } catch { /* ignore */ }
        },
      })
    })

    ws.addEventListener('message', (evt) => {
      let msg
      try {
        msg = JSON.parse(String(evt.data))
      } catch {
        return
      }
      if (msg.id && pending.has(msg.id)) {
        const entry = pending.get(msg.id)
        pending.delete(msg.id)
        clearTimeout(entry.t)
        if (msg.error) entry.rej(new Error(msg.error.message || 'CDP error'))
        else entry.res(msg.result)
      } else if (msg.method) {
        if (onceListeners.has(msg.method)) {
          onceListeners.get(msg.method)(msg.params)
        }
        if (onListeners.has(msg.method)) {
          onListeners.get(msg.method)(msg.params)
        }
      }
    })

    ws.addEventListener('error', () => {
      clearTimeout(timer)
      reject(new Error('CDP WebSocket error'))
    })
  })
}

/**
 * Build the Chromium argv for one isolated capture. `--no-sandbox` is only
 * included when the deployment explicitly opts in (`screenshot.allowNoSandbox`
 * or `KENTAUR_AI_STUDIO_ALLOW_NO_SANDBOX=1`) for root/container environments.
 */
export function buildChromiumLaunchArgs(input) {
  const safe = input && typeof input === 'object' ? input : {}
  const width = Math.max(1, Number(safe.width) || 1280)
  const height = Math.max(1, Number(safe.height) || 800)
  const profileDir = typeof safe.profileDir === 'string' && safe.profileDir !== '' ? safe.profileDir : '/tmp/kas-profile'
  const args = [
    '--headless=new',
    ...(safe.allowNoSandbox === true ? ['--no-sandbox'] : []),
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--disable-background-networking',
    '--disable-extensions',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    ...(safe.colorScheme === 'dark' ? ['--force-dark-mode'] : []),
    'about:blank',
  ]
  return args
}

/**
 * Capture an exact-state PNG screenshot of a validated loopback port or workspace root.
 * Never forwards DSH cookies; blocks all non-target origins via CDP Fetch interception.
 */
export async function captureLoopbackScreenshot(input) {
  const cfg = input.config
  if (!cfg || cfg.enabled !== true) {
    return { ok: false, status: 503, reason: 'screenshot capture is disabled in plugin config' }
  }
  const binary = await findChromiumBinary(cfg.chromePath)
  if (!binary) {
    return { ok: false, status: 503, reason: 'no Chromium binary found on host for screenshot capture' }
  }

  let width = clampDim(input.width, 1280, 320, cfg.maxWidth || 2560)
  let height = clampDim(input.height, 800, 240, cfg.maxHeight || 1600)
  const dprRaw = Number(input.deviceScaleFactor)
  const deviceScaleFactor = Number.isFinite(dprRaw) && dprRaw >= 1 && dprRaw <= 2 ? dprRaw : 1
  const maxPixels = cfg.maxPixels || 4_194_304
  if (width * height * deviceScaleFactor * deviceScaleFactor > maxPixels) {
    const scale = Math.sqrt(maxPixels / (width * height * deviceScaleFactor * deviceScaleFactor))
    width = Math.max(320, Math.floor(width * scale))
    height = Math.max(240, Math.floor(height * scale))
  }

  const scrollX = clampScroll(input.scrollX)
  const scrollY = clampScroll(input.scrollY)
  const colorScheme = input.colorScheme === 'light' ? 'light' : 'dark'
  const timeoutMs = cfg.timeoutMs || 20000

  let ephemeral = null
  let targetPort = input.port
  if (input.workspaceRootDir) {
    ephemeral = await startEphemeralWorkspaceServer(input.workspaceRootDir)
    targetPort = ephemeral.port
  }

  const origin = ['http:', '', `${LOOPBACK_HOST}:${targetPort}`].join('/')
  const targetUrl = `${origin}${input.targetPath || '/'}`

  const rawTmp = os.tmpdir()
  // Keep Chromium SingletonSocket path well below Linux's ~108-byte Unix socket limit.
  const baseTmp = process.platform !== 'win32' && rawTmp.length > 32 ? '/tmp' : rawTmp
  const tmpDir = await fs.mkdtemp(path.join(baseTmp, 'kas-'))
  const profileDir = path.join(tmpDir, 'p')

  const argv = buildChromiumLaunchArgs({
    width,
    height,
    profileDir,
    colorScheme,
    allowNoSandbox: cfg.allowNoSandbox === true,
  })

  // Minimal allowlisted environment so host API keys / secrets never enter Chromium
  const safeEnv = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    HOME: profileDir,
    TMPDIR: baseTmp,
    LANG: process.env.LANG || 'C.UTF-8',
  }

  let child = null
  let cdp = null
  try {
    child = spawn(binary, argv, {
      stdio: ['ignore', 'ignore', 'pipe'],
      env: safeEnv,
      detached: process.platform !== 'win32',
    })
    if (input.activeChildren instanceof Set) input.activeChildren.add(child)

    const debugPort = await new Promise((resolve, reject) => {
      let stderrBuf = ''
      const timer = setTimeout(() => reject(new Error('Chromium CDP startup timeout')), 10000)
      child.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString('utf8')
        const m = stderrBuf.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//)
        if (m) {
          clearTimeout(timer)
          resolve(Number(m[1]))
        }
      })
      child.once('exit', (code) => {
        clearTimeout(timer)
        reject(new Error(`Chromium exited early (${code})`))
      })
      child.once('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
    })

    const debugBase = ['http:', '', `${LOOPBACK_HOST}:${debugPort}`].join('/')
    const targetsResp = await fetch(`${debugBase}/json/list`)
    const targets = await targetsResp.json()
    const pageTarget = Array.isArray(targets)
      ? targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      : null
    if (!pageTarget) {
      return { ok: false, status: 502, reason: 'Chromium opened without a debuggable page target' }
    }

    cdp = await createCdpClient(pageTarget.webSocketDebuggerUrl, timeoutMs)
    await cdp.send('Page.enable')
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*' }] })

    // Strict SSRF & egress gate: allow ONLY the exact validated target origin
    cdp.on('Fetch.requestPaused', (params) => {
      const reqId = params && params.requestId
      const reqUrl = params && params.request && params.request.url
      if (!reqId) return
      if (isAllowedCaptureUrl(reqUrl, origin)) {
        const headerMap = Object.assign({}, (params.request && params.request.headers) || {})
        if (ephemeral) headerMap['X-Kentaur-Capture-Token'] = ephemeral.token
        if (typeof input.cookies === 'string' && input.cookies.trim()) headerMap.Cookie = input.cookies
        const headers = Object.entries(headerMap).map(([name, value]) => ({ name, value: String(value) }))
        const continueParams = headers.length > 0
          ? { requestId: reqId, headers }
          : { requestId: reqId }
        cdp.send('Fetch.continueRequest', continueParams).catch(() => {})
      } else {
        cdp.send('Fetch.failRequest', { requestId: reqId, errorReason: 'BlockedByClient' }).catch(() => {})
      }
    })

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile: width <= 480,
    })
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: colorScheme }],
    })

    const loaded = cdp.once('Page.loadEventFired', Math.min(10000, timeoutMs))
    await cdp.send('Page.navigate', { url: targetUrl })
    await loaded
    await sleep(450)

    if (scrollX > 0 || scrollY > 0) {
      await cdp.send('Runtime.evaluate', {
        expression: `window.scrollTo(${scrollX}, ${scrollY})`,
      })
      await sleep(180)
    }

    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    })
    if (!shot || typeof shot.data !== 'string' || shot.data.length === 0) {
      return { ok: false, status: 502, reason: 'Chromium returned empty screenshot data' }
    }

    return {
      ok: true,
      dataUrl: `data:image/png;base64,${shot.data}`,
      width,
      height,
      colorScheme,
      bytes: Math.floor((shot.data.length * 3) / 4),
    }
  } catch (err) {
    return {
      ok: false,
      status: 502,
      reason: `screenshot capture failed (${err instanceof Error ? err.message : 'error'})`,
    }
  } finally {
    if (cdp) cdp.close()
    if (child) {
      if (input.activeChildren instanceof Set) input.activeChildren.delete(child)
      try {
        if (process.platform !== 'win32' && child.pid) {
          process.kill(-child.pid, 'SIGKILL')
        } else if (!child.killed) {
          child.kill('SIGKILL')
        }
      } catch {
        try { child.kill('SIGKILL') } catch { /* ignore */ }
      }
    }
    if (ephemeral) await ephemeral.close().catch(() => {})
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  }
}
