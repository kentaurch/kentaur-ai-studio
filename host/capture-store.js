/**
 * Bounded screenshot capture storage with retention cleanup.
 * Saved PNG files are written 0600 and old captures are pruned by count/age.
 *
 * @module kentaur-ai-studio/host/capture-store
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const DEFAULT_CAPTURE_DIR = path.join(os.tmpdir(), 'kentaur-ai-studio-captures')

export async function pruneCaptureDir(dir, options = {}) {
  const maxFiles = Number.isInteger(options.maxFiles) && options.maxFiles > 0 ? options.maxFiles : 50
  const maxAgeMs = Number.isFinite(options.maxAgeMs) && options.maxAgeMs > 0 ? options.maxAgeMs : 86400000
  const now = typeof options.now === 'number' ? options.now : Date.now()
  let removed = 0
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return { removed: 0, kept: 0 }
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.png')) continue
    const full = path.join(dir, entry.name)
    try {
      const stat = await fs.stat(full)
      files.push({ full, mtimeMs: stat.mtimeMs })
    } catch {
      /* ignore disappearing files */
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs)
  for (let i = 0; i < files.length; i += 1) {
    const item = files[i]
    if (i >= maxFiles || now - item.mtimeMs > maxAgeMs) {
      try {
        await fs.unlink(item.full)
        removed += 1
      } catch {
        /* ignore */
      }
    }
  }
  return { removed, kept: Math.max(0, files.length - removed) }
}

export async function writeCapturePng(dir, filename, bytes, options = {}) {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })
  const safeName = String(filename)
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^\.+/, '_')
    .slice(0, 160) || 'capture.png'
  const filePath = path.join(dir, safeName)
  await fs.writeFile(filePath, bytes, { mode: 0o600 })
  await fs.chmod(filePath, 0o600).catch(() => {})
  await pruneCaptureDir(dir, options)
  return filePath
}
