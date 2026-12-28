#!/usr/bin/env node
/**
 * Kentaur AI Studio MCP stdio server (harness-agnostic core).
 *
 * Exposes the same workspace-scoped preview contract as the native DSH plugin:
 *   - kentaur_ai_studio_targets
 *   - kentaur_ai_studio_screenshot
 *
 * Usage:
 *   kentaur-ai-studio-mcp [--workspace <dir>] [--config <json>] [--ui] [--port <n>] [--allow-mutations]
 *
 * stdout is reserved for JSON-RPC; diagnostics go to stderr.
 */

import path from 'node:path'
import readline from 'node:readline'

import {
  KENTAUR_AI_STUDIO_VERSION,
  MCP_SERVER_NAME,
  createLocalStudio,
  startLocalStudioUi,
} from '../core/local-studio.mjs'

const TOOLS = [
  {
    name: 'kentaur_ai_studio_targets',
    description:
      'Discover previewable web-app servers or static index.html entries belonging strictly to the configured workspace. Returns workspace-scoped targets with confidence/source metadata and studio capabilities.',
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  },
  {
    name: 'kentaur_ai_studio_screenshot',
    description:
      'Capture a PNG screenshot of a workspace-scoped web preview target. Saves the PNG to a temporary host path and returns metadata plus the image content for visual inspection.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        targetId: { type: 'string', description: 'Optional target id from kentaur_ai_studio_targets; defaults to the confirmed workspace target.' },
        path: { type: 'string', description: 'Optional app route path beginning with / (defaults to the target defaultPath).' },
        width: { type: 'number', description: 'Viewport width in CSS pixels (clamped by server policy).' },
        height: { type: 'number', description: 'Viewport height in CSS pixels (clamped by server policy).' },
        colorScheme: { type: 'string', enum: ['dark', 'light'], description: 'Emulated prefers-color-scheme.' },
      },
    },
  },
]

function parseArgs(argv) {
  const args = { ui: false, allowMutations: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') args.help = true
    else if (arg === '--ui') args.ui = true
    else if (arg === '--allow-mutations') args.allowMutations = true
    else if (arg === '--workspace' || arg === '--config' || arg === '--port') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error(`missing value for ${arg}`)
      args[arg.slice(2)] = value
      i += 1
    } else if (arg.startsWith('--workspace=')) args.workspace = arg.slice('--workspace='.length)
    else if (arg.startsWith('--config=')) args.config = arg.slice('--config='.length)
    else if (arg.startsWith('--port=')) args.port = arg.slice('--port='.length)
    else throw new Error(`unknown argument: ${arg}`)
  }
  return args
}

function usage() {
  process.stdout.write(
    'Usage: kentaur-ai-studio-mcp [--workspace <dir>] [--config <json>] [--ui] [--port <n>] [--allow-mutations]\n'
    + '\n'
    + 'Workspace defaults to $KENTAUR_AI_STUDIO_WORKSPACE or the current directory.\n'
    + 'With --ui, also serves the local web UI on http://127.0.0.1:<port>/.\n',
  )
}

async function main() {
  let args
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exit(2)
  }
  if (args.help) {
    usage()
    return
  }
  const workspace = path.resolve(args.workspace || process.env.KENTAUR_AI_STUDIO_WORKSPACE || process.cwd())
  let config = {}
  if (typeof args.config === 'string' && args.config.trim() !== '') {
    try {
      const parsed = JSON.parse(args.config)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) config = parsed
    } catch (error) {
      process.stderr.write(`invalid --config JSON: ${error instanceof Error ? error.message : String(error)}\n`)
      process.exit(2)
    }
  }
  if (args.allowMutations) {
    config = { ...config, proxy: { ...(config.proxy || {}), allowMutations: true } }
  }
  const studio = createLocalStudio({ workspace, config })
  let ui = null
  let uiUrl = null
  if (args.ui) {
    const port = args.port === undefined ? 0 : Number(args.port)
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      process.stderr.write('invalid --port\n')
      process.exit(2)
    }
    try {
      ui = await startLocalStudioUi({ workspace, config, port, studio })
      uiUrl = ui.url
      process.stderr.write(`[${MCP_SERVER_NAME}] local UI: ${uiUrl}\n`)
    } catch (error) {
      process.stderr.write(`[${MCP_SERVER_NAME}] UI failed to start: ${error instanceof Error ? error.message : String(error)}\n`)
      await studio.dispose()
      process.exit(1)
    }
  }

  let closed = false
  async function shutdown() {
    if (closed) return
    closed = true
    try { await ui?.close() } catch { /* ignore */ }
    try { await studio.dispose() } catch { /* ignore */ }
  }

  function send(message) {
    process.stdout.write(`${JSON.stringify(message)}\n`)
  }

  async function handleRequest(message) {
    const id = message.id
    const method = message.method
    const params = message.params && typeof message.params === 'object' ? message.params : {}
    if (typeof method !== 'string') {
      if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code: -32600, message: 'invalid request' } })
      return
    }
    if (method === 'notifications/initialized' || method.startsWith('notifications/')) return
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: MCP_SERVER_NAME, version: KENTAUR_AI_STUDIO_VERSION },
          instructions:
            'Kentaur AI Studio exposes workspace-scoped local preview targets and screenshots. Call kentaur_ai_studio_targets first, then kentaur_ai_studio_screenshot for visual evidence. Preview targets are strictly scoped to the configured workspace.',
        },
      })
      return
    }
    if (method === 'ping') {
      send({ jsonrpc: '2.0', id, result: {} })
      return
    }
    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } })
      return
    }
    if (method === 'tools/call') {
      const name = typeof params.name === 'string' ? params.name : ''
      const toolArgs = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments)
        ? params.arguments
        : {}
      if (!TOOLS.some((tool) => tool.name === name)) {
        send({ jsonrpc: '2.0', id, error: { code: -32602, message: `unknown tool: ${name}` } })
        return
      }
      try {
        if (name === 'kentaur_ai_studio_targets') {
          const resolved = await studio.resolveTargets(false)
          const payload = { ...resolved, ...(uiUrl ? { uiUrl } : {}) }
          send({
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] },
          })
          return
        }
        const shot = await studio.capture(toolArgs)
        if (!shot.ok) {
          send({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: JSON.stringify({ ok: false, error: shot.error, targets: shot.targets }, null, 2) }],
            },
          })
          return
        }
        const meta = { ...shot }
        delete meta.dataUrl
        const base64 = String(shot.dataUrl || '').slice(String(shot.dataUrl || '').indexOf(',') + 1)
        send({
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              { type: 'text', text: JSON.stringify(meta, null, 2) },
              ...(base64 ? [{ type: 'image', data: base64, mimeType: 'image/png' }] : []),
            ],
          },
        })
      } catch (error) {
        send({
          jsonrpc: '2.0',
          id,
          result: {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }) }],
          },
        })
      }
      return
    }
    if (id !== undefined) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: `method not found: ${method}` } })
    }
  }

  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
  rl.on('line', async (line) => {
    const trimmed = line.trim()
    if (trimmed === '') return
    let message
    try {
      message = JSON.parse(trimmed)
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } })
      return
    }
    if (Array.isArray(message)) {
      for (const item of message) {
        if (item && typeof item === 'object') await handleRequest(item)
      }
      return
    }
    if (!message || typeof message !== 'object') {
      send({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'invalid request' } })
      return
    }
    await handleRequest(message)
  })
  rl.on('close', async () => {
    await shutdown()
    process.exit(0)
  })
  process.on('SIGINT', async () => { await shutdown(); process.exit(0) })
  process.on('SIGTERM', async () => { await shutdown(); process.exit(0) })
}

main().catch((error) => {
  process.stderr.write(`kentaur-ai-studio-mcp failed: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
})
