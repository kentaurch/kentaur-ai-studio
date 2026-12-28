import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'

import { normalizeConfig } from '../host/config.js'
import {
  PREVIEW_BRIDGE_PATH,
  filterInboundCookies,
  filterSetCookieHeaders,
  injectBridgeScript,
  normalizeParentOrigin,
  rewritePreviewLocationHeader,
  startPreviewOriginManager,
} from '../host/preview-origin.js'
import { buildBridgeScript } from '../host/bridge-script.js'
import { createLocalStudio } from '../core/local-studio.mjs'

const tempDirs = []
const closers = []

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) {
    try { await close() } catch { /* ignore */ }
  }
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

async function makeTempWorkspace(html = '<!doctype html><html><head><title>Fixture</title></head><body><h1>Fixture</h1></body></html>') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-preview-isolation-'))
  tempDirs.push(dir)
  await fs.writeFile(path.join(dir, 'index.html'), html)
  await fs.writeFile(path.join(dir, 'literal.js'), 'export const mount = "/kentaur-ai-studio/preview/5173";\n')
  await fs.writeFile(path.join(dir, 'literal.css'), 'a { background: url("/kentaur-ai-studio/preview/5173/x.png"); }\n')
  return dir
}

const rawSockets = new WeakMap()

function listen(server) {
  const sockets = new Set()
  rawSockets.set(server, sockets)
  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}

function closeServer(server) {
  return new Promise((resolve) => {
    try { server.close(() => resolve()) } catch { resolve() }
    for (const socket of rawSockets.get(server) || []) {
      try { socket.destroy() } catch { /* ignore */ }
    }
    try { server.closeAllConnections?.() } catch { /* ignore */ }
  })
}

function request(port, { host, reqPath = '/', method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const finalHeaders = { Host: host, ...headers }
    if (body !== undefined) finalHeaders['Content-Length'] = String(Buffer.byteLength(body))
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers: finalHeaders }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString('utf8'),
      }))
    })
    req.on('error', reject)
    if (body !== undefined) req.write(body)
    req.end()
  })
}

async function openRawUpgrade(port, host, origin) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port })
    const timer = setTimeout(() => reject(new Error('upgrade timeout')), 5000)
    let buffer = ''
    const cleanup = () => clearTimeout(timer)
    socket.on('error', (err) => { cleanup(); reject(err) })
    socket.on('connect', () => {
      const lines = [
        'GET /hmr HTTP/1.1',
        `Host: ${host}`,
        `Origin: ${origin}`,
        'Connection: Upgrade',
        'Upgrade: websocket',
        'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version: 13',
        '',
        '',
      ]
      socket.write(lines.join('\r\n'))
    })
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      if (buffer.includes('\r\n\r\n')) {
        cleanup()
        resolve({ socket, head: buffer })
      }
    })
  })
}

describe('isolated preview origin helpers', () => {
  it('filters DSH cookies and rewrites or blocks redirects safely', () => {
    assert.equal(
      filterInboundCookies('dsh_session=secret; app=1; better-auth.session=x; theme=dark'),
      'app=1; theme=dark',
    )
    assert.equal(filterInboundCookies(''), '')
    const filtered = filterSetCookieHeaders([
      'app=2; Domain=127.0.0.1; Path=/; HttpOnly',
      'dsh_session=evil; Path=/',
      '__Host-session=x; Path=/',
    ])
    assert.deepEqual(filtered, ['app=2; Path=/; HttpOnly; SameSite=Lax'])

    const sameOrigin = rewritePreviewLocationHeader('http://127.0.0.1:5173/login?next=/', 5173, '/start')
    assert.deepEqual(sameOrigin, { ok: true, location: '/login?next=/' })
    const relative = rewritePreviewLocationHeader('../next', 5173, '/dir/page')
    assert.equal(relative.ok, true)
    assert.equal(relative.location, '/next')
    for (const blocked of [
      'https://127.0.0.1:5173/x',
      'http://127.0.0.1:6000/x',
      '//evil.example/x',
      'http://user:pass@127.0.0.1:5173/x',
      '/bad\\path',
    ]) {
      assert.equal(rewritePreviewLocationHeader(blocked, 5173, '/').ok, false, blocked)
    }
  })

  it('injects only the bridge script tag and preserves all app text and code bytes', () => {
    const html = '<!doctype html><html><head><title>Literal /kentaur-ai-studio/preview/5173</title></head><body><script>const x = "/kentaur-ai-studio/preview/5173";</script></body></html>'
    const out = injectBridgeScript(html)
    assert.equal(
      out,
      '<!doctype html><html><head><script src="/__kentaur_ai_studio_bridge.js" data-kentaur-ai-studio-ui="1"></script><title>Literal /kentaur-ai-studio/preview/5173</title></head><body><script>const x = "/kentaur-ai-studio/preview/5173";</script></body></html>',
    )
    assert.equal(injectBridgeScript(out), out)
    assert.equal(normalizeParentOrigin('https://studio.example'), 'https://studio.example')
    assert.equal(normalizeParentOrigin('https://studio.example/'), 'https://studio.example')
    assert.equal(normalizeParentOrigin('https://studio.example/path'), '')
    assert.equal(normalizeParentOrigin('javascript:alert(1)'), '')
    assert.equal(normalizeParentOrigin(''), '')

    const bridge = buildBridgeScript('https://studio.example')
    assert.ok(bridge.includes('var PARENT_ORIGIN = "https://studio.example";'))
    assert.ok(bridge.includes('event.origin !== PARENT_ORIGIN || event.source !== window.parent'))
    assert.ok(bridge.includes('postMessage({ protocol: PROTO, type: type, payload: payload }, PARENT_ORIGIN)'))
    assert.equal(buildBridgeScript('not-an-origin').includes("var PARENT_ORIGIN = '';"), true)
  })

  it('supports configured preview domains, parent-origin isolation, TTL and LRU eviction', async () => {
    const workspace = await makeTempWorkspace()
    let clock = 1000
    const proxyConfig = normalizeConfig({}).proxy
    const manager = await startPreviewOriginManager({
      proxyConfig,
      previewConfig: {
        port: 0,
        baseDomain: 'preview.example.com',
        publicScheme: 'https',
        ttlMs: 60000,
        maxPreviews: 2,
      },
      now: () => clock,
    })
    closers.push(() => manager.close())

    await assert.rejects(
      () => manager.createPreview({
        target: { kind: 'workspace', workspaceRootDir: workspace },
        parentOrigin: 'https://studio.example/path',
      }),
      /valid parent origin/,
    )
    const first = await manager.createPreview({
      target: { kind: 'workspace', workspaceRootDir: workspace },
      parentOrigin: 'https://studio.example',
    })
    assert.match(first.origin, /^https:\/\/[0-9a-f]{24}\.preview\.example\.com$/)
    assert.equal(first.host, new URL(first.origin).hostname)
    assert.equal(first.url, `${first.origin}/`)

    const root = await request(manager.port, { host: first.host, reqPath: '/' })
    assert.equal(root.status, 200)
    assert.ok(root.body.includes('var PARENT_ORIGIN = "https://studio.example";') === false)
    const bridge = await request(manager.port, { host: first.host, reqPath: PREVIEW_BRIDGE_PATH })
    assert.ok(bridge.body.includes('var PARENT_ORIGIN = "https://studio.example";'))

    const second = await manager.createPreview({
      target: { kind: 'workspace', workspaceRootDir: workspace },
      parentOrigin: 'https://studio.example',
    })
    const third = await manager.createPreview({
      target: { kind: 'workspace', workspaceRootDir: workspace },
      parentOrigin: 'https://studio.example',
    })
    // Creating the third preview evicts the least-recently-used first entry.
    assert.equal((await request(manager.port, { host: first.host, reqPath: '/' })).status, 403)
    assert.equal((await request(manager.port, { host: second.host, reqPath: '/' })).status, 200)
    assert.equal((await request(manager.port, { host: third.host, reqPath: '/' })).status, 200)

    clock += 61000
    assert.equal((await request(manager.port, { host: second.host, reqPath: '/' })).status, 403)
  })
})

describe('port preview proxy', () => {
  it('preserves bodies, filters cookies, blocks cross-origin redirects/writes and proxies HMR websockets', async () => {
    const seen = []
    let upgradeRequestHeaders = null
    const upstream = http.createServer((req, res) => {
      seen.push({ url: req.url, method: req.method, headers: req.headers })
      if (req.url === '/redirect') {
        const port = upstream.address().port
        res.writeHead(302, { Location: `http://127.0.0.1:${port}/login?x=1` })
        res.end()
        return
      }
      if (req.url === '/redirect-bad') {
        res.writeHead(302, { Location: 'http://127.0.0.1:1/evil' })
        res.end()
        return
      }
      if (req.url === '/cookies') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Frame-Options': 'DENY',
          'Content-Security-Policy': "default-src 'none'",
          'Set-Cookie': ['app=2; Domain=127.0.0.1; Path=/', 'dsh_session=bad; Path=/'],
        })
        res.end('<html><head><title>Cookies</title></head><body>literal /kentaur-ai-studio/preview/9999</body></html>')
        return
      }
      if (req.url === '/api') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ method: req.method, headers: req.headers, body: '' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end('<html><head><title>Port fixture</title></head><body>literal /kentaur-ai-studio/preview/9999</body></html>')
    })
    upstream.on('upgrade', (req, socket) => {
      upgradeRequestHeaders = req.headers
      socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n')
      socket.on('data', (chunk) => socket.write(chunk))
    })
    const port = await listen(upstream)
    closers.push(() => closeServer(upstream))

    const workspace = await makeTempWorkspace()
    const config = normalizeConfig({ proxy: { allowedPorts: [port], allowMutations: true } })
    const studio = createLocalStudio({ workspace, config })
    closers.push(() => studio.dispose())
    const preview = await studio.createPreview({ kind: 'port', port }, 'http://127.0.0.1:3080')
    const previewUrl = new URL(preview.origin)
    const previewPort = Number(previewUrl.port)
    const host = previewUrl.host

    const root = await request(previewPort, { host, reqPath: '/' })
    assert.equal(root.status, 200)
    assert.match(root.body, /<script src="\/__kentaur_ai_studio_bridge\.js" data-kentaur-ai-studio-ui="1"><\/script>/)
    assert.match(root.body, /literal \/kentaur-ai-studio\/preview\/9999/)
    assert.equal(root.headers['x-frame-options'], undefined)
    assert.equal(root.headers['content-security-policy'], undefined)

    const cookies = await request(previewPort, {
      host,
      reqPath: '/cookies',
      headers: { Cookie: 'dsh_session=secret; app=1' },
    })
    assert.equal(cookies.status, 200)
    assert.deepEqual(cookies.headers['set-cookie'], ['app=2; Path=/; SameSite=Lax'])
    const cookieSeen = seen.find((entry) => entry.url === '/cookies')
    assert.equal(cookieSeen.headers.cookie, 'app=1')

    const api = await request(previewPort, {
      host,
      reqPath: '/api',
      headers: { Cookie: 'dsh_session=secret; app=1', Authorization: 'Bearer should-strip' },
    })
    assert.equal(api.status, 200)
    const apiData = JSON.parse(api.body)
    assert.equal(apiData.headers.cookie, 'app=1')
    assert.equal(apiData.headers.authorization, undefined)
    assert.equal(apiData.headers.host, `127.0.0.1:${port}`)

    const redirect = await request(previewPort, { host, reqPath: '/redirect' })
    assert.equal(redirect.status, 302)
    assert.equal(redirect.headers.location, '/login?x=1')

    const blockedRedirect = await request(previewPort, { host, reqPath: '/redirect-bad' })
    assert.equal(blockedRedirect.status, 502)

    const mutationDenied = await request(previewPort, {
      host,
      reqPath: '/api',
      method: 'POST',
      body: JSON.stringify({ hello: 'world' }),
      headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
    })
    assert.equal(mutationDenied.status, 403)

    const mutation = await request(previewPort, {
      host,
      reqPath: '/api',
      method: 'POST',
      body: JSON.stringify({ hello: 'world' }),
      headers: { 'Content-Type': 'application/json', Origin: preview.origin },
    })
    assert.equal(mutation.status, 200)
    const mutationSeen = seen.filter((entry) => entry.method === 'POST').pop()
    assert.equal(mutationSeen.headers.origin, `http://127.0.0.1:${port}`)

    const badUpgrade = await openRawUpgrade(previewPort, host, 'http://evil.example')
    assert.match(badUpgrade.head, /^HTTP\/1\.1 403 /)
    badUpgrade.socket.destroy()

    const goodUpgrade = await openRawUpgrade(previewPort, host, preview.origin)
    assert.match(goodUpgrade.head, /^HTTP\/1\.1 101 /)
    assert.equal(upgradeRequestHeaders.origin, `http://127.0.0.1:${port}`)
    const echoed = new Promise((resolve) => goodUpgrade.socket.once('data', (chunk) => resolve(chunk.toString('utf8'))))
    goodUpgrade.socket.write('hmr-ping')
    assert.equal(await echoed, 'hmr-ping')
    goodUpgrade.socket.destroy()
  })

  it('rejects writes when allowMutations is false and blocks unapproved target ports', async () => {
    const workspace = await makeTempWorkspace()
    const studio = createLocalStudio({ workspace })
    closers.push(() => studio.dispose())
    await assert.rejects(() => studio.createPreview({ kind: 'port', port: 3306 }, 'http://127.0.0.1:3080'), /permanently blocked/)
    await assert.rejects(() => studio.createPreview({ kind: 'port', port: 6123 }, 'http://127.0.0.1:3080'), /not in proxy\.allowedPorts/)
    const preview = await studio.createPreview({ kind: 'port', port: 5173 }, 'http://127.0.0.1:3080')
    const previewUrl = new URL(preview.origin)
    const denied = await request(Number(previewUrl.port), {
      host: previewUrl.host,
      reqPath: '/api',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: preview.origin },
      body: '{}',
    })
    assert.equal(denied.status, 405)

    const config = normalizeConfig({})
    const manager = await startPreviewOriginManager({
      proxyConfig: config.proxy,
      previewConfig: config.preview,
    })
    closers.push(() => manager.close())
    await assert.rejects(
      () => manager.createPreview({ target: { kind: 'port', port: 3080 }, parentOrigin: 'http://127.0.0.1:3080' }),
      /not in proxy\.allowedPorts/,
    )
  })
})
