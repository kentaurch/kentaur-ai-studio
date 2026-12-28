import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, it } from 'node:test'

import {
  KENTAUR_AI_STUDIO_VERSION,
  LOCAL_STUDIO_PREFIX,
  createLocalStudio,
  startLocalStudioUi,
} from '../core/local-studio.mjs'
import { findChromiumBinary } from '../host/screenshot.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const tempDirs = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

const APP_JS = 'const mount = "/kentaur-ai-studio/preview/5173";\nconst literal = "/kentaur-ai-studio/workspace/local/app.js";\nconsole.log("fixture", mount, literal);\n'
const STYLE_CSS = 'body { background: url("/kentaur-ai-studio/preview/assets/bg.png"); }\n/* literal /kentaur-ai-studio text */\n'

async function makeWorkspace() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-ai-studio-core-'))
  tempDirs.push(dir)
  await fs.writeFile(
    path.join(dir, 'index.html'),
    '<!doctype html><html><head><title>Fixture</title><link rel="stylesheet" href="/style.css"></head><body><h1>Kentaur fixture</h1><p>literal /kentaur-ai-studio/preview/5173 text stays untouched</p><script src="/app.js"></script></body></html>\n',
  )
  await fs.writeFile(path.join(dir, 'app.js'), APP_JS)
  await fs.writeFile(path.join(dir, 'style.css'), STYLE_CSS)
  return dir
}

function previewRequest(port, hostHeader, reqPath, options = {}) {
  return new Promise((resolve, reject) => {
    const method = options.method || 'GET'
    const headers = { Host: hostHeader, ...(options.headers || {}) }
    const body = options.body
    if (body !== undefined) headers['Content-Length'] = String(Buffer.byteLength(body))
    const req = http.request({ hostname: '127.0.0.1', port, path: reqPath, method, headers }, (res) => {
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

function spawnMcp(args) {
  const child = spawn(process.execPath, [path.join(ROOT, 'bin', 'kentaur-ai-studio-mcp.mjs'), ...args], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
  const pending = new Map()
  const rl = readline.createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    const message = JSON.parse(line)
    const waiter = pending.get(message.id)
    if (waiter) {
      pending.delete(message.id)
      waiter.resolve(message)
    }
  })
  let nextId = 1
  return {
    child,
    get stderr() { return stderr },
    request(method, params = {}) {
      const id = nextId
      nextId += 1
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`MCP request timed out: ${method}; stderr=${stderr}`))
        }, 15000)
        pending.set(id, {
          resolve: (message) => {
            clearTimeout(timer)
            resolve(message)
          },
        })
        child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
      })
    },
    notify(method, params = {}) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
    },
    async close() {
      child.stdin.end()
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve()
        child.once('exit', resolve)
        setTimeout(() => {
          child.kill('SIGKILL')
          resolve()
        }, 3000)
      })
      rl.close()
    },
  }
}

describe('harness-agnostic local studio core', () => {
  it('discovers a confined static workspace target and serves the local UI', async () => {
    const workspace = await makeWorkspace()
    const studio = createLocalStudio({ workspace, config: { screenshot: { allowNoSandbox: true } } })
    const targets = await studio.resolveTargets(false)
    assert.equal(targets.ok, true)
    assert.equal(targets.hasWorkspace, true)
    assert.equal(targets.capabilities.localCore, true)
    const workspaceTarget = targets.targets.find((target) => target.kind === 'workspace')
    assert.ok(workspaceTarget, 'static workspace target missing')
    assert.equal(targets.defaultTargetId, workspaceTarget.id)
    assert.equal(workspaceTarget.kind, 'workspace')

    const ui = await startLocalStudioUi({ workspace, port: 0, studio })
    const base = ui.url.replace(/\/$/, '')
    try {
      const health = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/api/health`).then((response) => response.json())
      assert.equal(health.ok, true)
      assert.equal(health.name, 'Kentaur AI Studio')
      assert.equal(health.version, KENTAUR_AI_STUDIO_VERSION)
      assert.equal(health.mode, 'local-mcp-core')

      const html = await fetch(ui.url).then((response) => response.text())
      assert.match(html, /Kentaur AI Studio/)
      assert.match(html, /Local preview core/)

      const apiTargets = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/api/targets`).then((response) => response.json())
      assert.equal(apiTargets.ok, true)
      assert.ok(apiTargets.targets.some((target) => target.kind === 'workspace'))

      // Same-origin path-mounted preview and bridge routes were removed.
      const legacyPreview = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/workspace/local/index.html`)
      assert.equal(legacyPreview.status, 404)
      const legacyBridge = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/bridge.js`)
      assert.equal(legacyBridge.status, 404)

      const deniedPreview = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/api/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetId: workspaceTarget.id, kind: 'workspace' }),
      })
      assert.equal(deniedPreview.status, 403)

      const createdPreview = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/api/preview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: base, 'x-kentaur-ai-studio': '1' },
        body: JSON.stringify({ targetId: workspaceTarget.id, kind: 'workspace', sessionId: 'local' }),
      })
      assert.equal(createdPreview.status, 200)
      const preview = await createdPreview.json()
      assert.equal(preview.ok, true)
      const previewUrl = new URL(preview.origin)
      assert.notEqual(preview.origin, base)
      assert.match(previewUrl.hostname, /^[0-9a-f]{24}\.localhost$/)
      assert.equal(preview.url, `${preview.origin}/`)
      const previewPort = Number(previewUrl.port)
      assert.ok(previewPort > 0)

      const previewRoot = await previewRequest(previewPort, previewUrl.host, '/')
      assert.equal(previewRoot.status, 200)
      assert.match(previewRoot.body, /Kentaur fixture/)
      assert.match(previewRoot.body, /literal \/kentaur-ai-studio\/preview\/5173 text stays untouched/)
      assert.match(previewRoot.body, /<script src="\/__kentaur_ai_studio_bridge\.js" data-kentaur-ai-studio-ui="1"><\/script>/)
      assert.doesNotMatch(previewRoot.body, new RegExp(`${LOCAL_STUDIO_PREFIX}/workspace`))
      assert.equal(previewRoot.headers['referrer-policy'], 'no-referrer')
      assert.equal(previewRoot.headers['x-content-type-options'], 'nosniff')

      const previewJs = await previewRequest(previewPort, previewUrl.host, '/app.js')
      assert.equal(previewJs.status, 200)
      assert.equal(previewJs.body, APP_JS)
      const previewCss = await previewRequest(previewPort, previewUrl.host, '/style.css')
      assert.equal(previewCss.status, 200)
      assert.equal(previewCss.body, STYLE_CSS)

      const previewBridge = await previewRequest(previewPort, previewUrl.host, '/__kentaur_ai_studio_bridge.js')
      assert.equal(previewBridge.status, 200)
      assert.ok(previewBridge.body.includes(`var PARENT_ORIGIN = ${JSON.stringify(base)};`))
      assert.match(previewBridge.body, /event\.origin !== PARENT_ORIGIN/)
      assert.match(previewBridge.body, /event\.source !== window\.parent/)
      assert.match(previewBridge.body, /window\.parent\.postMessage\(\{ protocol: PROTO, type: type, payload: payload \}, PARENT_ORIGIN\)/)

      // Only registered preview hostnames are served by the preview listener.
      const unknownHost = await previewRequest(previewPort, `unknown.localhost:${previewPort}`, '/')
      assert.equal(unknownHost.status, 403)
      const wrongHost = await previewRequest(previewPort, `127.0.0.1:${previewPort}`, '/')
      assert.equal(wrongHost.status, 403)
      const blockedSecret = await previewRequest(previewPort, previewUrl.host, '/.env')
      assert.equal(blockedSecret.status, 403)
      const missingFile = await previewRequest(previewPort, previewUrl.host, '/missing.txt')
      assert.equal(missingFile.status, 404)

      const denied = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/api/screenshot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetId: workspaceTarget.id }),
      })
      assert.equal(denied.status, 403)

      const missing = await fetch(`${base}/not-a-route`)
      assert.equal(missing.status, 404)

      const chromium = await findChromiumBinary('')
      if (chromium) {
        const allowed = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/api/screenshot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-kentaur-ai-studio': '1', Origin: base },
          body: JSON.stringify({ targetId: workspaceTarget.id, width: 480, height: 320 }),
        })
        assert.equal(allowed.status, 200)
        const shot = await allowed.json()
        assert.equal(shot.ok, true)
        assert.match(shot.dataUrl, /^data:image\/png;base64,/)
        assert.equal((await fs.stat(shot.path)).isFile(), true)
      }
    } finally {
      await ui.close()
    }
  })

  it('serves workspace-scoped targets and screenshots over MCP stdio', async () => {
    const workspace = await makeWorkspace()
    const mcp = spawnMcp(['--workspace', workspace, '--ui', '--config', JSON.stringify({ screenshot: { allowNoSandbox: true } })])
    try {
      const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } })
      assert.equal(init.result.serverInfo.name, 'kentaur-ai-studio')
      assert.equal(init.result.serverInfo.version, KENTAUR_AI_STUDIO_VERSION)
      assert.deepEqual(init.result.capabilities.tools, { listChanged: false })
      mcp.notify('notifications/initialized')

      const list = await mcp.request('tools/list')
      assert.deepEqual(list.result.tools.map((tool) => tool.name), ['kentaur_ai_studio_targets', 'kentaur_ai_studio_screenshot'])

      const targetsCall = await mcp.request('tools/call', { name: 'kentaur_ai_studio_targets', arguments: {} })
      const targets = JSON.parse(targetsCall.result.content[0].text)
      assert.equal(targets.ok, true)
      assert.equal(targets.workspace, await fs.realpath(workspace))
      assert.match(targets.uiUrl, /^http:\/\/127\.0\.0\.1:\d+\/$/)
      const workspaceTarget = targets.targets.find((target) => target.kind === 'workspace')
      assert.ok(workspaceTarget)

      const unknown = await mcp.request('tools/call', { name: 'not_a_tool', arguments: {} })
      assert.equal(unknown.error.code, -32602)
      const badMethod = await mcp.request('resources/unknown')
      assert.equal(badMethod.error.code, -32601)

      const chromium = await findChromiumBinary('')
      if (chromium) {
        const shotCall = await mcp.request('tools/call', {
          name: 'kentaur_ai_studio_screenshot',
          arguments: { targetId: workspaceTarget.id, width: 480, height: 320, colorScheme: 'light' },
        })
        assert.equal(shotCall.result.isError, undefined)
        const meta = JSON.parse(shotCall.result.content[0].text)
        assert.equal(meta.ok, true)
        assert.equal(meta.colorScheme, 'light')
        assert.equal(shotCall.result.content[1].type, 'image')
        assert.equal(shotCall.result.content[1].mimeType, 'image/png')
        assert.ok(shotCall.result.content[1].data.length > 100)
      }
    } finally {
      await mcp.close()
    }
  })
})
