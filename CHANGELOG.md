# Changelog

## Unreleased — 2026-12-28 security and quality remediation

### Added
- **Checksum-verified cached Chromium provisioning:** `scripts/install-chromium.mjs` downloads Chrome for Testing `chrome-headless-shell`/`chrome` into a user cache outside the repo, verifies archive SHA-256 against official `SHA256SUMS` (or explicit/manifest hash), rejects checksum mismatches and non-HTTPS remote URLs, records and re-verifies the extracted binary hash, and resolves explicit path override (`screenshot.chromePath` / `KENTAUR_AI_STUDIO_CHROME_PATH`) > verified cache > system browser > legacy Playwright cache. No browser binary is vendored.
- **REA audit + spec gate:** [`docs/rea-audit-and-gap-spec.md`](docs/rea-audit-and-gap-spec.md) audits `morluto/rea` and proposes an opt-in external MCP/CLI integration spec; no AI Studio expansion code was added pending approval.

### Security
- **Isolated preview origin:** previewed apps are served from a separate hostname origin (`<id>.localhost` or configured wildcard preview domain) at `/`; same-origin path-mounted previews and URL rewriting were removed. HTML/JS/CSS bytes are unchanged except for one injected bridge `<script>` tag. WebSocket/HMR upgrades require the exact preview Origin; the preview listener binds loopback and only serves registered random preview Hosts.
- **Strict access control and cookies:** `POST /kentaur-ai-studio/api/preview` creates TTL/LRU-bounded preview sessions; DSH/SSO cookies and `Authorization` are stripped; upstream `Set-Cookie` loses `Domain` and defaults to host-only `SameSite=Lax`. The bridge and parent client validate both `event.origin` and `event.source` on every postMessage.
- **Screenshot hardening and retention:** `--no-sandbox` is emitted only when explicitly opted in (`screenshot.allowNoSandbox` / `KENTAUR_AI_STUDIO_ALLOW_NO_SANDBOX=1`); saved capture PNGs live in a `0700` directory with `0600` files and count/age retention pruning.
- **Browser isolation test** (`test/browser-isolation.test.mjs`, skips only when Chromium is absent) proves preview scripts cannot access parent/studio state while bridge inspect and screenshots still work.

### Changed
- **Version from `package.json`:** host/MCP/core read the package version instead of hardcoding it.
- **Modular client source:** `client.js` is generated from seven readable parts under `client-src/` (`npm run build:client`, freshness checked by `npm run check`).
- **Lint/typecheck:** dependency-free `npm run lint` and `npm run typecheck` (syntax, safety hygiene, import/export contract, package target checks); GitHub Actions CI runs them on Node 22/24.
- **Docs:** README/SECURITY updated for isolated preview origins, root serving, cookie separation, preview config and new routes.


## 0.5.0 — 2026-12-22

Kentaur AI Studio rebrand, harness-agnostic core, and toolbar/design refresh.

### Added
- **Harness-agnostic MCP stdio server** (`bin/kentaur-ai-studio-mcp.mjs`, `core/local-studio.mjs`) exposing workspace-scoped `kentaur_ai_studio_targets` and `kentaur_ai_studio_screenshot` to any MCP-capable GUI harness, with optional `--ui` local preview.
- **Standalone local web UI** (`bin/kentaur-ai-studio-ui.mjs`, `ui/index.html`) bound to loopback only: target selector, Desktop/Tablet/Mobile viewport frames, route input, screenshot capture and preview.
- **Verified harness guides** for all 20 GUI-capable harnesses (`docs/harnesses.md`) plus generic stdio config (`configs/mcp-stdio.example.json`).
- Core test suite (`test/core.test.mjs`) covering local UI routes, MCP stdio tools, same-origin screenshot guards and workspace confinement.

### Changed
- **Renamed package and public surface:** `dsh-ai-studio` → `kentaur-ai-studio`, `dsh_ai_studio_*` tools → `kentaur_ai_studio_*`, `/dsh-ai-studio/*` routes → `/kentaur-ai-studio/*`, `x-dsh-ai-studio` → `x-kentaur-ai-studio`, temp capture header `x-dsh-capture-token` → `x-kentaur-capture-token`, manifest `.kentaur-ai-studio.json`, capture folder `kentaur-ai-studio-captures`.
- **Package layout:** new `core/`, `ui/`, `bin/`, `configs/`, and `docs/` directories; package exports `./local-studio`, `./ui`, and `./mcp-server`; CLI bins `kentaur-ai-studio-mcp` and `kentaur-ai-studio-ui`.
- **Empty-state layout and toolbar/design refresh.**
- **Empty-state card redesign:** new heading `No app running in {workspace}`; removed duplicate workspace badge and footer status line; centered max-width 560px card with 32px padding (20px narrow) and 24px group spacing on the 8px scale.
- **Local port form:** visible `Local port` label, placeholder `5173`, digits-only 1–65535 validation, Enter-to-connect, inline error messages, and visible `Connecting…` loading state (card stays visible while the preview loads in the background). Stacks input above Connect at narrow widths.
- **Single primary action:** `Connect` is the only primary button in the empty card; workspace refresh is now a quiet `Check again` text button and the duplicate far-right toolbar refresh button was removed (`Reload preview` remains distinct).
- **Actionable empty-state steps:** three left-aligned rows (`Start a dev server`, `Add index.html`, `Add .kentaur-ai-studio.json`) replace the dense paragraph; removed `Unrelated projects are kept hidden.`
- **Toolbar polish:** icon-only brand mark (full name/vendor in tooltip), disabled/dimmed viewport controls until connected, subtle raised active viewport state (no solid white fill), tooltips such as `Desktop 1440px`, runtime error counter hidden at zero with count tooltip/aria + list toggle when non-zero, workspace selector shows just the workspace name when no app is running.
- **Responsive toolbar:** viewport buttons collapse into one dropdown at ≤640px; toolbar wraps the address row at ≤460px; no horizontal scroll or overlap at 1340/900/600/400px.
- **Composer:** disabled with placeholder `Connect an app to describe changes` when no app is connected; restores the normal placeholder/behavior once connected; Send to chat stays disabled until an app and content are available.
- **Host tab title:** marked the DSH right-sidebar `Kentaur AI Studio` tab through a scoped MutationObserver/style hook so its full title displays when there is room and the close button does not overlap it.
- **Accessibility:** visible high-contrast focus rings on buttons/inputs/selects/textareas, placeholder and muted text colors raised to ≥4.5:1, input borders/focus rings ≥3:1, accessible names and tooltips added to every icon/text button, `aria-invalid`/`aria-describedby`/`role="alert"` on the port form, `aria-expanded` on the error drawer toggle, and a visually hidden live status region.

## 0.4.0 — 2026-12-22

Automation-ready release focused on real-app preview fidelity, safe mutations, and agent tooling.

### Added
- **Streaming preview responses:** non-document responses (SSE, NDJSON, files, binary) stream through the proxy immediately instead of buffering until completion; oversized streams still fail closed.
- **WebSocket / HMR proxy:** authenticated same-origin WebSocket upgrades terminate at `/kentaur-ai-studio/preview/<port>/__ws__?to=<path>` and tunnel to the validated loopback port; routes are registered for statically allowed and TTL-validated dynamic workspace ports.
- **Early URL shim in the preview bridge:** patches `fetch`, `XMLHttpRequest`, `EventSource`, `WebSocket`, History API, and dynamic anchors so root-absolute runtime URLs stay inside the preview mount. Injected into `<head>` before application scripts run.
- **Asset rewriting for path-mounted previews:** HTML attributes (quoted + unquoted), `srcset`, inline styles, meta-refresh, CSS `url(/...)` / `@import`, and JS module/worker import specifiers are rewritten through the mount; `_kas` cache-buster query params are stripped before reaching the app.
- **Controlled mutations:** when `proxy.allowMutations: true`, `POST`/`PUT`/`PATCH`/`DELETE` are allowed with same-origin `Origin` / `Sec-Fetch-Site` evidence; upstream `Origin`/`Referer` are rewritten to the loopback target. Defaults remain read-only.
- **Opt-in app-cookie forwarding for screenshots:** `screenshot.forwardCookies: true` forwards only filtered app cookies (never DSH/SSO cookies) to the validated capture origin so authenticated pages capture correctly. The UI posts capture requests under the preview mount (`/preview/<port>/__kas_screenshot`) so the browser includes path-scoped app session cookies; the public `/api/screenshot` route remains for automation/agent tools.
- **Bounded screenshot queue:** up to `screenshot.maxPending` waiters (default 3) are queued behind the single Chromium capture, with `Retry-After` on overflow instead of immediate `429`.
- **Automation tool `kentaur_ai_studio_screenshot`:** captures a workspace-scoped PNG and returns its host path + metadata for `read_image` inspection by agents. `kentaur_ai_studio_targets` now also reports capabilities.
- **Client UX:** read-only badge driven by `/api/health`, Open-in-new-tab action, candidate confirmation list for heuristic matches, 5-second auto-refresh polling while visible, manual refresh cache bypass, iframe sandboxing (`allow-scripts allow-forms allow-same-origin allow-downloads allow-modals`).
- **Discovery hardening:** TTL-bound dynamic port registry (default 15 min sliding), 10-second target-resolution cache with in-flight de-duplication (manual refresh bypasses it), HTTP probing limited to confirmed/hinted/static ports, IPv6 `[::]` listener parsing, and heuristic candidates (`confidence: medium`) are never auto-selected.
- New unit/integration tests for streaming, mutations, asset rewrites, WebSocket upgrades, TTL registry, capture limiter, and cookie-forwarded screenshot capture (12 tests total).

### Security
- Cross-site and origin-less preview mutations are rejected even when mutations are enabled.
- Dynamic port authorisations expire unless refreshed by active use.
- Iframe cannot navigate the top window or open popups from previewed content; Open-in-new-tab remains an explicit user action.

## 0.3.0 — 2026-11-28

- Initial public `kentaur-ai-studio` release (renamed from `dsh-live-app-studio` v0.2.0).
- Strict workspace-scoped target discovery (manifest, process ownership, redirect-followed title/health, static `index.html` fallback, empty state).
- Security hardening S1–S6 (port policy, cookie stripping/scoping, redirect hygiene, workspace path confinement, sessionId validation, Chromium env/SSRF/concurrency controls).
- Kentaur AI Studio branding, Smart Whale icon, locale metadata, WYSIWYG overlay annotation, DOM inspector, runtime error capture, and read-only `kentaur_ai_studio_targets` agent tool.
