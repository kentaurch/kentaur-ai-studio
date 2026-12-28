/**
 * Loopback listener verification, strict port allowlist/denylist checks,
 * target path sanitization, sessionId validation, and non-invasive TCP probing.
 *
 * @module kentaur-ai-studio/host/allowlist
 */

import net from 'node:net'
import { UNIVERSAL_BLOCKED_PORTS } from './config.js'

const UNIVERSAL_BLOCKED_SET = new Set(UNIVERSAL_BLOCKED_PORTS)
const SESSION_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/

/** Verify that a DSH session ID is strictly well-formed. */
export function validateSessionId(rawId) {
  const id = typeof rawId === 'string' ? rawId.trim() : ''
  if (!id || !SESSION_ID_RE.test(id)) {
    return { ok: false, status: 400, reason: 'invalid session identifier' }
  }
  if (id === '.' || id === '..' || id.includes('..')) {
    return { ok: false, status: 400, reason: 'invalid session identifier' }
  }
  return { ok: true, sessionId: id }
}

/** Verify that the Harness webServer origin is loopback-only. */
export function checkListenerLoopback(origin, options = {}) {
  if (options.requireLoopbackListener === false) {
    return { ok: true, reason: null }
  }
  if (typeof origin !== 'string' || origin.trim() === '') {
    return { ok: false, reason: 'webServer origin is unavailable' }
  }
  let parsed
  try {
    parsed = new URL(origin)
  } catch {
    return { ok: false, reason: 'webServer origin is not a valid URL' }
  }
  const host = parsed.hostname.toLowerCase()
  if (host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]') {
    return { ok: true, reason: null }
  }
  return {
    ok: false,
    reason: `refusing to proxy because Harness listener "${host}" is not loopback`,
  }
}

/**
 * Validate a requested target port against universal/runtime/host blocked ports
 * and the configured allowlist (plus optional verified dynamic workspace ports).
 *
 * @param {unknown} rawPort
 * @param {{allowedPorts: readonly number[], blockedPorts?: readonly number[]}} proxyConfig
 * @param {{ dynamicAllowedPorts?: ReadonlySet<number> }} [extra]
 */
export function validateTargetPort(rawPort, proxyConfig, extra = {}) {
  const str = String(rawPort ?? '').trim()
  if (!/^\d{4,5}$/.test(str)) {
    return { ok: false, status: 400, reason: 'port must be a numeric TCP port between 1024 and 65535' }
  }
  const port = Number(str)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    return { ok: false, status: 400, reason: 'port is out of allowed unprivileged range (1024-65535)' }
  }
  if (UNIVERSAL_BLOCKED_SET.has(port)) {
    return { ok: false, status: 403, reason: `port ${port} is permanently blocked (system/database/debugger port)` }
  }
  if (Array.isArray(proxyConfig.blockedPorts) && proxyConfig.blockedPorts.includes(port)) {
    return { ok: false, status: 403, reason: `port ${port} is blocked by deployment policy` }
  }
  const inStaticAllowlist = Array.isArray(proxyConfig.allowedPorts) && proxyConfig.allowedPorts.includes(port)
  const inDynamicWorkspace = extra.dynamicAllowedPorts instanceof Set && extra.dynamicAllowedPorts.has(port)
  if (!inStaticAllowlist && !inDynamicWorkspace) {
    return { ok: false, status: 403, reason: `port ${port} is not in proxy.allowedPorts` }
  }
  return { ok: true, port }
}

/**
 * Normalize a relative target path (and optional query string) destined for loopback.
 * Rejects protocol-relative URLs, schemes, control bytes, and backslashes.
 */
export function sanitizeTargetPath(rawPath) {
  const input = typeof rawPath === 'string' && rawPath.length > 0 ? rawPath.trim() : '/'
  if (/[\u0000-\u001f\u007f\\]/.test(input)) {
    return { ok: false, reason: 'target path contains forbidden control or backslash characters' }
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(input) || input.startsWith('//')) {
    return { ok: false, reason: 'target path must be a relative path starting with /' }
  }
  const prefixed = input.startsWith('/') ? input : `/${input}`
  if (prefixed.length > 2048) {
    return { ok: false, reason: 'target path exceeds maximum length' }
  }
  return { ok: true, path: prefixed }
}

/** Probe a single loopback TCP port with a tight timeout. */
export function probeLoopbackPort(port, timeoutMs = 250) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port })
    let settled = false
    const done = (listening) => {
      if (settled) return
      settled = true
      try {
        socket.destroy()
      } catch {
        /* ignore */
      }
      resolve(listening)
    }
    socket.setTimeout(timeoutMs)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

/** Discover which candidate loopback ports are currently listening. */
export async function probeAllowedPorts(allowedPorts) {
  const results = await Promise.all(
    allowedPorts.map(async (port) => ({
      port,
      listening: await probeLoopbackPort(port),
    })),
  )
  return results
}

/**
 * Create a TTL-bound registry of dynamically discovered workspace-owned ports.
 * Entries expire after `ttlMs` unless refreshed by use; ports are never
 * authorised merely because they were once observed.
 */
export function createDynamicPortRegistry(options = {}) {
  const ttlMs = Number.isFinite(options.ttlMs) && options.ttlMs >= 1000 ? options.ttlMs : 900000
  const now = typeof options.now === 'function' ? options.now : () => Date.now()
  const entries = new Map()

  const prune = () => {
    const current = now()
    for (const [port, expiresAt] of entries) {
      if (expiresAt <= current) entries.delete(port)
    }
  }

  return {
    add(ports) {
      const current = now()
      const added = []
      for (const raw of ports || []) {
        const port = Number(raw)
        if (!Number.isInteger(port) || port < 1024 || port > 65535) continue
        entries.set(port, current + ttlMs)
        added.push(port)
      }
      return added
    },
    has(port) {
      const p = Number(port)
      const expiresAt = entries.get(p)
      if (expiresAt === undefined) return false
      if (expiresAt <= now()) {
        entries.delete(p)
        return false
      }
      return true
    },
    refresh(port) {
      const p = Number(port)
      if (!this.has(p)) return false
      entries.set(p, now() + ttlMs)
      return true
    },
    values() {
      prune()
      return [...entries.keys()]
    },
    toSet() {
      prune()
      return new Set(entries.keys())
    },
    clear() {
      entries.clear()
    },
    get size() {
      prune()
      return entries.size
    },
  }
}
