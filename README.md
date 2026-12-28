# Kentaur AI Studio (`kentaur-ai-studio`)

**By Kentaur Soft Inc.** *(Independent project — not affiliated with DeepSeek.)*

Kentaur AI Studio is a workspace-scoped live web/app preview, DOM inspector, WYSIWYG
screenshot-annotation, and visual evidence platform. It ships in one package as:

1. **Native DeepSeek Harness plugin** — the original sidebar workbench with live
   preview, annotation, DOM inspector, runtime error handoff, and agent tools.
2. **Harness-agnostic core** — an MCP stdio server and standalone local web UI
   sharing the same workspace-scoped target discovery, confined preview proxy/static
   server, and hardened Chromium screenshot capture.

```mermaid
flowchart TD
    subgraph Users["Who drives it"]
        DSH["DeepSeek Harness<br/>native plugin"]
        GUI["GUI-capable MCP harnesses<br/>Claude Code · Codex · OpenCode · Cursor-like IDEs · ..."]
        BROWSER["Any local browser<br/>standalone UI"]
    end
    subgraph Core["kentaur-ai-studio shared core"]
        T["Workspace-scoped target discovery<br/>manifest · process/port · static index.html"]
        P["Preview server<br/>HTTP proxy + WebSocket/HMR + confined static"]
        B["Bridge script<br/>URL rewrite · DOM picker · error capture"]
        S["Hardened screenshot capture<br/>Chromium CDP · target-origin lock"]
        M["Evidence output<br/>targets + PNG screenshots"]
    end
    DSH -->|"/kentaur-ai-studio/* routes<br/>kentaur_ai_studio_* tools"| P
    DSH -->|"tools"| T
    GUI -->|"MCP stdio<br/>kentaur_ai_studio_targets<br/>kentaur_ai_studio_screenshot"| T
    GUI -->|"optional --ui URL"| P
    BROWSER -->|"http://127.0.0.1:<port>/"| P
    T --> P
    P --> B
    T --> S
    B --> P
    S --> M
    P --> M
    P -->|"loopback only"| APP["Workspace app / static files"]
```

## Visual overview

| Surface | Entry point | Tools / API | Status |
|---|---|---|---|
| Native DSH plugin | `cordis.patch.yml` row `kentaur-ai-studio` | `kentaur_ai_studio_targets`, `kentaur_ai_studio_screenshot` | Verified live + tests |
| MCP stdio server | `bin/kentaur-ai-studio-mcp.mjs` | Same two tool names over MCP | Verified via stdio tests |
| Local web UI | `bin/kentaur-ai-studio-ui.mjs` | UI + `/kentaur-ai-studio/api/{health,targets,screenshot}` | Verified local loopback tests |
| Shared core | `core/local-studio.mjs` | `createLocalStudio()`, `startLocalStudioUi()` | Importable Node.js ESM |

```mermaid
sequenceDiagram
    participant H as Harness / Agent
    participant M as kentaur-ai-studio MCP
    participant T as Target discovery
    participant C as Chromium CDP
    H->>M: kentaur_ai_studio_targets
    M->>T: scan workspace-scoped targets
    T-->>M: targets + confidence + previewPath
    M-->>H: JSON targets + optional uiUrl
    H->>M: kentaur_ai_studio_screenshot(targetId, path, viewport)
    M->>C: launch isolated headless Chromium
    C->>C: navigate only validated loopback origin
    C-->>M: exact-state PNG (data URL)
    M-->>H: metadata + image content + saved path
```

### Installed harness footprint (20 GUI-capable targets)

```mermaid
flowchart LR
    CORE["Kentaur AI Studio core"] --> A["Native full UI + tools<br/>DeepSeek Harness"]
    CORE --> B["Local UI + MCP stdio<br/>Goose · OpenCode · Codex · Claude Code · Hermes · Cline · Qwen Code · OpenHands · ZCode · Warp · Kilo Code · Antigravity · Grok Build · Kiro · Trae · Qoder · OpenClaw · Kimi Code · Devin"]
    CORE --> C["Remote HTTPS MCP only<br/>Replit Agent (no local stdio)"]
```

The complete verified install/MCP guide for every GUI-capable harness is in
[`docs/harnesses.md`](docs/harnesses.md). The short version:

| Capability | Native DSH plugin | Harness-agnostic core |
|---|---|---|
| Workspace-scoped targets | Yes | Yes |
| Live preview proxy + WebSocket/HMR | Yes | Yes (local UI + MCP `--ui`) |
| Confined static `index.html` preview | Yes | Yes |
| DOM inspector, annotation canvas, sidebar UI | Yes (DSH sidebar) | Simple local UI (target list, viewport frames, screenshot); no DOM annotation canvas |
| Agent screenshot tool | `kentaur_ai_studio_screenshot` | `kentaur_ai_studio_screenshot` over MCP |
| Multi-session host integration | DSH sessions | One workspace per MCP/UI process |

## Features

- **Strictly workspace-scoped auto-preview:** Detects only the web app belonging to
  the active DSH session workspace (or the configured MCP/UI workspace) — via
  optional `.kentaur-ai-studio.json`, process-matched local dev servers
  (Node/Vite/Next/SvelteKit/Astro/Rust/Python/Go), redirect-followed `<title>` /
  `/api/health` matching, or a confined static `index.html` fallback. Heuristic
  title/port candidates are marked for confirmation and never auto-opened.
- **Framework-friendly proxy:** Streams SSE/streaming/binary responses without
  buffering, rewrites root-absolute HTML/CSS/JS asset URLs, injects an early URL
  shim (fetch, XHR, EventSource, WebSocket, History, anchors), and tunnels
  same-origin WebSocket/HMR upgrades for allowed workspace ports.
- **Read-only by default, opt-in mutations:** Preview proxy defaults to `GET`/`HEAD`.
  Set `proxy.allowMutations: true` (or pass `--allow-mutations` to the standalone
  CLI) to allow same-origin writes with Origin / Sec-Fetch-Site checks.
- **WYSIWYG live-overlay annotation canvas (native DSH plugin):** Pen, Box, Arrow,
  Numbered Pins, Text Labels; exact-state Chromium screenshot composited 1:1 with
  annotations into the chat composer.
- **Live DOM element inspector (native plugin):** Hover/click semantic selectors,
  dimensions, computed styles, React/Svelte/data-attribute hints (sensitive fields
  redacted).
- **Runtime console error capture (native plugin):** Captures `console.error`,
  `window.onerror`, and `unhandledrejection` with one-click **Send errors to chat**.
- **Agent tools:** `kentaur_ai_studio_targets` (read-only target list/capabilities)
  and `kentaur_ai_studio_screenshot` (workspace-scoped PNG saved to a host temp path
  for `read_image`, returned as metadata + PNG image over MCP).

> **Migration note (v0.5.0):** The package, plugin row, route prefix, manifest file,
> browser IDs, and tool names were renamed from the previous `dsh-ai-studio` /
> `dsh_ai_studio_*` naming to `kentaur-ai-studio` / `kentaur_ai_studio_*` /
> `.kentaur-ai-studio.json`. DSH profile installs must update their dependency,
> bundle entry, symlink, and `/opt` path; see [Installation](#installation).

## Installation

### Requirements

- Node.js `>=22` (no runtime npm dependencies).
- DeepSeek Harness `0.2.1-rc.5` through `0.2.x` for the native plugin (tested on
  `0.2.2-rc.5`).
- Chromium for `kentaur_ai_studio_screenshot`: a Playwright cache, a system
  Chrome/Chromium, or an explicit `screenshot.chromePath`.
- For the harness-agnostic core, any MCP-capable GUI harness (stdio) or a local browser.

### Install the standalone core (any GUI-capable harness)

```bash
git clone https://github.com/kentaurch/kentaur-ai-studio.git
cd kentaur-ai-studio
npm run check
npm test

# Try the local UI (opens only on loopback; port 0 picks a free port):
node bin/kentaur-ai-studio-ui.mjs --workspace /absolute/path/to/your/app --port 0

# Use the MCP stdio server from any harness:
node bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app
# Add --ui to also serve the local web UI and expose its URL in targets output.
```

Each harness-specific verified install command and MCP config snippet is in
[`docs/harnesses.md`](docs/harnesses.md); the generic JSON starter is
[`configs/mcp-stdio.example.json`](configs/mcp-stdio.example.json).

### Install the native DSH plugin

DSH installs the full sidebar plugin:

```bash
git clone https://github.com/kentaurch/kentaur-ai-studio.git
cd kentaur-ai-studio

DSH_HOME="$HOME/.dsh" dsh plugin --profile web list
DSH_HOME="$HOME/.dsh" dsh plugin --profile web add link:"$PWD"
DSH_HOME="$HOME/.dsh" dsh --profile web --dump-config | grep kentaur-ai-studio
```

Restart the DSH service/process afterward. In the profile, the dependency and
bundle entry are `kentaur-ai-studio` (not the old `dsh-ai-studio` name). To remove:
`DSH_HOME="$HOME/.dsh" dsh plugin --profile web remove kentaur-ai-studio`.

### Install together with Kentaur Flow

Kentaur Flow's installer links this checkout into the same DSH profile and records
both the dependency and bundle entry:

```bash
git clone https://github.com/kentaurch/kentaur-flow.git
git clone https://github.com/kentaurch/kentaur-ai-studio.git

DSH_HOME="$HOME/.dsh" node ./kentaur-flow/bin/install.mjs \
  --profile web \
  --ai-studio-dir "$(pwd)/kentaur-ai-studio"
```

### Migration from the old package/path

Back up the old live plugin and profile, then migrate:

```bash
# Example migration outline; adapt paths to your host.
BACKUP=/path/to/backups/kentaur-flow/ai-studio-rebrand-$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$BACKUP"
cp -a /path/to/plugins/dsh-ai-studio "$BACKUP/old-plugin"
cp -a "$DSH_HOME/profiles/web/package.json" "$BACKUP/profile-package.json"
cp -a "$DSH_HOME/profiles/web/cordis.patch.yml" "$BACKUP/profile-cordis.patch.yml"
# Place the new checkout at /path/to/plugins/kentaur-ai-studio, then update the
# profile dependency/bundle/symlink from dsh-ai-studio to kentaur-ai-studio and
# update any row id/name in cordis.patch.yml.
```

## Harness-agnostic local UI

```bash
node bin/kentaur-ai-studio-ui.mjs --workspace /absolute/path/to/app --port 4173
# Optional write-capable preview: add --allow-mutations
```

The UI binds to `127.0.0.1` only and provides:

- target selector with confidence/source metadata;
- Desktop / Tablet / Mobile viewport frames;
- route-path input, reload, and **Open in new tab**;
- screenshot capture with metadata and image preview.

| Route | Purpose |
|---|---|
| `GET /` | Local Kentaur AI Studio UI |
| `GET /kentaur-ai-studio/api/health` | Version, capabilities, workspace, UI URL |
| `GET /kentaur-ai-studio/api/targets[?refresh=1]` | Workspace-scoped targets + preview paths |
| `POST /kentaur-ai-studio/api/screenshot` | Capture PNG; requires same-origin + `x-kentaur-ai-studio: 1` |
| `GET /kentaur-ai-studio/bridge.js` | Injected preview bridge |
| `GET\|HEAD /kentaur-ai-studio/preview/<port>/<path>` | Loopback dev-server proxy (GET/HEAD by default) |
| `GET\|HEAD /kentaur-ai-studio/workspace/<sessionId>/<path>` | Confined static workspace server |

## MCP stdio server

```bash
node bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/app
```

Environment/CLI options:

| Option / env | Meaning |
|---|---|
| `--workspace <dir>` / `KENTAUR_AI_STUDIO_WORKSPACE` | Workspace scope (default current directory) |
| `--config <json>` | Optional proxy/screenshot config JSON |
| `--ui` / `--port <n>` | Also serve the local UI on loopback |
| `--allow-mutations` | Opt-in proxied writes (default read-only) |

Tools:

| Tool | Input | Output |
|---|---|---|
| `kentaur_ai_studio_targets` | `{}` | `{ok, projectName, workspace, hasWorkspace, defaultTargetId, targets, capabilities, uiUrl?}` |
| `kentaur_ai_studio_screenshot` | `{targetId?, path?, width?, height?, colorScheme?}` | Text metadata JSON + `image/png` content |

stdout is reserved for JSON-RPC; diagnostics go to stderr.

## Native DSH plugin

### Project manifest (`.kentaur-ai-studio.json`)

Place an optional `.kentaur-ai-studio.json` at a project root to pin a port, route,
static entry, or label:

```json
{
  "port": 5173,
  "path": "/",
  "entry": "index.html",
  "label": "My App"
}
```

### Operator config (`cordis.patch.yml`)

```yaml
- id: kentaur-ai-studio
  name: kentaur-ai-studio
  config:
    proxy:
      allowForwardedHeaders: false
      allowMutations: false          # opt-in writes; keep false for read-only preview
      allowDynamicWorkspacePorts: true
      dynamicPortTtlMs: 900000
      # blockedPorts: [3000, 3001, 8080]
      # allowedPorts: [3002, 4173, 5173, 8000, 8085]
      # upstreamOrigin: https://app.example
    screenshot:
      enabled: true
      timeoutMs: 20000
      forwardCookies: false          # if true, only filtered app cookies (never DSH/SSO cookies)
      maxPending: 3
      # chromePath: /absolute/path/to/chrome
    tools:
      enabled: true
```

### Native HTTP routes (same-origin, connection-admitted)

| Route | Purpose |
|---|---|
| `GET /kentaur-ai-studio/api/health` | Version + capabilities |
| `GET /kentaur-ai-studio/api/targets?session=<id>[&refresh=1]` | Workspace-scoped targets |
| `POST /kentaur-ai-studio/api/screenshot` | CDP capture; requires `x-kentaur-ai-studio: 1` |
| `POST /kentaur-ai-studio/preview/<port>/__kas_screenshot` | Mount-scoped UI capture endpoint |
| `POST /kentaur-ai-studio/workspace/<sessionId>/__kas_screenshot` | Mount-scoped static-workspace capture endpoint |
| `GET /kentaur-ai-studio/bridge.js` | Injected preview bridge |
| `GET\|HEAD\|... /kentaur-ai-studio/preview/<port>/<path>` | Authenticated loopback reverse proxy (mutations only when enabled) |
| `WS /kentaur-ai-studio/preview/<port>/__ws__?to=<path>` | WebSocket upgrade proxy |
| `GET\|HEAD /kentaur-ai-studio/workspace/<sessionId>/<path>` | Confined static workspace file server |

Native locale metadata lives in `locale/en.json`; UI strings and the sidebar tab
title use **Kentaur AI Studio**.

## Security model

See [`SECURITY.md`](SECURITY.md). Highlights:

- preview targets are restricted to the active workspace/configured scope;
- preview iframe is sandboxed (`allow-scripts allow-forms allow-same-origin allow-downloads allow-modals`);
- DSH/SSO cookies and Authorization headers are stripped before proxying;
- screenshot Chromium is locked via CDP request interception to the exact validated
  loopback target origin plus `data:`/`blob:`;
- standalone UI/MCP binds loopback only; screenshot API requires a same-origin POST
  with `x-kentaur-ai-studio: 1`;
- no secrets or host-specific paths are stored in the package.

## Verification

```bash
npm run check
npm test
```

The tests cover package metadata, config normalization, allowlist/path safety,
harness-agnostic target discovery/UI routes/MCP stdio (`test/core.test.mjs`), and
conditional Chromium screenshot capture when a local Chromium binary is available.

## License

MIT © Kentaur Soft Inc. See `LICENSE`.
