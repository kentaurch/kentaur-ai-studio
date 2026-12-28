# Kentaur AI Studio config examples

All commands in these examples use absolute paths for the MCP entry point and the
workspace because MCP clients do not expand shell variables or `~` reliably.
Replace `/absolute/path/to/kentaur-ai-studio` and
`/absolute/path/to/your/app/workspace` with values from your machine. Never commit
secrets or personal absolute paths to shared repositories.

- `mcp-stdio.example.json` — standard `mcpServers` JSON shape used by MCP clients that read
  `mcpServers`.
- Chromium provisioning: `npm run install:chromium` installs a checksum-verified cached
  Chrome for Testing outside the repo; set `screenshot.chromePath` /
  `KENTAUR_AI_STUDIO_CHROME_PATH` for a path override or `screenshot.chromiumCacheDir` /
  `KENTAUR_AI_STUDIO_CHROMIUM_CACHE` to relocate the cache.
- Per-harness verified install and configuration commands are in
  [`docs/harnesses.md`](../docs/harnesses.md).

Previewed apps are served on a separate hostname origin (`<id>.localhost:<previewPort>`) rather than under a path mount. Screenshot capture keeps Chromium's sandbox unless `screenshot.allowNoSandbox: true` (or `KENTAUR_AI_STUDIO_ALLOW_NO_SANDBOX=1`) is explicitly set, and saved captures are pruned by count/age.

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
  `proxy`/`preview`/`screenshot`/`tools` config shape (for example `{"proxy":{"allowMutations":true}}`).

Standalone local UI (no harness required):

```bash
node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-ui.mjs \
  --workspace /absolute/path/to/your/app/workspace --port 0
```
