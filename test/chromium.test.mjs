import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, it } from 'node:test'

import { normalizeConfig } from '../host/config.js'
import {
  CHROMIUM_CACHE_ENV,
  CHROMIUM_PATH_ENV,
  chromiumCacheRoot,
  findCachedChromium,
  findChromiumBinary,
  resetChromiumCacheForTests,
  resolveChromiumBinary,
} from '../host/chromium.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = path.join(ROOT, 'scripts', 'install-chromium.mjs')
const tempDirs = []
const servers = []
const pythonAvailable = spawnSync('python3', ['--version'], { stdio: 'ignore' }).status === 0

afterEach(async () => {
  resetChromiumCacheForTests()
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => {
    try { server.close(() => resolve()) } catch { resolve() }
    try { server.closeAllConnections?.() } catch { /* ignore */ }
  })))
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })))
})

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

async function makeFixturePackage() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kas-chromium-fixture-'))
  tempDirs.push(dir)
  const binary = path.join(dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell')
  await fs.mkdir(path.dirname(binary), { recursive: true })
  await fs.writeFile(binary, '#!/bin/sh\necho fake-chromium\n', { mode: 0o755 })
  const zipPath = path.join(dir, 'bundle.zip')
  const zipResult = spawnSync('python3', ['-c', [
    'import shutil,sys,zipfile',
    'shutil.make_archive(sys.argv[2], "zip", root_dir=sys.argv[1])',
  ].join('\n'), dir, path.join(dir, 'bundle')], { encoding: 'utf8' })
  assert.equal(zipResult.status, 0, zipResult.stderr)
  await fs.rename(path.join(dir, 'bundle.zip'), zipPath)
  const bytes = await fs.readFile(zipPath)
  return { bytes, sha256: sha256(bytes), binaryRelPath: 'chrome-headless-shell-linux64/chrome-headless-shell' }
}

async function startServer(routes) {
  const server = http.createServer((req, res) => {
    const handler = routes[req.url]
    if (!handler) {
      res.writeHead(404)
      res.end('not found')
      return
    }
    const { status = 200, body, type = 'application/octet-stream' } = handler
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body) })
    res.end(body)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  servers.push(server)
  return `http://127.0.0.1:${server.address().port}`
}

function runInstaller(args, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    child.once('error', reject)
    child.once('close', (status) => resolve({ status, stdout, stderr }))
  })
}

describe('Chromium provisioning and resolution', () => {
  it('normalizes cache directory config and resolves cache root/env override', () => {
    const config = normalizeConfig({ screenshot: { chromePath: '/opt/chrome', chromiumCacheDir: '/var/cache/kas-chromium' } })
    assert.equal(config.screenshot.chromePath, '/opt/chrome')
    assert.equal(config.screenshot.chromiumCacheDir, '/var/cache/kas-chromium')
    assert.equal(chromiumCacheRoot({ [CHROMIUM_CACHE_ENV]: '/tmp/custom-chromium-cache' }), path.resolve('/tmp/custom-chromium-cache'))
    assert.equal(chromiumCacheRoot({ XDG_CACHE_HOME: '/tmp/xdg-cache' }), path.join(path.resolve('/tmp/xdg-cache'), 'kentaur-ai-studio', 'chromium'))
  })

  it('resolves path override first and fails closed on an invalid explicit override', async () => {
    const cache = await fs.mkdtemp(path.join(os.tmpdir(), 'kas-chromium-cache-'))
    tempDirs.push(cache)
    const viaEnv = await resolveChromiumBinary('', {
      env: { [CHROMIUM_PATH_ENV]: process.execPath },
      cacheRoot: cache,
      platform: 'plan9',
      skipLegacyPlaywright: true,
    })
    assert.equal(viaEnv.source, 'path-override')
    assert.equal(viaEnv.path, process.execPath)
    assert.equal(await findChromiumBinary('/definitely/not/chromium', { cacheRoot: cache, env: {}, platform: 'plan9', skipLegacyPlaywright: true }), null)
    const invalidEnv = await resolveChromiumBinary('', {
      env: { [CHROMIUM_PATH_ENV]: '/definitely/not/chromium' },
      cacheRoot: cache,
      platform: 'plan9',
      skipLegacyPlaywright: true,
    })
    assert.equal(invalidEnv.path, null)
    assert.equal(invalidEnv.source, 'path-override-invalid')
  })

  it('installs a checksum-verified Chromium archive into cache and resolves it until tampered', { skip: pythonAvailable ? false : 'python3 not available to build zip fixture' }, async () => {
    const fixture = await makeFixturePackage()
    const baseUrl = await startServer({
      '/1.2.3/linux64/chrome-headless-shell-linux64.zip': { body: fixture.bytes, type: 'application/zip' },
      '/1.2.3/SHA256SUMS': { body: `${fixture.sha256}  linux64/chrome-headless-shell-linux64.zip\n`, type: 'text/plain' },
    })
    const cache = await fs.mkdtemp(path.join(os.tmpdir(), 'kas-chromium-install-'))
    tempDirs.push(cache)
    const downloadUrl = `${baseUrl}/1.2.3/linux64/chrome-headless-shell-linux64.zip`

    const dry = await runInstaller(['--url', downloadUrl, '--version', '1.2.3', '--platform', 'linux64', '--cache-dir', cache, '--dry-run'])
    assert.equal(dry.status, 0, dry.stderr || dry.stdout)
    const dryResult = JSON.parse(dry.stdout)
    assert.equal(dryResult.dryRun, true)
    assert.equal(dryResult.verified, false)
    assert.equal(dryResult.sha256, fixture.sha256)
    assert.deepEqual((await fs.readdir(cache)).filter((name) => !name.startsWith('.')), [])

    const installedRun = await runInstaller(['--url', downloadUrl, '--version', '1.2.3', '--platform', 'linux64', '--cache-dir', cache])
    assert.equal(installedRun.status, 0, installedRun.stderr || installedRun.stdout)
    const installed = JSON.parse(installedRun.stdout)
    assert.equal(installed.ok, true)
    assert.equal(installed.installed, true)
    assert.equal(installed.verified, true)
    assert.equal(installed.archiveSha256, fixture.sha256)
    assert.equal(installed.cacheDir, path.join(cache, 'chrome-headless-shell-1.2.3-linux64'))
    assert.equal(installed.binaryPath, path.join(installed.cacheDir, ...fixture.binaryRelPath.split('/')))
    const stat = await fs.stat(installed.binaryPath)
    assert.equal(stat.mode & 0o111, 0o111)
    const manifest = JSON.parse(await fs.readFile(path.join(installed.cacheDir, 'install.json'), 'utf8'))
    assert.equal(manifest.verified, true)
    assert.equal(manifest.archiveSha256, fixture.sha256)
    assert.equal(manifest.binarySha256, sha256(await fs.readFile(installed.binaryPath)))
    assert.equal(path.isAbsolute(manifest.binaryRelPath), false)
    assert.equal((await fs.readdir(cache)).some((name) => name.endsWith('.zip')), false)

    const cached = await findCachedChromium({ cacheRoot: cache, env: {}, verifyHash: true })
    assert.equal(cached.path, installed.binaryPath)
    const resolved = await resolveChromiumBinary('', {
      cacheRoot: cache,
      env: {},
      platform: 'plan9',
      skipLegacyPlaywright: true,
    })
    assert.equal(resolved.source, 'verified-cache')
    assert.equal(resolved.path, installed.binaryPath)

    const printPath = await runInstaller(['--cache-dir', cache, '--print-path'], { [CHROMIUM_PATH_ENV]: '' })
    assert.equal(printPath.status, 0, printPath.stderr || printPath.stdout)
    assert.equal(JSON.parse(printPath.stdout).path, installed.binaryPath)

    // Re-running is idempotent and skips download/disassembly.
    const again = await runInstaller(['--url', downloadUrl, '--version', '1.2.3', '--platform', 'linux64', '--cache-dir', cache])
    assert.equal(again.status, 0, again.stderr || again.stdout)
    const againResult = JSON.parse(again.stdout)
    assert.equal(againResult.skipped, true)
    assert.equal(againResult.binaryPath, installed.binaryPath)

    // Tampering the cached binary invalidates the verified entry.
    await fs.writeFile(installed.binaryPath, 'tampered')
    resetChromiumCacheForTests()
    assert.equal(await findCachedChromium({ cacheRoot: cache, env: {}, verifyHash: true }), null)
    const tampered = await resolveChromiumBinary('', {
      cacheRoot: cache,
      env: {},
      platform: 'plan9',
      skipLegacyPlaywright: true,
    })
    assert.equal(tampered.source, 'missing')
  })

  it('rejects checksum mismatches, weak URLs and unsafe archive paths without caching', { skip: pythonAvailable ? false : 'python3 not available to build zip fixture' }, async () => {
    const fixture = await makeFixturePackage()
    const baseUrl = await startServer({
      '/bundle.zip': { body: fixture.bytes, type: 'application/zip' },
    })
    const cache = await fs.mkdtemp(path.join(os.tmpdir(), 'kas-chromium-bad-'))
    tempDirs.push(cache)
    const mismatch = await runInstaller(['--url', `${baseUrl}/bundle.zip`, '--sha256', '0'.repeat(64), '--version', 'bad', '--platform', 'linux64', '--cache-dir', cache])
    assert.notEqual(mismatch.status, 0)
    assert.match(mismatch.stderr + mismatch.stdout, /SHA-256 mismatch/)
    assert.deepEqual((await fs.readdir(cache)).filter((name) => !name.startsWith('.')), [])

    const insecure = await runInstaller(['--url', 'http://example.com/chromium.zip', '--sha256', 'a'.repeat(64), '--version', 'bad', '--platform', 'linux64', '--cache-dir', cache])
    assert.notEqual(insecure.status, 0)
    assert.match(insecure.stderr + insecure.stdout, /must use https/)
    const badDigest = await runInstaller(['--url', `${baseUrl}/bundle.zip`, '--sha256', 'not-a-sha', '--version', 'bad', '--platform', 'linux64', '--cache-dir', cache])
    assert.notEqual(badDigest.status, 0)
    assert.match(badDigest.stderr + badDigest.stdout, /64-character hex SHA-256/)
  })
})
