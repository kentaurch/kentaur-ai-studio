/**
 * Normalized configuration for Kentaur AI Studio (`kentaur-ai-studio`).
 * 100% generic & dependency-free — zero host-specific or vendor-specific ports.
 * Host operators can tighten `proxy.blockedPorts` / `proxy.allowedPorts` in
 * their deployment's profile `cordis.patch.yml`.
 *
 * Precedence (highest wins):
 *   1. UNIVERSAL_BLOCKED_PORTS (SSH, DBs, Docker, debuggers)
 *   2. runtimeBlockedPorts (dynamically includes DSH's own listener port)
 *   3. proxy.blockedPorts (operator-private host blocks, e.g. reverse proxy/git/admin)
 *   4. proxy.allowedPorts (explicit allowlist; falls back to DEFAULT_ALLOWED_PORTS)
 *
 * @module kentaur-ai-studio/host/config
 */

/** Universally sensitive system/database/debugger ports never suitable for web preview. */
export const UNIVERSAL_BLOCKED_PORTS = Object.freeze([
  22,    // SSH
  2375,  // Docker daemon (unencrypted)
  2376,  // Docker daemon (TLS)
  3306,  // MySQL / MariaDB
  5432,  // PostgreSQL
  5900,  // VNC
  6379,  // Redis
  9222,  // Chrome DevTools remote debugging
  9229,  // Node.js inspector
  9230,  // DSH Node.js inspector
  11211, // Memcached
  27017, // MongoDB
])

/** Generic community web-app dev-server ports permitted by default. */
export const DEFAULT_ALLOWED_PORTS = Object.freeze([
  3000,
  3001,
  3002,
  4000,
  4173,
  4200,
  4321,
  5173,
  5174,
  5175,
  8000,
  8080,
  8081,
  8787,
  8788,
])

function isValidUnprivilegedPort(value) {
  return Number.isInteger(value) && value >= 1024 && value <= 65535
}

/** Extract numeric port from a listener origin string (e.g. loopback port 3080 -> 3080). */
export function extractOriginPort(origin) {
  if (typeof origin !== 'string' || origin.trim() === '') return null
  try {
    const parsed = new URL(origin)
    if (parsed.port) {
      const n = Number(parsed.port)
      return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : null
    }
    if (parsed.protocol === 'http:') return 80
    if (parsed.protocol === 'https:') return 443
    return null
  } catch {
    return null
  }
}

/**
 * Normalize raw Cordis row config into deterministic, safe defaults.
 * @param {unknown} raw
 * @param {{ listenerOrigin?: string, runtimeBlockedPorts?: number[] }} [runtime]
 */
export function normalizeConfig(raw, runtime = {}) {
  const input = raw && typeof raw === 'object' ? raw : {}
  const proxyIn = input.proxy && typeof input.proxy === 'object' ? input.proxy : {}
  const shotIn = input.screenshot && typeof input.screenshot === 'object' ? input.screenshot : {}
  const toolsIn = input.tools && typeof input.tools === 'object' ? input.tools : {}
  const previewIn = input.preview && typeof input.preview === 'object' ? input.preview : {}

  const blockedSet = new Set(UNIVERSAL_BLOCKED_PORTS)

  const selfPort = extractOriginPort(runtime.listenerOrigin)
  if (selfPort !== null) blockedSet.add(selfPort)

  if (Array.isArray(runtime.runtimeBlockedPorts)) {
    for (const p of runtime.runtimeBlockedPorts) {
      const n = Number(p)
      if (Number.isInteger(n) && n >= 1 && n <= 65535) blockedSet.add(n)
    }
  }

  if (Array.isArray(proxyIn.blockedPorts)) {
    for (const p of proxyIn.blockedPorts) {
      const n = Number(p)
      if (Number.isInteger(n) && n >= 1 && n <= 65535) blockedSet.add(n)
    }
  }

  const rawAllowed = Array.isArray(proxyIn.allowedPorts)
    ? proxyIn.allowedPorts
    : DEFAULT_ALLOWED_PORTS
  const allowedPorts = []
  const seen = new Set()
  for (const p of rawAllowed) {
    const n = Number(p)
    if (isValidUnprivilegedPort(n) && !blockedSet.has(n) && !seen.has(n)) {
      seen.add(n)
      allowedPorts.push(n)
    }
  }

  const timeoutMsRaw = Number(shotIn.timeoutMs)
  const timeoutMs = Number.isFinite(timeoutMsRaw) && timeoutMsRaw >= 3000 && timeoutMsRaw <= 60000
    ? Math.trunc(timeoutMsRaw)
    : 20000

  const ttlRaw = Number(proxyIn.dynamicPortTtlMs)
  const dynamicPortTtlMs = Number.isFinite(ttlRaw) && ttlRaw >= 10000 && ttlRaw <= 86400000
    ? Math.trunc(ttlRaw)
    : 900000

  const maxPendingRaw = Number(shotIn.maxPending)
  const maxPending = Number.isInteger(maxPendingRaw) && maxPendingRaw >= 0 && maxPendingRaw <= 16
    ? maxPendingRaw
    : 3

  const previewPortRaw = Number(previewIn.port)
  const previewPort = Number.isInteger(previewPortRaw) && previewPortRaw >= 0 && previewPortRaw <= 65535
    ? previewPortRaw
    : 0
  const previewScheme = previewIn.publicScheme === 'https' ? 'https' : 'http'
  const baseDomainRaw = typeof previewIn.baseDomain === 'string' && previewIn.baseDomain.trim() !== ''
    ? previewIn.baseDomain.trim().toLowerCase().replace(/^\.+|\.+$/g, '')
    : (typeof process.env.KENTAUR_AI_STUDIO_PREVIEW_BASE_DOMAIN === 'string'
        ? process.env.KENTAUR_AI_STUDIO_PREVIEW_BASE_DOMAIN.trim().toLowerCase().replace(/^\.+|\.+$/g, '')
        : '')
  let baseDomain = ''
  if (baseDomainRaw !== '' && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(baseDomainRaw) && baseDomainRaw.length <= 200) {
    baseDomain = baseDomainRaw
  }
  const retentionFilesRaw = Number(shotIn.retentionMaxFiles)
  const retentionMaxFiles = Number.isInteger(retentionFilesRaw) && retentionFilesRaw >= 1 && retentionFilesRaw <= 1000
    ? retentionFilesRaw
    : 50
  const retentionAgeRaw = Number(shotIn.retentionMaxAgeMs)
  const retentionMaxAgeMs = Number.isFinite(retentionAgeRaw) && retentionAgeRaw >= 60000 && retentionAgeRaw <= 2592000000
    ? Math.trunc(retentionAgeRaw)
    : 86400000
  const allowNoSandbox = shotIn.allowNoSandbox === true || process.env.KENTAUR_AI_STUDIO_ALLOW_NO_SANDBOX === '1'

  // Optional host-private upstream Origin/Referer authority for apps that
  // enforce an Origin allowlist. Must be a bare http(s) origin.
  let upstreamOrigin = ''
  if (typeof proxyIn.upstreamOrigin === 'string' && proxyIn.upstreamOrigin.trim()) {
    const candidate = proxyIn.upstreamOrigin.trim()
    try {
      const parsed = new URL(candidate)
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.username === '' &&
        parsed.password === '' &&
        parsed.pathname === '/' &&
        parsed.search === '' &&
        parsed.hash === '' &&
        parsed.origin === candidate
      ) {
        upstreamOrigin = candidate
      }
    } catch {
      /* ignore invalid override */
    }
  }

  return {
    proxy: {
      requireLoopbackListener: proxyIn.requireLoopbackListener !== false,
      allowForwardedHeaders: proxyIn.allowForwardedHeaders === true,
      allowMutations: proxyIn.allowMutations === true,
      allowDynamicWorkspacePorts: proxyIn.allowDynamicWorkspacePorts !== false,
      dynamicPortTtlMs,
      upstreamOrigin,
      allowedPorts: Object.freeze(allowedPorts),
      blockedPorts: Object.freeze([...blockedSet]),
      maxResponseBytes: 15 * 1024 * 1024,
      requestTimeoutMs: 15000,
    },
    screenshot: {
      enabled: shotIn.enabled !== false,
      chromePath: typeof shotIn.chromePath === 'string' ? shotIn.chromePath.trim() : '',
      chromiumCacheDir: typeof shotIn.chromiumCacheDir === 'string' ? shotIn.chromiumCacheDir.trim() : '',
      timeoutMs,
      forwardCookies: shotIn.forwardCookies === true,
      maxPending,
      maxWidth: 2560,
      maxHeight: 1600,
      maxPixels: 4_194_304,
      maxConcurrent: 1,
      allowNoSandbox,
      retentionMaxFiles,
      retentionMaxAgeMs,
    },
    preview: {
      host: '127.0.0.1',
      port: previewPort,
      baseDomain,
      publicScheme: previewScheme,
      ttlMs: 1800000,
      maxPreviews: 100,
    },
    tools: {
      enabled: toolsIn.enabled !== false,
    },
  }
}
