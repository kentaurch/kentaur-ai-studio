#!/usr/bin/env node
/**
 * Kentaur AI Studio standalone local web UI (harness-agnostic core).
 *
 * Usage:
 *   kentaur-ai-studio-ui [--workspace <dir>] [--port <n>] [--allow-mutations]
 */

import path from 'node:path'

import { startLocalStudioUi } from '../core/local-studio.mjs'

function parseArgs(argv) {
  const args = { allowMutations: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') args.help = true
    else if (arg === '--allow-mutations') args.allowMutations = true
    else if (arg === '--workspace' || arg === '--port') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error(`missing value for ${arg}`)
      args[arg.slice(2)] = value
      i += 1
    } else if (arg.startsWith('--workspace=')) args.workspace = arg.slice('--workspace='.length)
    else if (arg.startsWith('--port=')) args.port = arg.slice('--port='.length)
    else throw new Error(`unknown argument: ${arg}`)
  }
  return args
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
    process.stdout.write(
      'Usage: kentaur-ai-studio-ui [--workspace <dir>] [--port <n>] [--allow-mutations]\n'
      + 'Serves the harness-agnostic Kentaur AI Studio UI on http://127.0.0.1:<port>/.\n',
    )
    return
  }
  const workspace = path.resolve(args.workspace || process.env.KENTAUR_AI_STUDIO_WORKSPACE || process.cwd())
  const port = args.port === undefined
    ? Number(process.env.KENTAUR_AI_STUDIO_PORT || 0)
    : Number(args.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    process.stderr.write('invalid --port\n')
    process.exit(2)
  }
  const config = args.allowMutations
    ? { proxy: { allowMutations: true } }
    : {}
  const ui = await startLocalStudioUi({ workspace, port, config })
  process.stdout.write(`${ui.url}\n`)
  const close = async () => {
    await ui.close()
    process.exit(0)
  }
  process.on('SIGINT', close)
  process.on('SIGTERM', close)
}

main().catch((error) => {
  process.stderr.write(`kentaur-ai-studio-ui failed: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
})
