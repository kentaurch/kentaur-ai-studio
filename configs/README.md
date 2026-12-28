# Kentaur AI Studio config examples

All commands in these examples use absolute paths for the MCP entry point and the
workspace because MCP clients do not expand shell variables or `~` reliably.
Replace `/absolute/path/to/kentaur-ai-studio` and
`/absolute/path/to/your/app/workspace` with values from your machine. Never commit
secrets or personal absolute paths to shared repositories.

- `mcp-stdio.example.json` — standard `mcpServers` JSON shape used by Claude Code,
  Kiro, Warp Agent CLI, Devin CLI, and other MCP clients that read `mcpServers`.
- Per-harness verified install and configuration commands are in
  [`docs/harnesses.md`](../docs/harnesses.md).

Optional MCP server flags:

```text
kentaur-ai-studio-mcp [--workspace <dir>] [--config <json>] [--ui] [--port <n>] [--allow-mutations]
```

- `--workspace <dir>` — only targets inside this directory are discovered (default:
  `$KENTAUR_AI_STUDIO_WORKSPACE` or the current directory).
- `--ui` — also starts the harness-agnostic local web UI and returns its URL from
  `kentaur_ai_studio_targets`; `--port` chooses its loopback port (`0` = random).
- `--allow-mutations` — opt-in to proxied POST/PUT/PATCH/DELETE preview requests
  (default is read-only GET/HEAD).
- `--config <json>` — optional JSON object matching the `cordis.patch.yml`
  `proxy`/`screenshot`/`tools` config shape (for example `{"proxy":{"allowMutations":true}}`).

Standalone local UI (no harness required):

```bash
node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-ui.mjs \
  --workspace /absolute/path/to/your/app/workspace --port 0
```
