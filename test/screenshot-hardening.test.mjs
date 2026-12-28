import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, it } from 'node:test'

import { normalizeConfig } from '../host/config.js'
import {
  buildChromiumLaunchArgs,
  captureLoopbackScreenshot,
  createCaptureLimiter,
  isAllowedCaptureUrl,
  startEphemeralWorkspaceServer,
} from '../host/screenshot.js'
import {
  DEFAULT_CAPTURE_DIR,
  pruneCaptureDir,
  writeCapturePng,
} from '../host/capture-store.js'

const tempDirs = []
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

describe('screenshot launch hardening', () => {
  it('only enables --no-sandbox through explicit opt-in config', () => {
    const safeArgs = buildChromiumLaunchArgs({ width: 800, height: 600, profileDir: '/tmp/profile' })
    assert.equal(safeArgs.includes('--no-sandbox'), false)
    assert.ok(safeArgs.includes('--headless=new'))
    assert.ok(safeArgs.includes('--user-data-dir=/tmp/profile'))
    assert.ok(safeArgs.includes('--window-size=800,600'))
    assert.ok(safeArgs.includes('--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'))

    const optInArgs = buildChromiumLaunchArgs({ width: 800, height: 600, profileDir: '/tmp/profile', allowNoSandbox: true })
    assert.equal(optInArgs.filter((arg) => arg === '--no-sandbox').length, 1)

    const darkArgs = buildChromiumLaunchArgs({ width: 800, height: 600, profileDir: '/tmp/profile', colorScheme: 'dark' })
    assert.ok(darkArgs.includes('--force-dark-mode'))
    assert.equal(buildChromiumLaunchArgs({}).includes('--no-sandbox'), false)

    assert.equal(normalizeConfig({}).screenshot.allowNoSandbox, false)
    assert.equal(normalizeConfig({ screenshot: { allowNoSandbox: true } }).screenshot.allowNoSandbox, true)
    assert.equal(normalizeConfig({ screenshot: { allowNoSandbox: 'yes' } }).screenshot.allowNoSandbox, false)
    assert.equal(normalizeConfig({ screenshot: { retentionMaxFiles: 10, retentionMaxAgeMs: 60000 } }).screenshot.retentionMaxFiles, 10)
    assert.equal(normalizeConfig({ screenshot: { retentionMaxFiles: 0 } }).screenshot.retentionMaxFiles, 50)
    assert.equal(normalizeConfig({ screenshot: { retentionMaxAgeMs: 10 } }).screenshot.retentionMaxAgeMs, 86400000)
  })

  it('confines Chromium requests to the validated loopback target origin', () => {
    const allowed = 'http://127.0.0.1:5173'
    assert.equal(isAllowedCaptureUrl('http://127.0.0.1:5173/', allowed), true)
    assert.equal(isAllowedCaptureUrl('http://127.0.0.1:5173/app.js?x=1', allowed), true)
    assert.equal(isAllowedCaptureUrl('data:image/png;base64,AA==', allowed), true)
    assert.equal(isAllowedCaptureUrl('blob:http://127.0.0.1:5173/abc', allowed), true)
    assert.equal(isAllowedCaptureUrl('http://127.0.0.1:6000/', allowed), false)
    assert.equal(isAllowedCaptureUrl('http://localhost:5173/', allowed), false)
    assert.equal(isAllowedCaptureUrl('https://127.0.0.1:5173/', allowed), false)
    assert.equal(isAllowedCaptureUrl('http://169.254.169.254/latest/meta-data', allowed), false)
    assert.equal(isAllowedCaptureUrl('file:///etc/passwd', allowed), false)
    assert.equal(isAllowedCaptureUrl('javascript:alert(1)', allowed), false)
    assert.equal(isAllowedCaptureUrl('not a url', allowed), false)
  })

  it('fails closed when screenshot capture is disabled or Chromium is unavailable', async () => {
    const disabled = await captureLoopbackScreenshot({
      port: 5173,
      targetPath: '/',
      config: normalizeConfig({ screenshot: { enabled: false } }).screenshot,
    })
    assert.equal(disabled.ok, false)
    assert.equal(disabled.status, 503)

    const enabledCfg = normalizeConfig({ screenshot: { chromePath: '/definitely/not/chromium' } }).screenshot
    const missing = await captureLoopbackScreenshot({ port: 5173, targetPath: '/', config: enabledCfg })
    assert.equal(missing.ok, false)
    assert.equal(missing.status, 503)
    assert.match(missing.reason, /no Chromium binary/)
  })

  it('serializes capture slots and clears queued waiters', async () => {
    const limiter = createCaptureLimiter({ maxConcurrent: 1, maxPending: 1, waitTimeoutMs: 50 })
    const release = await limiter.acquire()
    assert.equal(limiter.active, 1)
    const queued = limiter.acquire()
    assert.equal(limiter.pending, 1)
    await assert.rejects(() => limiter.acquire(), (error) => error.code === 'QUEUE_FULL')
    const timer = setTimeout(() => release(), 10)
    const secondRelease = await queued
    clearTimeout(timer)
    assert.equal(limiter.active, 1)
    secondRelease()
    assert.equal(limiter.active, 0)

    const release2 = await limiter.acquire()
    const waiting = limiter.acquire()
    limiter.clear()
    await assert.rejects(() => waiting, (error) => error.code === 'QUEUE_CLEARED')
    release2()
  })

  it('serves an ephemeral workspace only with the per-capture token', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-ephemeral-'))
    tempDirs.push(dir)
    await fs.writeFile(path.join(dir, 'index.html'), '<h1>ephemeral</h1>')
    await fs.writeFile(path.join(dir, '.env'), 'SECRET=1')
    const server = await startEphemeralWorkspaceServer(dir)
    try {
      const denied = await fetch(`http://127.0.0.1:${server.port}/index.html`)
      assert.equal(denied.status, 403)
      const ok = await fetch(`http://127.0.0.1:${server.port}/index.html`, {
        headers: { 'x-kentaur-capture-token': server.token },
      })
      assert.equal(ok.status, 200)
      assert.equal(await ok.text(), '<h1>ephemeral</h1>')
      const secret = await fetch(`http://127.0.0.1:${server.port}/.env`, {
        headers: { 'x-kentaur-capture-token': server.token },
      })
      assert.equal(secret.status, 403)
    } finally {
      await server.close()
    }
  })
})

describe('capture retention store', () => {
  it('writes private PNGs and prunes by count and age', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kentaur-captures-'))
    tempDirs.push(dir)
    assert.equal(DEFAULT_CAPTURE_DIR, path.join(os.tmpdir(), 'kentaur-ai-studio-captures'))
    await fs.mkdir(path.join(dir, 'captures'))
    const captureDir = path.join(dir, 'captures')
    await fs.writeFile(path.join(captureDir, 'notes.txt'), 'ignored')

    const a = await writeCapturePng(captureDir, '../a.png', Buffer.from('a'), { maxFiles: 2, maxAgeMs: 60000 })
    const b = await writeCapturePng(captureDir, 'b.png', Buffer.from('b'), { maxFiles: 2, maxAgeMs: 60000 })
    const c = await writeCapturePng(captureDir, 'c.png', Buffer.from('c'), { maxFiles: 2, maxAgeMs: 60000 })
    assert.equal(path.dirname(b), captureDir)
    assert.equal(path.dirname(c), captureDir)
    assert.equal(path.basename(a).includes('..'), false)
    const old = new Date(1000)
    await fs.utimes(b, old, old)
    await fs.utimes(c, old, old)
    const pruned = await pruneCaptureDir(captureDir, { maxFiles: 1, maxAgeMs: 60000, now: 2000 })
    assert.equal(pruned.removed, 1)
    const remaining = (await fs.readdir(captureDir)).filter((name) => name.endsWith('.png'))
    assert.equal(remaining.length, 1)
    const stat = await fs.stat(path.join(captureDir, remaining[0]))
    assert.equal(stat.mode & 0o777, 0o600)
    const expired = await pruneCaptureDir(captureDir, { maxFiles: 10, maxAgeMs: 60000, now: 1000000 })
    assert.equal(expired.kept, 0)
    assert.deepEqual((await fs.readdir(captureDir)).filter((name) => name.endsWith('.png')), [])
    assert.equal((await pruneCaptureDir(path.join(dir, 'missing'))).removed, 0)
  })
})
