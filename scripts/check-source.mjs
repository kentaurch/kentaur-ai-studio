#!/usr/bin/env node
/**
 * Dependency-free lint and import/export contract checker for Kentaur AI Studio.
 * No network or external tooling required.
 */

import { spawnSync } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const BUILTINS = new Set([
  'assert', 'assert/strict', 'async_hooks', 'buffer', 'child_process', 'console', 'crypto', 'dns', 'events',
  'fs', 'fs/promises', 'http', 'https', 'module', 'net', 'os', 'path', 'process', 'stream', 'timers',
  'timers/promises', 'tls', 'url', 'util', 'vm', 'worker_threads', 'zlib', 'test',
])

export async function walkSources(dir, { includeFragments = false } = {}, out = []) {
  let entries = []
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'client-src' && !includeFragments) continue
      await walkSources(full, { includeFragments }, out)
    } else if (entry.isFile() && /\.m?js$/u.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function rel(root, file) {
  return path.relative(root, file).split(path.sep).join('/')
}

const SECRET_RULES = [
  /\bghp_[A-Za-z0-9]{20,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/,
  /\bBearer\s+[A-Za-z0-9_\-.]{20,}/,
]

export async function lint(root) {
  const dir = path.resolve(root)
  const files = await walkSources(dir)
  const problems = []
  for (const file of files) {
    const label = rel(dir, file)
    const syntax = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
    if (syntax.status !== 0) {
      problems.push(`${label}: syntax error: ${(syntax.stderr || syntax.stdout || '').trim().split('\n')[0]}`)
      continue
    }
    const text = await fs.readFile(file, 'utf8')
    if (label.startsWith('test/') || label === 'scripts/check-source.mjs' || label.startsWith('scripts/')) {
      // Test/helper scripts may mention security strings; still scan source files below.
      if (label.startsWith('test/')) continue
    }
    if (label !== 'scripts/check-source.mjs') {
      for (const pattern of SECRET_RULES) {
        if (pattern.test(text)) {
          problems.push(`${label}: secret-shaped literal found`)
          break
        }
      }
      if (/\bnew\s+Function\s*\(/u.test(text)) problems.push(`${label}: new Function() is forbidden`)
      if (/(?<![A-Za-z0-9_])eval\s*\(/u.test(text)) problems.push(`${label}: eval() is forbidden`)
      if (/\bcontentDocument\b/u.test(text)) problems.push(`${label}: contentDocument access is forbidden (isolated preview only)`)
    }
    for (const [lineNo, line] of text.split('\n').entries()) {
      if (line.includes("'--no-sandbox'") && !line.includes('allowNoSandbox === true') && !label.startsWith('test/') && !label.startsWith('scripts/')) {
        problems.push(`${label}:${lineNo + 1}: --no-sandbox must be opt-in via allowNoSandbox`)
      }
    }
  }
  // Client sources are fragments concatenated by the bundle builder; scan them
  // for safety invariants (contentDocument/no-sandbox) without syntax-checking.
  const fragments = await walkSources(path.join(dir, 'client-src'), { includeFragments: true })
  for (const file of fragments) {
    if (!file.includes(`${path.sep}client-src${path.sep}`)) continue
    const label = rel(dir, file)
    const text = await fs.readFile(file, 'utf8')
    if (/\bcontentDocument\b/u.test(text)) problems.push(`${label}: contentDocument access is forbidden (isolated preview only)`)
  }
  return { files: files.length + fragments.filter((f) => f.includes(`${path.sep}client-src${path.sep}`)).length, problems }
}

function stripComments(code) {
  let out = ''
  let i = 0
  let state = 'code'
  let quote = ''
  while (i < code.length) {
    const ch = code[i]
    const next = code[i + 1]
    if (state === 'code') {
      if (ch === '/' && next === '/') { state = 'line'; out += '  '; i += 2; continue }
      if (ch === '/' && next === '*') { state = 'block'; out += '  '; i += 2; continue }
      if (ch === '"' || ch === "'" || ch === '`') { state = 'string'; quote = ch; out += ch; i += 1; continue }
      out += ch; i += 1; continue
    }
    if (state === 'line') {
      if (ch === '\n') { state = 'code'; out += '\n' } else out += ' '
      i += 1; continue
    }
    if (state === 'block') {
      if (ch === '*' && next === '/') { state = 'code'; out += '  '; i += 2 } else { out += ch === '\n' ? '\n' : ' '; i += 1 }
      continue
    }
    if (state === 'string') {
      if (ch === '\\') { out += code.slice(i, i + 2); i += 2; continue }
      out += ch
      if (ch === quote) { state = 'code'; quote = '' } else if (ch === '\n' && quote !== '`') { state = 'code'; quote = '' }
      i += 1
    }
  }
  return out
}

function parseNamedImports(code) {
  const clean = stripComments(code)
  const items = []
  const re = /^[ \t]*import\s+(?:type\s+)?((?:\*\s+as\s+[A-Za-z_$][\w$]*|\{[\s\S]*?\}|[A-Za-z_$][\w$]*(?:\s*,\s*\{[\s\S]*?\})?))\s+from\s+['"]([^'"]+)['"]/gmu
  for (const match of clean.matchAll(re)) {
    const names = []
    const brace = /\{([\s\S]*?)\}/u.exec(match[1])
    if (brace) {
      for (const part of brace[1].split(',')) {
        const token = part.trim()
        if (!token || token.startsWith('type ')) continue
        const name = token.split(/\s+as\s+/u)[0].trim()
        if (/^[A-Za-z_$][\w$]*$/u.test(name)) names.push(name)
      }
    }
    if (/^[A-Za-z_$][\w$]*(?:\s*,|$)/u.test(match[1])) names.push('default')
    items.push({ spec: match[2], names, line: code.slice(0, match.index ?? 0).split('\n').length })
  }
  for (const match of clean.matchAll(/^[ \t]*export\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"]/gmu)) {
    for (const part of match[1].split(',')) {
      const token = part.trim()
      if (!token) continue
      items.push({ spec: match[2], names: [token.split(/\s+as\s+/u)[0].trim()], line: 0 })
    }
  }
  return items
}

async function exportsOf(file) {
  const text = await fs.readFile(file, 'utf8')
  const clean = stripComments(text)
  const names = new Set()
  for (const match of clean.matchAll(/\bexport\s+(?:async\s+)?(?:const|let|var|function|class)\s+([A-Za-z_$][\w$]*)/gu)) names.add(match[1])
  if (/\bexport\s+default\b/u.test(clean)) names.add('default')
  for (const match of clean.matchAll(/^[ \t]*export\s*\{([\s\S]*?)\}(?:\s+from\s+['"][^'"]+['"])?/gmu)) {
    for (const part of match[1].split(',')) {
      const token = part.trim()
      if (!token) continue
      const name = token.split(/\s+as\s+/u).pop().trim()
      if (/^[A-Za-z_$][\w$]*$/u.test(name)) names.add(name)
    }
  }
  return names
}

export async function typecheck(root) {
  const dir = path.resolve(root)
  const files = await walkSources(dir)
  const problems = []
  let importsChecked = 0
  const cache = new Map()
  for (const file of files) {
    const label = rel(dir, file)
    const text = await fs.readFile(file, 'utf8')
    for (const item of parseNamedImports(text)) {
      importsChecked += 1
      if (item.spec.startsWith('node:') || BUILTINS.has(item.spec)) continue
      if (!item.spec.startsWith('./') && !item.spec.startsWith('../')) {
        problems.push(`${label}:${item.line}: external package import ${JSON.stringify(item.spec)} is not allowed`)
        continue
      }
      const target = path.resolve(path.dirname(file), item.spec)
      if (!target.startsWith(dir)) {
        problems.push(`${label}:${item.line}: import escapes package root`)
        continue
      }
      if (!(await fs.stat(target).then((s) => s.isFile(), () => false))) {
        problems.push(`${label}:${item.line}: missing import target ${item.spec}`)
        continue
      }
      if (!cache.has(target)) cache.set(target, await exportsOf(target))
      for (const name of item.names) {
        if (!cache.get(target).has(name)) problems.push(`${label}:${item.line}: "${name}" is not exported by ${rel(dir, target)}`)
      }
    }
  }
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8'))
    const targets = []
    const add = (value) => {
      if (typeof value === 'string') targets.push(value)
      else if (value && typeof value === 'object') for (const v of Object.values(value)) add(v)
    }
    add(pkg.exports)
    if (pkg.bin) add(pkg.bin)
    for (const target of targets) {
      if (!target.startsWith('./') || target.includes('*')) continue
      const ok = await fs.stat(path.join(dir, target.slice(2))).then((s) => s.isFile(), () => false)
      if (!ok) problems.push(`package.json: export/bin target missing: ${target}`)
    }
  } catch (error) {
    problems.push(`package.json: ${error instanceof Error ? error.message : String(error)}`)
  }
  return { files: files.length, importsChecked, problems }
}
