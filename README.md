# DSH AI Studio (`dsh-ai-studio`)

**By Kentaur Soft Inc.** *(Independent plugin for DeepSeek Harness — not affiliated with DeepSeek.)*

DSH AI Studio brings a Google AI Studio–style live web/app workbench directly into the DeepSeek Harness right sidebar for **any** project workspace:

- **Strictly Workspace-Scoped Auto-Preview:** Detects only the web app belonging to the active chat session's project folder — via optional `.dsh-ai-studio.json`, process-matched local dev servers (Node/Vite/Next/SvelteKit/Astro/Rust/Python/Go), redirect-followed `<title>` / `/api/health` matching, or a confined static `index.html` fallback. Heuristic title/port candidates are shown for confirmation and never auto-opened. Unrelated projects never leak into another session.
- **Framework-Friendly Proxy:** Streams SSE/streaming/binary responses without buffering, rewrites root-absolute HTML/CSS/JS asset URLs, injects an early URL shim (`fetch`, XHR, EventSource, WebSocket, History, anchors), and tunnels same-origin WebSocket/HMR upgrades for allowed workspace ports.
- **Read-Only by Default, Opt-In Mutations:** Preview proxy defaults to `GET`/`HEAD`. Set `proxy.allowMutations: true` (e.g. behind an authenticated single-owner deployment) to allow same-origin `POST`/`PUT`/`PATCH`/`DELETE` with `Origin` / `Sec-Fetch-Site` checks — enabling login forms and app writes. The UI shows a clear **Read-only** badge when writes are disabled and always offers **Open in new tab**.
- **WYSIWYG Live-Overlay Annotation Canvas:** Draw directly over your live website (Pen, Box, Arrow, Numbered Callout Pins, Text Labels) with zero theme flip or layout jump, then capture an exact-state Chromium CDP screenshot (preserving rendered width/height, scroll offset, dark/light theme) composited 1:1 with your annotations into the chat composer.
- **Live DOM Element Inspector:** Hover and click elements to pin semantic selectors, dimensions, computed styles, and React/Svelte/data-attribute source hints (sensitive fields redacted).
- **Runtime Console Error Capture:** Captures `console.error`, `window.onerror`, and `unhandledrejection` events inside the preview with one-click **Send errors to chat**.
- **Automation Agent Tools:**
  - `dsh_ai_studio_targets` — read-only workspace-scoped targets + studio capabilities for the active session.
  - `dsh_ai_studio_screenshot` — capture a workspace-scoped PNG to a host temp path and return metadata for `read_image`.

## Installation

DSH AI Studio is maintained at **https://github.com/kentaurch/dsh-ai-studio** and is the companion UI-evidence plugin for [Kentaur Flow](https://github.com/kentaurch/kentaur-flow).

### Requirements

- DeepSeek Harness `0.2.2-rc.5` (declared `>=0.2.1-rc.5 <0.3.0`), Node.js `>=22`.
- An initialized DSH profile (for example `web`).
- Chromium available to the DSH host for `dsh_ai_studio_screenshot` capture (install Playwright Chromium or configure `screenshot.chromePath`).

### Standalone installation

```bash
git clone https://github.com/kentaurch/dsh-ai-studio.git
cd dsh-ai-studio

# Initialize/verify the target profile, then add this local checkout
DSH_HOME="$HOME/.dsh" dsh plugin --profile web list
DSH_HOME="$HOME/.dsh" dsh plugin --profile web add link:"$PWD"

# Verify the plugin entry is composed, then restart DSH
DSH_HOME="$HOME/.dsh" dsh --profile web --dump-config | grep dsh-ai-studio
```

### Install together with Kentaur Flow

Kentaur Flow's installer can link this checkout into the same DSH profile and add both the dependency and bundle entry:

```bash
git clone https://github.com/kentaurch/kentaur-flow.git
git clone https://github.com/kentaurch/dsh-ai-studio.git

DSH_HOME="$HOME/.dsh" node ./kentaur-flow/bin/install.mjs \
  --profile web \
  --ai-studio-dir "$(pwd)/dsh-ai-studio"
```

After either installation, restart DSH and confirm `dsh_ai_studio_targets` and `dsh_ai_studio_screenshot` are available in a Designer/Artist session. To remove a standalone link: `DSH_HOME="$HOME/.dsh" dsh plugin --profile web remove dsh-ai-studio`.

## Optional Project Manifest (`.dsh-ai-studio.json`)

Place an optional `.dsh-ai-studio.json` at the root of any project to pin a custom port, initial route, static entry, or label:

```json
{
  "port": 5173,
  "path": "/",
  "entry": "index.html",
  "label": "My App"
}
```

## Operator Deployment Config (`cordis.patch.yml`)

Generic defaults are safe for any DeepSeek Harness user. When running behind an authenticated reverse proxy (such as Caddy) or alongside internal host services, configure host-private overrides in your profile's `cordis.patch.yml`:

```yaml
- id: dsh-ai-studio
  name: dsh-ai-studio
  config:
    proxy:
      allowForwardedHeaders: true
      allowMutations: true          # opt-in writes; keep false for read-only preview
      allowDynamicWorkspacePorts: true
      dynamicPortTtlMs: 900000      # 15-minute sliding TTL for auto-discovered ports
      upstreamOrigin: https://app.example   # optional: Origin/Referer authority for strict Origin-allowlisting apps
      blockedPorts: [2019, 3000, 3001, 8080]
      allowedPorts: [3002, 4173, 5173, 8000, 8085]
    screenshot:
      enabled: true
      timeoutMs: 20000
      forwardCookies: true          # forward only filtered app cookies (never DSH/SSO cookies)
      maxPending: 3                 # queued captures behind the single active Chromium capture
    tools:
      enabled: true
```

### HTTP API (same-origin, connection-admitted)

| Route | Purpose |
|---|---|
| `GET /dsh-ai-studio/api/health` | Version + capabilities (`proxy.allowMutations`, streaming, websocket, screenshot queue/cookie flags) |
| `GET /dsh-ai-studio/api/targets?session=<id>[&refresh=1]` | Workspace-scoped targets (`confidence`, `source`, `needsConfirmation`, `defaultTargetId`) |
| `POST /dsh-ai-studio/api/screenshot` | CDP capture; requires `x-dsh-ai-studio: 1`; supports `kind: port\|workspace` (agent/automation callers) |
| `POST /dsh-ai-studio/preview/<port>/__dshas_screenshot` | Mount-scoped UI capture endpoint; browser sends preview-path app cookies which are filtered (DSH/SSO stripped) before reaching Chromium |
| `POST /dsh-ai-studio/workspace/<sessionId>/__dshas_screenshot` | Mount-scoped UI capture endpoint for static workspace targets |
| `GET /dsh-ai-studio/bridge.js` | Injected preview bridge (URL shim, picker, view-state, error capture) |
| `GET\|HEAD\|… /dsh-ai-studio/preview/<port>/<path>` | Authenticated loopback reverse proxy (mutations only when enabled) |
| `WS /dsh-ai-studio/preview/<port>/__ws__?to=<path>` | WebSocket upgrade proxy for allowed/dynamic workspace ports |
| `GET\|HEAD /dsh-ai-studio/workspace/<sessionId>/<path>` | Confined static workspace file server |

## Compatibility

- DeepSeek Harness `0.2.2-rc.5` (declared `>=0.2.1-rc.5 <0.3.0`), Node `>=22`, zero runtime npm dependencies.
- Preview iframe runs on the DSH origin with `sandbox="allow-scripts allow-forms allow-same-origin allow-downloads allow-modals"` (no top-navigation, no popups). See `SECURITY.md` for the trusted-workspace trust boundary.

## Verification

```bash
npm run check
npm test
```
