import assert from 'node:assert/strict'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

import {
  DEFAULT_ALLOWED_PORTS,
  UNIVERSAL_BLOCKED_PORTS,
  extractOriginPort,
  normalizeConfig,
} from '../host/config.js'
import {
  checkListenerLoopback,
  createDynamicPortRegistry,
  sanitizeTargetPath,
  validateSessionId,
  validateTargetPort,
} from '../host/allowlist.js'
import { isSafeWorkspaceRelPath } from '../host/workspace.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

describe('Kentaur AI Studio package metadata', () => {
  it('declares a DSH bundle and expected exports', async () => {
    const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'))
    assert.equal(pkg.name, 'kentaur-ai-studio')
    assert.equal(pkg.license, 'MIT')
    assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml')
    assert.equal(pkg.exports['.'], './index.js')
    assert.equal(pkg.exports['./client'], './client.js')
    assert.equal(pkg.exports['./package.json'], './package.json')
    assert.equal(pkg.bin['kentaur-ai-studio-mcp'], './bin/kentaur-ai-studio-mcp.mjs')
    assert.equal(pkg.bin['kentaur-ai-studio-ui'], './bin/kentaur-ai-studio-ui.mjs')
    assert.equal(pkg.bin['kentaur-ai-studio-install-chromium'], './scripts/install-chromium.mjs')
    assert.equal(pkg.scripts['install:chromium'], 'node scripts/install-chromium.mjs')
    assert.equal(pkg.exports['./local-studio'], './core/local-studio.mjs')
    for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'README.md', 'LICENSE', 'SECURITY.md', 'CHANGELOG.md', 'core/local-studio.mjs', 'ui/index.html', 'bin/kentaur-ai-studio-mcp.mjs', 'bin/kentaur-ai-studio-ui.mjs', 'host/preview-origin.js', 'host/capture-store.js', 'host/chromium.js', 'scripts/build-client.mjs', 'scripts/install-chromium.mjs', 'docs/rea-audit-and-gap-spec.md', 'client-src/00-prelude.js']) {
      assert.equal(await fs.stat(path.join(ROOT, file)).then(() => true, () => false), true, `${file} missing`)
    }
  })
})

describe('config normalization', () => {
  it('blocks universal and listener ports and keeps only valid allowed ports', () => {
    const config = normalizeConfig({
      proxy: {
        blockedPorts: [3000, 5000],
        allowedPorts: [3000, 5173, 3306, 8080, 5000, 80, 65535],
        allowMutations: true,
        dynamicPortTtlMs: 120000,
      },
      screenshot: { timeoutMs: 1000, maxPending: 99 },
      tools: { enabled: false },
    }, { listenerOrigin: 'http://127.0.0.1:3099', runtimeBlockedPorts: [7000] })
    assert.deepEqual(config.proxy.allowedPorts, [5173, 8080, 65535])
    assert.equal(config.proxy.blockedPorts.includes(3000), true)
    assert.equal(config.proxy.blockedPorts.includes(5000), true)
    assert.equal(config.proxy.blockedPorts.includes(3099), true)
    assert.equal(config.proxy.blockedPorts.includes(7000), true)
    assert.equal(config.proxy.allowMutations, true)
    assert.equal(config.proxy.dynamicPortTtlMs, 120000)
    assert.equal(config.screenshot.timeoutMs, 20000)
    assert.equal(config.screenshot.maxPending, 3)
    assert.equal(config.tools.enabled, false)
    assert.equal(UNIVERSAL_BLOCKED_PORTS.includes(3306), true)
    assert.equal(DEFAULT_ALLOWED_PORTS.includes(5173), true)
  })

  it('accepts only bare http(s) upstream origins', () => {
    assert.equal(normalizeConfig({ proxy: { upstreamOrigin: 'https://app.example' } }).proxy.upstreamOrigin, 'https://app.example')
    assert.equal(normalizeConfig({ proxy: { upstreamOrigin: 'https://app.example/path' } }).proxy.upstreamOrigin, '')
    assert.equal(normalizeConfig({ proxy: { upstreamOrigin: 'https://user:pass@app.example' } }).proxy.upstreamOrigin, '')
  })

  it('extracts listener ports safely', () => {
    assert.equal(extractOriginPort('http://127.0.0.1:3080'), 3080)
    assert.equal(extractOriginPort('https://example.test'), 443)
    assert.equal(extractOriginPort('not a url'), null)
  })
})

describe('allowlist and path safety', () => {
  it('validates session ids and loopback listener origins', () => {
    assert.equal(validateSessionId('session-abc_1.2:3').ok, true)
    assert.equal(validateSessionId('../etc/passwd').ok, false)
    assert.equal(validateSessionId('a b').ok, false)
    assert.equal(validateSessionId('').ok, false)
    assert.equal(checkListenerLoopback('http://127.0.0.1:3080').ok, true)
    assert.equal(checkListenerLoopback('http://[::1]:3080').ok, true)
    assert.equal(checkListenerLoopback('https://public.example').ok, false)
  })

  it('enforces blocked, allowed and dynamic ports', () => {
    const config = { allowedPorts: [5173, 8000], blockedPorts: [8000] }
    assert.equal(validateTargetPort(3306, config).status, 403)
    assert.equal(validateTargetPort(8000, config).status, 403)
    assert.equal(validateTargetPort(9000, config).status, 403)
    assert.equal(validateTargetPort(5173, config).ok, true)
    assert.equal(validateTargetPort('abc', config).status, 400)
    assert.equal(validateTargetPort(5173, config, { dynamicAllowedPorts: new Set([5173]) }).ok, true)
    const registry = createDynamicPortRegistry({ ttlMs: 1000, now: () => 100 })
    assert.deepEqual(registry.add([6123, 80, 99999]), [6123])
    assert.equal(registry.has(6123), true)
    assert.equal(registry.has(80), false)
    assert.equal(registry.refresh(6123), true)
    assert.equal(registry.size, 1)
    registry.clear()
    assert.equal(registry.size, 0)
  })

  it('sanitizes target paths and blocks workspace secrets/traversal', () => {
    assert.deepEqual(sanitizeTargetPath('/app?x=1'), { ok: true, path: '/app?x=1' })
    assert.equal(sanitizeTargetPath('//evil.example').ok, false)
    assert.equal(sanitizeTargetPath('http://evil.example').ok, false)
    assert.equal(sanitizeTargetPath('/a\\b').ok, false)
    assert.equal(isSafeWorkspaceRelPath('src/app.js'), true)
    for (const blocked of ['../secret', '.env', '.env.local', '.git/config', 'keys/id_rsa', 'db.sqlite', '.npmrc', 'a\\b']) {
      assert.equal(isSafeWorkspaceRelPath(blocked), false, `${blocked} must be blocked`)
    }
  })
})
