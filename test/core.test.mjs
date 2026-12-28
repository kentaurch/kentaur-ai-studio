import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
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

async function makeWorkspace() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-ai-studio-core-'))
  tempDirs.push(dir)
  await fs.writeFile(path.join(dir, 'index.html'), '<!doctype html><html><head><title>Fixture</title></head><body><h1>Kentaur fixture</h1></body></html>\n')
  await fs.writeFile(path.join(dir, 'app.js'), 'console.log("fixture")\n')
  return dir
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
    const studio = createLocalStudio({ workspace })
    const targets = await studio.resolveTargets(false)
    assert.equal(targets.ok, true)
    assert.equal(targets.hasWorkspace, true)
    assert.equal(targets.capabilities.localCore, true)
    const workspaceTarget = targets.targets.find((target) => target.kind === 'workspace')
    assert.ok(workspaceTarget, 'static workspace target missing')
    assert.equal(workspaceTarget.previewPath, `${LOCAL_STUDIO_PREFIX}/workspace/local/index.html`)
    assert.equal(targets.defaultTargetId, workspaceTarget.id)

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

      const preview = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/workspace/local/index.html`)
      assert.equal(preview.status, 200)
      const previewHtml = await preview.text()
      assert.match(previewHtml, /Kentaur fixture/)
      assert.match(previewHtml, new RegExp(`${LOCAL_STUDIO_PREFIX}/bridge.js`))

      const bridge = await fetch(`${base}${LOCAL_STUDIO_PREFIX}/bridge.js`).then((response) => response.text())
      assert.match(bridge, /KENTAUR_AI_STUDIO/)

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
    const mcp = spawnMcp(['--workspace', workspace, '--ui'])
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
