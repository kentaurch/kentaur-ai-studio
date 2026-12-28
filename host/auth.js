/**
 * Fail-closed connection admission and CSRF/proxy-header guard for Kentaur AI Studio.
 *
 * @module kentaur-ai-studio/host/auth
 */

export const CLIENT_HEADER = 'x-kentaur-ai-studio'

export const FORWARDING_HEADERS = Object.freeze([
  'forwarded',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-forwarded-port',
  'x-forwarded-prefix',
  'x-real-ip',
])

export function headerOf(request, name) {
  const headers = request !== null && typeof request === 'object' ? request.headers : undefined
  if (headers === undefined || headers === null) return undefined
  if (typeof headers.get === 'function') {
    const value = headers.get(name)
    return value === null ? undefined : value
  }
  if (typeof headers !== 'object') return undefined
  const lower = name.toLowerCase()
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() !== lower) continue
    const value = headers[key]
    if (Array.isArray(value)) return value.length === 0 ? undefined : String(value[0])
    return value === undefined ? undefined : String(value)
  }
  return undefined
}

export function trustHeaders(request) {
  const headers = request !== null && typeof request === 'object' ? request.headers : undefined
  const result = {}
  if (headers === undefined || headers === null) return result
  if (typeof headers.get === 'function' && typeof headers.forEach === 'function') {
    headers.forEach((value, key) => {
      result[String(key).toLowerCase()] = String(value)
    })
    return result
  }
  for (const key of Object.keys(headers)) {
    const value = headers[key]
    if (value === undefined) continue
    result[key.toLowerCase()] = Array.isArray(value) ? String(value[0]) : String(value)
  }
  return result
}

export function sameOrigin(origin, host) {
  if (typeof origin !== 'string' || origin === '') return 'missing Origin header'
  if (typeof host !== 'string' || host === '') return 'missing Host header'
  let originUrl
  try {
    originUrl = new URL(origin)
  } catch {
    return 'unparseable Origin header'
  }
  if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') return 'Origin is not http(s)'
  if (originUrl.username !== '' || originUrl.password !== '') return 'Origin carries credentials'
  if (originUrl.pathname !== '/' || originUrl.search !== '' || originUrl.hash !== '') {
    return 'Origin carries a path, query, or fragment'
  }
  if (originUrl.origin !== origin) return 'Origin is not canonical'
  let hostUrl
  try {
    hostUrl = new URL(`${originUrl.protocol}//${host}`)
  } catch {
    return 'unparseable Host header'
  }
  if (hostUrl.username !== '' || hostUrl.password !== '') return 'Host header carries credentials'
  if (hostUrl.pathname !== '/' || hostUrl.search !== '' || hostUrl.hash !== '') {
    return 'Host header carries extra components'
  }
  if (hostUrl.host !== originUrl.host) return 'Origin does not match Host authority'
  return true
}

export function forwardingHeaderOf(request) {
  for (const name of FORWARDING_HEADERS) {
    if (headerOf(request, name) !== undefined) return name
  }
  const headers = request !== null && typeof request === 'object' ? request.headers : undefined
  if (headers === undefined || headers === null) return null
  if (typeof headers.forEach === 'function' && typeof headers.get === 'function') {
    let found = null
    headers.forEach((_value, key) => {
      if (found === null && String(key).toLowerCase().startsWith('x-forwarded-')) {
        found = String(key).toLowerCase()
      }
    })
    return found
  }
  if (typeof headers !== 'object') return null
  for (const key of Object.keys(headers)) {
    if (headers[key] !== undefined && key.toLowerCase().startsWith('x-forwarded-')) {
      return key.toLowerCase()
    }
  }
  return null
}

export function checkForwardingHeaders(request, allowForwardedHeaders) {
  if (allowForwardedHeaders === true) return { ok: true }
  const header = forwardingHeaderOf(request)
  if (header === null) return { ok: true }
  return {
    ok: false,
    status: 403,
    reason: `request carries reverse-proxy header "${header}"; set proxy.allowForwardedHeaders: true only behind an authenticated reverse proxy`,
  }
}

function admissionOutcome(admission) {
  if (admission === null || typeof admission !== 'object') {
    return { ok: false, status: 403, reason: 'connection admission returned no decision' }
  }
  if ('rejection' in admission && admission.rejection !== undefined) {
    const status = admission.rejection === 401 ? 401 : 403
    return {
      ok: false,
      status,
      reason: status === 401 ? 'not authenticated' : 'not admitted by the Harness gateway',
    }
  }
  if ('peer' in admission && admission.peer !== undefined) {
    return { ok: true, peer: admission.peer }
  }
  return { ok: false, status: 403, reason: 'connection admission returned no peer' }
}

function admit(request, connection) {
  if (connection === undefined || connection === null || typeof connection.admit !== 'function') {
    return { ok: false, status: 503, reason: 'Harness connection service is unavailable' }
  }
  let admission
  try {
    admission = connection.admit({ headers: trustHeaders(request) })
  } catch (error) {
    return {
      ok: false,
      status: 403,
      reason: `connection admission failed (${error instanceof Error ? error.name : 'error'})`,
    }
  }
  return admissionOutcome(admission)
}

/**
 * Authorize one same-origin request to API, bridge, workspace, or preview routes.
 * @param {{request: object, connection: object|undefined, mutating?: boolean, allowForwardedHeaders?: boolean}} input
 */
export function authorizeRequest(input) {
  const request = input?.request
  if (request === undefined || request === null) {
    return { ok: false, status: 400, reason: 'missing request' }
  }
  const forwarded = checkForwardingHeaders(request, input.allowForwardedHeaders)
  if (forwarded.ok !== true) return forwarded
  const site = String(headerOf(request, 'sec-fetch-site') ?? '').toLowerCase()
  if (site === 'cross-site' || site === 'same-site') {
    return { ok: false, status: 403, reason: `refused a ${site} request` }
  }
  const origin = headerOf(request, 'origin')
  if (origin !== undefined) {
    const originCheck = sameOrigin(origin, headerOf(request, 'host'))
    if (originCheck !== true) return { ok: false, status: 403, reason: originCheck }
  }
  if (input.mutating === true) {
    if (headerOf(request, CLIENT_HEADER) !== '1') {
      return { ok: false, status: 403, reason: `missing required ${CLIENT_HEADER} request header` }
    }
  }
  return admit(request, input.connection)
}
