import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'

import { normalizeConfig } from '../host/config.js'
import { createLocalStudio } from '../core/local-studio.mjs'
import { captureLoopbackScreenshot, findChromiumBinary } from '../host/screenshot.js'

const chromium = await findChromiumBinary('')
const tempDirs = []
const closers = []

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) {
    try { await close() } catch { /* ignore */ }
  }
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}

function runChromium(binary, url, profileDir) {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new',
      // Explicit test-only sandbox opt-in so CI containers and root hosts can launch the probe.
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${profileDir}`,
      '--host-resolver-rules=MAP *.localhost 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--virtual-time-budget=5000',
      '--dump-dom',
      url,
    ]
    const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* ignore */ }
      reject(new Error(`Chromium isolation probe timed out: ${stderr.slice(-2000)}`))
    }, 20000)
    child.once('error', (error) => { clearTimeout(timer); reject(error) })
    child.once('exit', (code) => {
      clearTimeout(timer)
      if (code !== 0) reject(new Error(`Chromium exited ${code}: ${stderr.slice(-2000)}`))
      else resolve(stdout)
    })
  })
}

function parentHtml(previewOrigin) {
  return `<!doctype html><html><head><title>Studio Parent</title></head><body>
<iframe id="preview-frame" src="${previewOrigin}/" sandbox="allow-scripts allow-forms allow-same-origin allow-downloads allow-modals"></iframe>
<pre id="result">pending</pre>
<script>
window.__PARENT_SECRET__ = 'studio-secret';
localStorage.setItem('studio_token', 'ls-secret');
document.cookie = 'parent_session=secret; Path=/; SameSite=Lax';
var PREVIEW_ORIGIN = ${JSON.stringify(previewOrigin)};
var state = { bridgeReady: false, picked: false, pickedSelector: '', isolation: null, frameDoc: null, directAccess: null };
var frame = document.getElementById('preview-frame');
function probeParentAccess() {
  try { state.frameDoc = frame.contentDocument === null ? 'null' : 'non-null'; } catch (error) { state.frameDoc = 'blocked:' + error.name; }
  try { void frame.contentWindow.document; state.directAccess = 'accessible'; } catch (error) { state.directAccess = 'blocked:' + error.name; }
}
frame.addEventListener('load', probeParentAccess);
window.addEventListener('message', function (event) {
  if (event.origin !== PREVIEW_ORIGIN || event.source !== frame.contentWindow) return;
  var data = event.data;
  if (data && data.protocol === 'kentaur-ai-studio/v1' && data.type === 'ready') {
    state.bridgeReady = true;
    probeParentAccess();
    frame.contentWindow.postMessage({ protocol: 'kentaur-ai-studio/v1', type: 'set-picker', active: true }, PREVIEW_ORIGIN);
    frame.contentWindow.postMessage({ type: 'kas-test-click' }, PREVIEW_ORIGIN);
  } else if (data && data.protocol === 'kentaur-ai-studio/v1' && data.type === 'element-picked') {
    state.picked = true;
    state.pickedSelector = data.payload && data.payload.selector;
  } else if (data && data.type === 'isolation-report') {
    state.isolation = data.report;
  }
});
setTimeout(function () {
  document.getElementById('result').textContent = 'RESULT64:' + btoa(unescape(encodeURIComponent(JSON.stringify(state))));
}, 1500);
</script></body></html>`
}

function previewHtml() {
  return `<!doctype html>
<html><head><title>Isolated Preview</title><link rel="stylesheet" href="/style.css"></head>
<body style="margin:0">
<button id="target-btn" style="position:fixed;left:0;top:0;width:220px;height:60px;margin:0">Target</button>
<p>literal /kentaur-ai-studio/preview/5173</p>
<script>
var PARENT = "__PARENT_ORIGIN__";
window.addEventListener('message', function (event) {
  if (event.origin !== PARENT) return;
  if (event.data && event.data.type === 'kas-test-click') {
    var btn = document.getElementById('target-btn');
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
  }
});
(async function () {
  var report = { cookie: document.cookie };
  try { report.parentSecret = String(window.parent.__PARENT_SECRET__); } catch (error) { report.parentSecret = 'blocked:' + error.name; }
  try { report.parentDoc = window.parent.document ? 'accessible' : 'null'; } catch (error) { report.parentDoc = 'blocked:' + error.name; }
  try { report.parentStorage = window.parent.localStorage ? 'accessible' : 'null'; } catch (error) { report.parentStorage = 'blocked:' + error.name; }
  try {
    var response = await fetch(PARENT + '/api/secret', { credentials: 'include' });
    report.parentFetch = 'status:' + response.status;
  } catch (error) {
    report.parentFetch = 'blocked:' + error.name;
  }
  window.parent.postMessage({ type: 'isolation-report', report: report }, '*');
})();
</script>
<script src="/app.js"></script>
</body></html>`
}

describe('browser preview isolation', () => {
  it('prevents preview scripts from touching parent/studio state while bridge inspect and screenshots work', { skip: chromium ? false : 'no Chromium binary available' }, async () => {
    const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-browser-isolation-'))
    tempDirs.push(workspace)
    await fs.writeFile(path.join(workspace, 'app.js'), 'window.__PREVIEW_APP__ = true;\n')
    await fs.writeFile(path.join(workspace, 'style.css'), 'body{margin:0;font-family:sans-serif}\n')
    await fs.writeFile(path.join(workspace, 'index.html'), previewHtml())

    const studio = createLocalStudio({ workspace })
    closers.push(() => studio.dispose())

    let previewOrigin = ''
    const parentServer = http.createServer((req, res) => {
      if (req.url === '/api/secret') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ secret: 'parent-api' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'parent_session=secret; Path=/; SameSite=Lax' })
      res.end(parentHtml(previewOrigin))
    })
    const parentPort = await listen(parentServer)
    const parentOrigin = `http://127.0.0.1:${parentPort}`
    closers.push(() => new Promise((resolve) => {
      try { parentServer.close(() => resolve()) } catch { resolve() }
      try { parentServer.closeAllConnections?.() } catch { /* ignore */ }
    }))

    const preview = await studio.createPreview({ kind: 'workspace', workspaceRootDir: workspace, sessionId: 'local' }, parentOrigin)
    previewOrigin = preview.origin
    // The fixture is read from disk on each preview request; substitute the dynamic parent origin now.
    const onDisk = await fs.readFile(path.join(workspace, 'index.html'), 'utf8')
    await fs.writeFile(path.join(workspace, 'index.html'), onDisk.replaceAll('__PARENT_ORIGIN__', parentOrigin))

    const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-browser-profile-'))
    tempDirs.push(profileDir)
    const dom = await runChromium(chromium, `${parentOrigin}/`, profileDir)
    const match = dom.match(/RESULT64:([A-Za-z0-9+/=]+)/)
    assert.ok(match, `isolation probe did not produce a result: ${dom.slice(0, 400)}`)
    const state = JSON.parse(Buffer.from(match[1], 'base64').toString('utf8'))
    assert.equal(state.frameDoc, 'null')
    assert.match(state.directAccess, /^blocked:/)
    assert.equal(state.bridgeReady, true)
    assert.equal(state.picked, true)
    assert.equal(state.pickedSelector, '#target-btn')
    assert.ok(state.isolation, 'preview did not report isolation results')
    assert.match(state.isolation.parentSecret, /^blocked:/)
    assert.match(state.isolation.parentDoc, /^blocked:/)
    assert.match(state.isolation.parentStorage, /^blocked:/)
    assert.match(state.isolation.parentFetch, /^blocked:/)
    assert.equal(state.isolation.cookie, '')

    const shotCfg = normalizeConfig({
      screenshot: { allowNoSandbox: true, chromePath: chromium, timeoutMs: 20000 },
    }).screenshot
    const shot = await captureLoopbackScreenshot({
      workspaceRootDir: workspace,
      targetPath: '/',
      width: 480,
      height: 320,
      colorScheme: 'light',
      config: shotCfg,
    })
    assert.equal(shot.ok, true)
    assert.match(shot.dataUrl, /^data:image\/png;base64,/)
    assert.ok(shot.bytes > 100)
  })
})
