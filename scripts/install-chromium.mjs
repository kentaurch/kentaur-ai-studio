#!/usr/bin/env node
/**
 * Checksum-verified Chromium provisioning for Kentaur AI Studio.
 *
 * Downloads Chrome for Testing (`chrome-headless-shell` by default, or `chrome`)
 * into a user cache directory outside the repository, verifies the archive
 * SHA-256 against the official version `SHA256SUMS` (or an explicit/manifest
 * checksum), verifies the extracted binary hash, writes a verified install
 * manifest, and prints the cached binary path. No binary is vendored in git.
 *
 * Examples:
 *   node scripts/install-chromium.mjs --dry-run
 *   node scripts/install-chromium.mjs
 *   node scripts/install-chromium.mjs --browser chrome --version 143.0.7499.169
 *   node scripts/install-chromium.mjs --url file:///mirror/chromium.zip --sha256 <64-hex> --version local-1
 *   node scripts/install-chromium.mjs --manifest ./chromium.lock.json
 *   node scripts/install-chromium.mjs --print-path
 */

import { spawnSync } from 'node:child_process'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createWriteStream, promises as fs, createReadStream } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { CHROMIUM_CACHE_ENV, chromiumCacheRoot, findCachedChromium, resolveChromiumBinary } from '../host/chromium.js'

const LAST_KNOWN_URL = 'https://googlechromelabs.github.io/chrome-for-testing/last-known-good-versions-with-downloads.json'
const KNOWN_GOOD_URL = 'https://googlechromelabs.github.io/chrome-for-testing/known-good-versions-with-downloads.json'
const PLATFORM_KEYS = new Set(['linux64', 'linux-arm64', 'mac-x64', 'mac-arm64', 'win64', 'win32'])
const BROWSERS = new Map([
  ['chrome-headless-shell', 'chrome-headless-shell'],
  ['chrome', 'chrome'],
])

export function platformKeyFor(platform = process.platform, arch = process.arch) {
  const key = `${platform}-${arch}`
  if (key === 'linux-x64') return 'linux64'
  if (key === 'linux-arm64') return 'linux-arm64'
  if (key === 'darwin-x64') return 'mac-x64'
  if (key === 'darwin-arm64') return 'mac-arm64'
  if (key === 'win32-x64') return 'win64'
  if (key === 'win32-ia32') return 'win32'
  throw new Error(`unsupported platform for Chrome for Testing: ${key}`)
}

function parseArgs(argv) {
  const out = {
    browser: 'chrome-headless-shell', version: '', platform: '', arch: '',
    cacheDir: '', url: '', sha256: '', checksumsUrl: '', manifest: '', force: false,
    dryRun: false, printPath: false, json: true, help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--browser' && argv[i + 1]) { out.browser = argv[++i]; continue }
    if (arg === '--version' && argv[i + 1]) { out.version = argv[++i]; continue }
    if (arg === '--platform' && argv[i + 1]) { out.platform = argv[++i]; continue }
    if (arg === '--arch' && argv[i + 1]) { out.arch = argv[++i]; continue }
    if (arg === '--cache-dir' && argv[i + 1]) { out.cacheDir = argv[++i]; continue }
    if (arg === '--url' && argv[i + 1]) { out.url = argv[++i]; continue }
    if (arg === '--sha256' && argv[i + 1]) { out.sha256 = argv[++i]; continue }
    if (arg === '--checksums-url' && argv[i + 1]) { out.checksumsUrl = argv[++i]; continue }
    if (arg === '--manifest' && argv[i + 1]) { out.manifest = argv[++i]; continue }
    if (arg === '--force') { out.force = true; continue }
    if (arg === '--dry-run') { out.dryRun = true; continue }
    if (arg === '--print-path') { out.printPath = true; continue }
    if (arg === '--help' || arg === '-h') { out.help = true; continue }
    throw new Error(`unknown argument: ${arg}`)
  }
  return out
}

function validSha256(value, label = 'sha256') {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (!/^[a-f0-9]{64}$/u.test(text)) throw new Error(`${label} must be a 64-character hex SHA-256 digest`)
  return text
}

function assertAllowedUrl(raw, label = 'url') {
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`${label} is not a valid URL`)
  }
  const loopback = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(url.hostname)
  if (url.protocol === 'https:') return url.toString()
  if (url.protocol === 'file:') return url.toString()
  if (url.protocol === 'http:' && loopback) return url.toString()
  throw new Error(`${label} must use https:// (or file:// for an offline mirror; http:// only for loopback tests)`)
}

async function fetchText(url, signal) {
  if (url.startsWith('file://')) return fs.readFile(fileURLToPath(url), 'utf8')
  const res = await fetch(url, { signal, redirect: 'follow' })
  if (!res.ok) throw new Error(`GET ${url} failed: HTTP ${res.status}`)
  return res.text()
}

async function fetchJson(url, signal) {
  return JSON.parse(await fetchText(url, signal))
}

function pickDownload(downloads, browser, platformKey) {
  const entries = Array.isArray(downloads?.[browser]) ? downloads[browser] : []
  const found = entries.find((entry) => entry?.platform === platformKey && typeof entry.url === 'string')
  if (!found) throw new Error(`Chrome for Testing has no ${browser} download for ${platformKey}`)
  return found.url
}

async function checksumFromOfficialSums(downloadUrl, checksumUrl, signal) {
  const sumsUrl = checksumUrl || new URL('../SHA256SUMS', downloadUrl).toString()
  const text = await fetchText(sumsUrl, signal)
  const base = path.posix.basename(new URL(downloadUrl).pathname)
  for (const line of text.split(/\r?\n/u)) {
    const match = /^([a-f0-9]{64})\s+\*?(.+)$/iu.exec(line.trim())
    if (!match) continue
    const name = match[2].trim()
    if (name === base || name.endsWith(`/${base}`)) return match[1].toLowerCase()
  }
  throw new Error(`no SHA-256 entry for ${base} found in ${sumsUrl}`)
}

export async function resolveChromiumRelease(options = {}) {
  const browser = options.browser ?? 'chrome-headless-shell'
  if (!BROWSERS.has(browser)) throw new Error(`browser must be one of ${[...BROWSERS.keys()].join(', ')}`)
  const platformKey = PLATFORM_KEYS.has(options.platform)
    ? options.platform
    : platformKeyFor(options.platform || process.platform, options.arch || process.arch)
  const timeout = AbortSignal.timeout(30000)

  if (options.manifest) {
    const raw = await fs.readFile(path.resolve(options.manifest), 'utf8')
    const manifest = JSON.parse(raw)
    const entry = manifest?.platforms?.[platformKey] ?? manifest?.releases?.[browser]?.[platformKey] ?? manifest
    const url = assertAllowedUrl(entry?.url, 'manifest url')
    const sha256 = validSha256(entry?.sha256 ?? entry?.archiveSha256, 'manifest sha256')
    return {
      browser,
      platformKey,
      version: String(entry?.version ?? manifest?.version ?? options.version ?? 'manifest').trim() || 'manifest',
      url,
      sha256,
      checksumSource: 'manifest',
    }
  }
  if (options.url) {
    const url = assertAllowedUrl(options.url)
    if (options.sha256) {
      return { browser, platformKey, version: String(options.version || 'custom').trim() || 'custom', url, sha256: validSha256(options.sha256), checksumSource: 'explicit' }
    }
    const sha256 = await checksumFromOfficialSums(url, options.checksumsUrl ? assertAllowedUrl(options.checksumsUrl) : '', timeout)
    return { browser, platformKey, version: String(options.version || 'custom').trim() || 'custom', url, sha256, checksumSource: 'SHA256SUMS' }
  }

  let version = String(options.version || '').trim()
  let url = ''
  if (version) {
    const all = await fetchJson(KNOWN_GOOD_URL, timeout)
    const entry = Array.isArray(all.versions) ? all.versions.find((item) => item.version === version) : null
    if (!entry) throw new Error(`version ${version} was not found in Chrome for Testing known-good versions`)
    url = pickDownload(entry.downloads, browser, platformKey)
  } else {
    const latest = await fetchJson(LAST_KNOWN_URL, timeout)
    const stable = latest?.channels?.Stable
    if (!stable?.version) throw new Error('Chrome for Testing stable version metadata is missing')
    version = stable.version
    url = pickDownload(stable.downloads, browser, platformKey)
  }
  url = assertAllowedUrl(url)
  const sha256 = await checksumFromOfficialSums(url, options.checksumsUrl ? assertAllowedUrl(options.checksumsUrl) : '', timeout)
  return { browser, platformKey, version, url, sha256, checksumSource: 'SHA256SUMS' }
}

async function sha256File(file) {
  const hash = createHash('sha256')
  await new Promise((resolve, reject) => {
    const stream = createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', resolve)
  })
  return hash.digest('hex')
}

function hashesEqual(a, b) {
  const left = Buffer.from(String(a), 'utf8')
  const right = Buffer.from(String(b), 'utf8')
  return left.length === right.length && timingSafeEqual(left, right)
}

async function downloadVerified(url, destination, expectedSha256) {
  const hash = createHash('sha256')
  let bytes = 0
  if (url.startsWith('file://')) {
    await pipeline(
      createReadStream(fileURLToPath(url)),
      new Transform({
        transform(chunk, _encoding, callback) {
          hash.update(chunk)
          bytes += chunk.length
          callback(null, chunk)
        },
      }),
      createWriteStream(destination, { mode: 0o600 }),
    )
  } else {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(300000) })
    if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`)
    await pipeline(
      Readable.fromWeb(res.body),
      new Transform({
        transform(chunk, _encoding, callback) {
          hash.update(chunk)
          bytes += chunk.length
          callback(null, chunk)
        },
      }),
      createWriteStream(destination, { mode: 0o600 }),
    )
  }
  const actual = hash.digest('hex')
  if (!hashesEqual(actual, expectedSha256)) {
    await fs.rm(destination, { force: true })
    throw new Error(`SHA-256 mismatch for ${url}: expected ${expectedSha256}, got ${actual}`)
  }
  await fs.chmod(destination, 0o600).catch(() => {})
  return { sha256: actual, bytes }
}

function extractZip(archive, destination) {
  const unzipProbe = spawnSync('unzip', ['-v'], { stdio: 'ignore' })
  if (unzipProbe.status === 0) {
    const result = spawnSync('unzip', ['-q', '-o', archive, '-d', destination], { encoding: 'utf8' })
    if (result.status === 0) return
  }
  const script = 'import os,sys,zipfile\nroot=os.path.realpath(sys.argv[2])\nz=zipfile.ZipFile(sys.argv[1])\nfor n in z.namelist():\n    p=os.path.realpath(os.path.join(root,n))\n    if p!=root and not p.startswith(root+os.sep):\n        raise SystemExit("unsafe zip entry: "+n)\nz.extractall(sys.argv[2])\n'
  const python = spawnSync('python3', ['-c', script, archive, destination], { encoding: 'utf8' })
  if (python.status === 0) return
  throw new Error(`could not extract ${path.basename(archive)}: install unzip or python3 (${(python.stderr || '').trim()})`)
}

async function findExtractedBinary(rootDir, browser) {
  const wanted = new Set(browser === 'chrome-headless-shell'
    ? ['chrome-headless-shell', 'chrome-headless-shell.exe']
    : ['chrome', 'chrome.exe', 'Google Chrome for Testing', 'Google Chrome for Testing.exe'])
  const found = []
  const walk = async (dir) => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) await walk(full)
      else if (entry.isFile() && wanted.has(entry.name)) found.push(full)
    }
  }
  await walk(rootDir)
  if (found.length === 0) throw new Error(`no ${browser} binary found in downloaded archive`)
  found.sort((a, b) => a.length - b.length || a.localeCompare(b))
  return found[0]
}

function safeDirSegment(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/gu, '_').slice(0, 100) || 'unknown'
}

export async function installChromium(options = {}) {
  const cacheRoot = path.resolve(options.cacheDir || chromiumCacheRoot(process.env))
  if (options.printPath) {
    const resolved = await resolveChromiumBinary('', {
      cacheRoot,
      env: { ...process.env, [CHROMIUM_CACHE_ENV]: cacheRoot },
    })
    return { ok: Boolean(resolved.path), ...resolved, cacheRoot }
  }
  const release = await resolveChromiumRelease(options)
  const dirName = `${release.browser}-${safeDirSegment(release.version)}-${release.platformKey}`
  const finalDir = path.join(cacheRoot, dirName)
  if (options.dryRun) {
    return { ok: true, dryRun: true, verified: false, ...release, cacheDir: finalDir, binaryPath: path.join(finalDir, '<binary>') }
  }
  if (!options.force) {
    const existing = await findCachedChromium({ cacheRoot, dirName, env: { ...process.env, [CHROMIUM_CACHE_ENV]: cacheRoot }, verifyHash: true })
    if (existing) {
      return {
        ok: true,
        installed: false,
        skipped: true,
        verified: true,
        browser: release.browser,
        version: release.version,
        platform: release.platformKey,
        archiveSha256: release.sha256,
        binarySha256: existing.manifest.binarySha256,
        cacheDir: finalDir,
        binaryPath: existing.path,
        url: release.url,
      }
    }
  }
  await fs.mkdir(cacheRoot, { recursive: true, mode: 0o700 })
  await fs.chmod(cacheRoot, 0o700).catch(() => {})
  const tempRoot = await fs.mkdtemp(path.join(cacheRoot, '.tmp-install-'))
  let extractedDir = ''
  try {
    const archivePath = path.join(tempRoot, 'download.zip')
    const downloaded = await downloadVerified(release.url, archivePath, release.sha256)
    extractedDir = path.join(tempRoot, 'extract')
    await fs.mkdir(extractedDir, { recursive: true, mode: 0o700 })
    extractZip(archivePath, extractedDir)
    const binary = await findExtractedBinary(extractedDir, release.browser)
    await fs.chmod(binary, 0o755).catch(() => {})
    const binaryRelPath = path.relative(extractedDir, binary).split(path.sep).join('/')
    const binarySha256 = await sha256File(binary)
    const manifest = {
      schemaVersion: 1,
      verified: true,
      browser: release.browser,
      version: release.version,
      platform: release.platformKey,
      downloadedFrom: release.url,
      archiveSha256: downloaded.sha256,
      archiveBytes: downloaded.bytes,
      binaryRelPath,
      binarySha256,
      checksumSource: release.checksumSource,
      installedAt: new Date().toISOString(),
    }
    await fs.writeFile(path.join(extractedDir, 'install.json'), `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
    await fs.chmod(path.join(extractedDir, 'install.json'), 0o600).catch(() => {})
    await fs.rm(finalDir, { recursive: true, force: true })
    await fs.rename(extractedDir, finalDir)
    extractedDir = ''
    const binaryPath = path.join(finalDir, ...binaryRelPath.split('/'))
    return {
      ok: true,
      installed: true,
      verified: true,
      browser: release.browser,
      version: release.version,
      platform: release.platformKey,
      archiveSha256: release.sha256,
      binarySha256,
      cacheDir: finalDir,
      binaryPath,
      url: release.url,
      checksumSource: release.checksumSource,
    }
  } finally {
    if (extractedDir) await fs.rm(extractedDir, { recursive: true, force: true }).catch(() => {})
    await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {})
  }
}

function usage() {
  return `Usage: node scripts/install-chromium.mjs [options]

Options:
  --browser <chrome-headless-shell|chrome>  Chrome for Testing browser (default chrome-headless-shell)
  --version <version>                      Pin a known-good Chrome for Testing version
  --platform <linux64|mac-x64|mac-arm64|win64|win32>  Override detected platform
  --cache-dir <dir>                        Cache directory (default KENTAUR_AI_STUDIO_CHROMIUM_CACHE or XDG cache)
  --url <url> --sha256 <hex>               Explicit archive URL + checksum (https, file://, or loopback http)
  --checksums-url <url>                    Override official SHA256SUMS location
  --manifest <file>                        Use a local JSON lock manifest with url + sha256
  --force                                  Reinstall even when verified cache exists
  --dry-run                                Resolve URL/checksum without downloading
  --print-path                             Print resolved Chromium path (override > verified cache > system)

No Chromium binary is stored in the repository; cache defaults outside the repo.`
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv)
  if (options.help) {
    console.log(usage())
    return { ok: true, help: true }
  }
  const result = await installChromium(options)
  console.log(JSON.stringify(result, null, 2))
  if (options.printPath && !result.ok) process.exitCode = 1
  return result
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await main()
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }))
    process.exitCode = 1
  }
}
