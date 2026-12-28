import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'

import { apply } from '../index.js'

const PACKAGE_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
const tempDirs = []
const harnesses = []

afterEach(async () => {
  for (const close of harnesses.splice(0).reverse()) await close()
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

async function makeWorkspace() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-host-routes-'))
  tempDirs.push(dir)
  await fs.writeFile(path.join(dir, 'index.html'), '<!doctype html><html><head><title>Host Fixture</title></head><body><h1>Host fixture</h1><p>literal /kentaur-ai-studio/preview/5173</p></body></html>')
  await fs.writeFile(path.join(dir, 'app.js'), 'console.log("/kentaur-ai-studio/preview/5173")\n')
  return dir
}

function request(port, reqPath, options = {}) {
  return new Promise((resolve, reject) => {
    const headers = { ...(options.headers || {}) }
    const body = options.body
    if (body !== undefined && headers['Content-Type'] === undefined) headers['Content-Type'] = 'application/json'
    if (body !== undefined) headers['Content-Length'] = String(Buffer.byteLength(body))
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method: options.method || 'GET', headers }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        let json = null
        try { json = JSON.parse(text) } catch { /* not json */ }
        resolve({ status: res.statusCode, headers: res.headers, text, json })
      })
    })
    req.on('error', reject)
    if (body !== undefined) req.write(body)
    req.end()
  })
}

async function startHarness({ cwd, config = {}, admitted = true } = {}) {
  const routes = new Map()
  const disposers = []
  let isAdmitted = admitted
  const ctx = {
    logger: { info() {}, warn() {} },
    webServer: {
      getOrigin: () => 'http://127.0.0.1:3080',
      register: (def) => {
        routes.set(def.path, def.handler)
        return () => routes.delete(def.path)
      },
    },
    connection: {
      admit: () => (isAdmitted ? { peer: { id: 'test-peer' } } : { rejection: 401 }),
    },
    effect: (fn) => {
      const disposer = fn()
      if (typeof disposer === 'function') disposers.push(disposer)
    },
    get: (name) => {
      if (name !== 'sessions') return undefined
      return { get: (id) => (id === 'sess-1' ? { header: { cwd } } : undefined) }
    },
    inject: () => {},
  }
  apply(ctx, config)
  const server = http.createServer((req, res) => {
    const pathname = new URL(String(req.url || '/'), 'http://127.0.0.1').pathname
    const handler = routes.get(pathname)
    if (!handler) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ ok: false, message: 'not found' }))
      return
    }
    Promise.resolve(handler(req, res)).catch((error) => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, message: error instanceof Error ? error.message : String(error) }))
      }
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  const close = async () => {
    await new Promise((resolve) => {
      try { server.close(() => resolve()) } catch { resolve() }
      try { server.closeAllConnections?.() } catch { /* ignore */ }
    })
    for (const dispose of disposers.reverse()) {
      try { await dispose() } catch { /* ignore */ }
    }
  }
  harnesses.push(close)
  return {
    port,
    base: `http://127.0.0.1:${port}`,
    routePaths: [...routes.keys()],
    setAdmitted: (value) => { isAdmitted = value },
  }
}

describe('DSH host plugin routes', () => {
  it('registers only API routes and enforces admission, forwarding headers and target session validation', async () => {
    const workspace = await makeWorkspace()
    const harness = await startHarness({ cwd: workspace, config: { tools: { enabled: false } } })
    assert.deepEqual(
      harness.routePaths.sort(),
      [
        '/kentaur-ai-studio/api/health',
        '/kentaur-ai-studio/api/preview',
        '/kentaur-ai-studio/api/screenshot',
        '/kentaur-ai-studio/api/targets',
      ],
    )

    harness.setAdmitted(false)
    const denied = await request(harness.port, '/kentaur-ai-studio/api/health')
    assert.equal(denied.status, 401)
    assert.equal(denied.json.ok, false)
    harness.setAdmitted(true)

    const health = await request(harness.port, '/kentaur-ai-studio/api/health')
    assert.equal(health.status, 200)
    assert.equal(health.json.ok, true)
    assert.equal(health.json.version, PACKAGE_VERSION)
    assert.equal(health.json.preview.isolatedOrigin, true)
    assert.ok(Number.isInteger(health.json.preview.port) && health.json.preview.port > 0)

    const forwarded = await request(harness.port, '/kentaur-ai-studio/api/health', {
      headers: { 'x-forwarded-for': '203.0.113.10' },
    })
    assert.equal(forwarded.status, 403)
    assert.match(forwarded.json.message, /reverse-proxy header/)

    const badSession = await request(harness.port, '/kentaur-ai-studio/api/targets?session=..%2Fbad')
    assert.equal(badSession.status, 400)
    const empty = await request(harness.port, '/kentaur-ai-studio/api/targets')
    assert.equal(empty.status, 200)
    assert.equal(empty.json.hasWorkspace, false)
    const targets = await request(harness.port, '/kentaur-ai-studio/api/targets?session=sess-1&refresh=1')
    assert.equal(targets.status, 200)
    assert.equal(targets.json.ok, true)
    const workspaceTarget = targets.json.targets.find((target) => target.kind === 'workspace')
    assert.ok(workspaceTarget)
    assert.equal(workspaceTarget.sessionId, 'sess-1')

    for (const legacy of [
      '/kentaur-ai-studio/bridge.js',
      '/kentaur-ai-studio/preview/5173/',
      '/kentaur-ai-studio/workspace/sess-1/index.html',
    ]) {
      const response = await request(harness.port, legacy)
      assert.equal(response.status, 404, legacy)
    }
  })

  it('authorizes preview creation and serves isolated workspace previews at root', async () => {
    const workspace = await makeWorkspace()
    const harness = await startHarness({ cwd: workspace, config: { tools: { enabled: false } } })
    const base = harness.base
    const postHeaders = { Origin: base, 'x-kentaur-ai-studio': '1' }

    const method = await request(harness.port, '/kentaur-ai-studio/api/preview')
    assert.equal(method.status, 405)

    const noHeader = await request(harness.port, '/kentaur-ai-studio/api/preview', {
      method: 'POST',
      headers: { Origin: base },
      body: JSON.stringify({ kind: 'workspace', sessionId: 'sess-1' }),
    })
    assert.equal(noHeader.status, 403)

    const wrongOrigin = await request(harness.port, '/kentaur-ai-studio/api/preview', {
      method: 'POST',
      headers: { Origin: 'http://evil.example', 'x-kentaur-ai-studio': '1' },
      body: JSON.stringify({ kind: 'workspace', sessionId: 'sess-1' }),
    })
    assert.equal(wrongOrigin.status, 403)

    const blockedPort = await request(harness.port, '/kentaur-ai-studio/api/preview', {
      method: 'POST',
      headers: postHeaders,
      body: JSON.stringify({ kind: 'port', port: 3306 }),
    })
    assert.equal(blockedPort.status, 403)
    assert.match(blockedPort.json.message, /permanently blocked/)

    const unlistedPort = await request(harness.port, '/kentaur-ai-studio/api/preview', {
      method: 'POST',
      headers: postHeaders,
      body: JSON.stringify({ kind: 'port', port: 6123 }),
    })
    assert.equal(unlistedPort.status, 403)
    assert.match(unlistedPort.json.message, /not in proxy\.allowedPorts/)

    const badSid = await request(harness.port, '/kentaur-ai-studio/api/preview', {
      method: 'POST',
      headers: postHeaders,
      body: JSON.stringify({ kind: 'workspace', sessionId: '../bad' }),
    })
    assert.equal(badSid.status, 400)

    const created = await request(harness.port, '/kentaur-ai-studio/api/preview', {
      method: 'POST',
      headers: postHeaders,
      body: JSON.stringify({ kind: 'workspace', sessionId: 'sess-1' }),
    })
    assert.equal(created.status, 200)
    assert.equal(created.json.ok, true)
    assert.match(created.json.origin, /^http:\/\/[0-9a-f]{24}\.localhost:\d+$/)
    assert.notEqual(created.json.origin, base)
    assert.equal(created.json.url, `${created.json.origin}/`)

    const previewUrl = new URL(created.json.origin)
    const root = await request(Number(previewUrl.port), '/', { headers: { Host: previewUrl.host } })
    assert.equal(root.status, 200)
    assert.match(root.text, /Host fixture/)
    assert.match(root.text, /literal \/kentaur-ai-studio\/preview\/5173/)
    assert.match(root.text, /__kentaur_ai_studio_bridge\.js/)
    const js = await request(Number(previewUrl.port), '/app.js', { headers: { Host: previewUrl.host } })
    assert.equal(js.status, 200)
    assert.equal(js.text, 'console.log("/kentaur-ai-studio/preview/5173")\n')
    const bridge = await request(Number(previewUrl.port), '/__kentaur_ai_studio_bridge.js', {
      headers: { Host: previewUrl.host },
    })
    assert.equal(bridge.status, 200)
    assert.ok(bridge.text.includes(`var PARENT_ORIGIN = ${JSON.stringify(base)};`))
  })

  it('requires authorization and validates screenshot requests before touching Chromium', async () => {
    const workspace = await makeWorkspace()
    const harness = await startHarness({ cwd: workspace, config: { tools: { enabled: false } } })
    const base = harness.base
    const okHeaders = { Origin: base, 'x-kentaur-ai-studio': '1' }

    const method = await request(harness.port, '/kentaur-ai-studio/api/screenshot')
    assert.equal(method.status, 405)

    const noHeader = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: { Origin: base },
      body: JSON.stringify({ kind: 'port', port: 5173 }),
    })
    assert.equal(noHeader.status, 403)

    const wrongOrigin = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: { Origin: 'http://evil.example', 'x-kentaur-ai-studio': '1' },
      body: JSON.stringify({ kind: 'port', port: 5173 }),
    })
    assert.equal(wrongOrigin.status, 403)

    const tooLarge = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: okHeaders,
      body: JSON.stringify({ padding: 'x'.repeat(25000) }),
    })
    assert.equal(tooLarge.status, 413)

    const invalidJson = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: okHeaders,
      body: '{not json',
    })
    assert.equal(invalidJson.status, 400)

    const badPath = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: okHeaders,
      body: JSON.stringify({ kind: 'port', port: 5173, path: '//evil.example' }),
    })
    assert.equal(badPath.status, 400)

    const badSession = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: okHeaders,
      body: JSON.stringify({ kind: 'workspace', sessionId: '../bad' }),
    })
    assert.equal(badSession.status, 400)

    const blockedPort = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: okHeaders,
      body: JSON.stringify({ kind: 'port', port: 3306 }),
    })
    assert.equal(blockedPort.status, 403)
    assert.match(blockedPort.json.message, /permanently blocked/)

    const unlistedPort = await request(harness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: okHeaders,
      body: JSON.stringify({ kind: 'port', port: 6123 }),
    })
    assert.equal(unlistedPort.status, 403)
    assert.match(unlistedPort.json.message, /not in proxy\.allowedPorts/)

    const disabledHarness = await startHarness({
      cwd: workspace,
      config: { screenshot: { enabled: false }, tools: { enabled: false } },
    })
    const disabled = await request(disabledHarness.port, '/kentaur-ai-studio/api/screenshot', {
      method: 'POST',
      headers: { Origin: disabledHarness.base, 'x-kentaur-ai-studio': '1' },
      body: JSON.stringify({ kind: 'workspace', sessionId: 'sess-1' }),
    })
    assert.equal(disabled.status, 503)
    assert.match(disabled.json.message, /screenshot capture is disabled/)
  })
})
