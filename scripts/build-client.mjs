#!/usr/bin/env node
/**
 * Build the DSH browser client bundle (`client.js`) from the modular sources
 * in `client-src/`. The DSH client loader expects one self-contained file, so
 * this deterministic concatenation keeps the source readable while preserving
 * the exact module-loader contract and factory closure scope.
 *
 * Usage:
 *   node scripts/build-client.mjs          write client.js
 *   node scripts/build-client.mjs --check  fail if client.js is stale
 */

import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SOURCE_DIR = path.join(ROOT, 'client-src')
const OUTPUT = path.join(ROOT, 'client.js')

export const CLIENT_PART_ORDER = Object.freeze([
  '00-prelude.js',
  '10-ui.js',
  '20-styles.js',
  '30-dom.js',
  '40-annotations.js',
  '50-studio-tab.js',
  '60-host.js',
])

export async function buildClientBundle({ sourceDir = SOURCE_DIR } = {}) {
  const parts = []
  for (const name of CLIENT_PART_ORDER) {
    const text = await fs.readFile(path.join(sourceDir, name), 'utf8')
    parts.push(text)
  }
  return parts.join('')
}

export async function checkClientBundle({ sourceDir = SOURCE_DIR, outputPath = OUTPUT } = {}) {
  const expected = await buildClientBundle({ sourceDir })
  let actual = ''
  try {
    actual = await fs.readFile(outputPath, 'utf8')
  } catch {
    return { ok: false, reason: 'client.js is missing' }
  }
  if (actual !== expected) return { ok: false, reason: 'client.js is out of date with client-src/ (run node scripts/build-client.mjs)' }
  return { ok: true, reason: null }
}

async function main() {
  if (process.argv.includes('--check')) {
    const result = await checkClientBundle()
    if (!result.ok) {
      console.error(result.reason)
      process.exitCode = 1
      return
    }
    console.log(`client.js matches ${CLIENT_PART_ORDER.length} client-src parts`)
    return
  }
  const text = await buildClientBundle()
  await fs.writeFile(OUTPUT, text, 'utf8')
  console.log(`built client.js from ${CLIENT_PART_ORDER.length} client-src parts (${Buffer.byteLength(text)} bytes)`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
