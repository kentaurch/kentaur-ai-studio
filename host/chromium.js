/**
 * Chromium discovery, caching and path-override resolution for Kentaur AI Studio.
 *
 * Precedence (fail-closed for explicit overrides):
 *   1. explicit `screenshot.chromePath` / `KENTAUR_AI_STUDIO_CHROME_PATH`
 *   2. checksum-verified cached Chromium installed by `scripts/install-chromium.mjs`
 *      under the user cache (`KENTAUR_AI_STUDIO_CHROMIUM_CACHE` / XDG cache)
 *   3. detected system Chromium/Chrome browser
 *   4. legacy Playwright browser cache (compatibility)
 *
 * No browser binary is vendored in this repository.
 */

import crypto from 'node:crypto'
import { promises as fs, createReadStream } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const CHROMIUM_PATH_ENV = 'KENTAUR_AI_STUDIO_CHROME_PATH'
export const CHROMIUM_CACHE_ENV = 'KENTAUR_AI_STUDIO_CHROMIUM_CACHE'

const VERIFIED_CACHE = new Map()

/** Default cache root for checksum-verified Chromium installs (outside the repo). */
export function chromiumCacheRoot(env = process.env) {
  const override = env[CHROMIUM_CACHE_ENV]
  if (typeof override === 'string' && override.trim() !== '') return path.resolve(override.trim())
  const xdg = env.XDG_CACHE_HOME
  const base = typeof xdg === 'string' && xdg.trim() !== ''
    ? path.resolve(xdg.trim())
    : path.join(os.homedir(), '.cache')
  return path.join(base, 'kentaur-ai-studio', 'chromium')
}

/** System Chromium/Chrome candidates for the host platform. */
export function systemChromiumCandidates(platform = process.platform, env = process.env) {
  if (platform === 'linux') {
    return [
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/snap/bin/chromium',
    ]
  }
  if (platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    ]
  }
  if (platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean)
    const out = []
    for (const root of roots) {
      out.push(
        path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        path.join(root, 'Chromium', 'Application', 'chrome.exe'),
        path.join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      )
    }
    return out
  }
  return []
}

async function isExecutableFile(file, platform = process.platform) {
  if (typeof file !== 'string' || file.trim() === '') return false
  try {
    const stat = await fs.stat(file)
    if (!stat.isFile()) return false
    await fs.access(file, platform === 'win32' ? 0 : 1)
    return true
  } catch {
    return false
  }
}

async function sha256File(file) {
  const hash = crypto.createHash('sha256')
  await new Promise((resolve, reject) => {
    const stream = createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', resolve)
  })
  return hash.digest('hex')
}

async function readInstallManifest(dir) {
  try {
    const raw = await fs.readFile(path.join(dir, 'install.json'), 'utf8')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || parsed.verified !== true) return null
    if (typeof parsed.binaryRelPath !== 'string' || typeof parsed.binarySha256 !== 'string') return null
    if (!/^[a-f0-9]{64}$/u.test(parsed.binarySha256)) return null
    return parsed
  } catch {
    return null
  }
}

async function verifyCacheEntry(cacheRoot, dirName, options = {}) {
  const platform = options.platform ?? process.platform
  const dir = path.join(cacheRoot, dirName)
  const manifest = await readInstallManifest(dir)
  if (!manifest) return null
  const binary = path.resolve(dir, manifest.binaryRelPath)
  if (binary !== dir && !binary.startsWith(dir + path.sep)) return null
  if (!(await isExecutableFile(binary, platform))) return null
  const verifyHash = options.verifyHash !== false
  if (verifyHash) {
    const key = `${cacheRoot}\0${dirName}\0${manifest.binarySha256}`
    if (!VERIFIED_CACHE.has(key)) {
      let computed
      try {
        computed = await sha256File(binary)
      } catch {
        return null
      }
      if (computed !== manifest.binarySha256) return null
      VERIFIED_CACHE.set(key, true)
    }
  }
  return { path: binary, manifest, cacheDir: dir }
}

/** Find the newest checksum-verified cached Chromium install, if present. */
export async function findCachedChromium(options = {}) {
  const env = options.env ?? process.env
  const cacheRoot = path.resolve(options.cacheRoot || chromiumCacheRoot(env))
  let entries = []
  try {
    entries = await fs.readdir(cacheRoot, { withFileTypes: true })
  } catch {
    return null
  }
  const dirs = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .filter((name) => !options.dirName || name === options.dirName)
    .sort((a, b) => b.localeCompare(a))
  for (const dirName of dirs) {
    const found = await verifyCacheEntry(cacheRoot, dirName, options)
    if (found) return found
  }
  return null
}

async function findLegacyPlaywrightChromium() {
  const pwDir = path.join(os.homedir(), '.cache', 'ms-playwright')
  try {
    const entries = await fs.readdir(pwDir)
    const chromiumDirs = entries.filter((name) => /^chromium-\d+$/.test(name)).sort().reverse()
    for (const dir of chromiumDirs) {
      const candidate = path.join(pwDir, dir, 'chrome-linux64', 'chrome')
      if (await isExecutableFile(candidate)) return candidate
    }
  } catch {
    /* no playwright cache */
  }
  return null
}

/** Resolve Chromium with provenance for callers/tests. */
export async function resolveChromiumBinary(configuredPath = '', options = {}) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const explicitRaw = typeof configuredPath === 'string' && configuredPath.trim() !== ''
    ? configuredPath.trim()
    : (typeof env[CHROMIUM_PATH_ENV] === 'string' ? env[CHROMIUM_PATH_ENV].trim() : '')
  if (explicitRaw !== '') {
    const explicit = path.resolve(explicitRaw)
    return await isExecutableFile(explicit, platform)
      ? { path: explicit, source: 'path-override' }
      : { path: null, source: 'path-override-invalid' }
  }
  const cached = await findCachedChromium(options)
  if (cached) {
    return { path: cached.path, source: 'verified-cache', cacheDir: cached.cacheDir, manifest: cached.manifest }
  }
  for (const candidate of systemChromiumCandidates(platform, env)) {
    if (await isExecutableFile(candidate, platform)) {
      return { path: candidate, source: 'system' }
    }
  }
  if (!options.skipLegacyPlaywright) {
    const legacy = await findLegacyPlaywrightChromium()
    if (legacy) return { path: legacy, source: 'playwright-cache' }
  }
  return { path: null, source: 'missing' }
}

/** Find an installed Chromium binary (explicit path > verified cache > system > legacy cache). */
export async function findChromiumBinary(configuredPath = '', options = {}) {
  return (await resolveChromiumBinary(configuredPath, options)).path
}

/** Test helper: clear the in-process verified-cache memo. */
export function resetChromiumCacheForTests() {
  VERIFIED_CACHE.clear()
}
