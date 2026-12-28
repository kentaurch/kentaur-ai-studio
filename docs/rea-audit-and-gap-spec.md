# REA (`morluto/rea`) audit and Kentaur AI Studio feature-gap spec

Status: **AUDIT + SPEC ONLY — awaiting human approval before any AI Studio expansion code.**
Audit date: 2026-12-28 (UTC). Sources audited:

- Repository metadata/API: <https://api.github.com/repos/morluto/rea>
- Repository tree: <https://api.github.com/repos/morluto/rea/contents>
- README: <https://raw.githubusercontent.com/morluto/rea/main/README.md>
- Project site / docs linked from README: <https://rea.tools/get-started/>, <https://rea.tools/guides/>

No REA code was vendored, installed, executed, or added as a dependency during this audit. Live
REA provider execution (Hopper/Ghidra/IDA/Kuna/Frida/GDB/Rizin) and all MCP tool calls were **not
run** on this VPS and remain **`NOT VERIFIED`**.

## 1. Audit findings (observed from upstream metadata and README)

| Item | Observation | Evidence status |
|---|---|---|
| Identity | **REA: Reverse Engineer Anything** (“See a feature you like. Understand how it works, down to the binary level.”) — helps a coding agent inspect an app/game/website/binary and explain/re-implement behavior with evidence. | Observed in upstream README (2026-12-28) |
| License | MIT (`LICENSE`, `license.spdx_id: MIT`); README notes third-party dependencies/notices and commercial tools (Hopper, IDA, JEB) retain their own licenses; users must legally own/be authorized for commercial tools and targets. | Observed |
| Language/size/activity | TypeScript repository; GitHub API reports default `main`, public, non-archived, `size` 456,653 KB, created 2026-04-14, pushed 2026-12-28; README is multilingual and links a large docs site/showcases. Star/fork counters observed in API (513,879 stars / 121,795 forks) are unusually high; treat as **unverified third-party counters**, not a quality/security signal. | Metadata observed; counters NOT independently validated |
| Distribution | `npx rea-agents setup` / `rea-agents` npm package; `install.sh`; Nix flake; supported-agent setup and manual MCP registration documented at rea.tools. Setup backs up existing config and may offer to install Hopper after asking. | Observed in README; actual npm/Nix install NOT VERIFIED here |
| Product surfaces | MCP server, CLI (`npx -y rea-agents@latest analyze-... --json`), agent skills/prompts, CLI Evidence/session snapshots, practice/RL environments, plugin manifests (`.claude-plugin`, `.codex-plugin`, `.cursor-plugin`, `.agents`). | Observed in repo tree/README; runtime behavior NOT VERIFIED |
| Analysis coverage | Native binaries, JavaScript/Electron apps, websites, .NET assemblies, Android apps, firmware, recorded runtime/network activity; runtime memory via Frida or GDB/Rizin on Linux; deep native provider selection. | Claimed by upstream README; coverage NOT independently verified |
| MCP contract | README links `docs/reference/mcp-contracts.md` (tool results, sessions, guided investigations) and generated tool catalog. We did not fetch every contract page; exact tool schemas are **NOT VERIFIED** for implementation. | Partially observed |
| Security/legal posture | Dedicated `SECURITY.md` and `DISCLAIMER.md`; README states use is for lawful research, education, interoperability, preservation, and analysis of software the user owns/is authorized to examine; warns against cracked tools/unauthorized use. | Observed |
| Not a UI studio | README shows no live preview iframe/DOM inspector/WYSIWYG screenshot annotation/local preview UI; REA is an analysis tool/evidence protocol with MCP/CLI/skills, not a Kentaur AI Studio clone. | Observed from surfaces; no UI preview mentioned |

### Audit conclusion

REA and Kentaur AI Studio are **complementary, not duplicates**:

- **Kentaur AI Studio** owns workspace-scoped live app preview, isolated preview origin, DOM
  inspection, WYSIWYG screenshot annotation, screenshot evidence capture, target discovery and a
  local UI/MCP bridge for Designers/QA.
- **REA** owns deep behavioral/binary/web-app reverse engineering with structured evidence,
  provider-backed native decompilation, CLI Evidence sessions, and agent skills/MCP tools.

Integration should therefore be **optional, evidence-reference based, and opt-in** — not a fork or
embedded copy of REA.

## 2. Feature-gap matrix

| Capability | Kentaur AI Studio (current) | REA (upstream, per README/tree) | Gap / opportunity for AI Studio |
|---|---|---|---|
| Workspace-scoped live preview + isolated preview origin | Yes (verified offline tests) | Not offered | Keep AI Studio as preview owner |
| DOM inspector + WYSIWYG annotation + PNG evidence retention | Yes (native DSH plugin) | No product UI; emits analysis evidence via MCP/CLI | No change required |
| Target discovery (manifest/process/port/static) | Yes | Target passed explicitly to analysis commands | Optional: pass confirmed AI Studio target path/URL/recording into REA when authorized |
| MCP stdio server | Yes (`kentaur_ai_studio_targets`, `kentaur_ai_studio_screenshot`) | Yes (REA MCP server with many tools; exact schemas NOT VERIFIED) | Optional integration panel/config to launch/connect REA MCP under explicit opt-in |
| Local UI | Yes (simple preview/screenshot UI) | No preview UI observed | Could add read-only evidence viewer tab later (approval gate) |
| Agent skills / plugin manifests | Native DSH plugin + MCP config; no generic skill bundle in this repo | Skills/plugin manifests for multiple agents | Possible: ship a documented optional REA skill/example config, not copy REA code |
| CLI analysis | No general CLI analyze commands | Yes (`rea-agents analyze-*` etc.) | Thin command wrapper/tool adapter could invoke only allowlisted REA CLI commands with explicit opt-in |
| Evidence/session model | Captures PNGs in retention store; no analysis-evidence sessions | Evidence/snapshots/sessions per README | Possible: index attached REA evidence paths/tool results in AI Studio with provenance and `NOT VERIFIED` labels |
| Binary/native/Android/firmware/recording analysis | No | Yes (provider dependent, external tools) | Integrate by reference only; do not bundle providers or bypass license checks |
| JavaScript/Electron/website behavior tracing | Limited to live DOM/preview + screenshots | Yes (per README) | Potential high-value optional workflow for Designer/Pentester agents |
| Runtime memory/debugging (Frida/GDB/Rizin) | No | Yes (Linux/provider-dependent) | Keep out of default scope; require explicit human authorization + sandbox policy |
| Provider installation (Hopper/Ghidra/IDA/JEB/Kuna) | N/A | REA setup may offer Hopper install after asking | AI Studio must never auto-install/automate licensed provider tools; explicit human approval required |
| Security boundary | Loopback-only previews, origin isolation, cookie filtering, CDP target-origin lock, no network egress in capture | Local analysis processes may spawn native tools/debuggers and read target files | Must remain opt-in, workspace/allowlist-scoped, bounded output, no secret logging, separate process |
| Legal/authorization gate | N/A | README requires ownership/authorization | AI Studio must surface an explicit authorized-use confirmation before enabling REA actions |

## 3. Proposed feature spec for approval (do not implement yet)

### Recommendation

**Phase 1 `[RECOMMENDED]`:** Documentation + optional external MCP/CLI integration only.

- Add opt-in config `integrations.rea` (default disabled):
  ```yaml
  integrations:
    rea:
      enabled: false            # explicit opt-in only
      mode: mcp                 # mcp | cli
      command: rea-agents       # allowlisted executable path/name
      args: []
      allowedTools: []          # explicit REA tool allowlist; empty = read-only discovery only
      workspaceOnly: true
      maxOutputChars: 32000
  ```
- AI Studio does not embed REA source, does not auto-run `npx rea-agents setup`, does not install
  Hopper/IDA/Ghidra/JEB/Kuna/Frida, and does not bypass license checks.
- Only expose integration when `enabled: true` **and** the human confirms authorized-use scope
  for the exact workspace/target. Startup fails closed otherwise.
- Register REA as a separate MCP server in harness configs using documented manual registration;
  forward no DSH/studio cookies, tokens or env secrets. Log only redacted, bounded summaries.
- Add an evidence handoff contract: REA findings may be attached as evidence references
  (`source: "rea"`, command/tool name, target, timestamps, provider limits, raw evidence path)
  inside the AI Studio capture/evidence folder with `0600` files and bounded retention.
- Mark all unexecuted provider/tool checks `NOT VERIFIED`; require explicit tool allowlist before
  any mutating/analysis tool beyond discovery; never automatically execute native providers.

### Phase 2 (only after Phase 1 approval + evidence): optional CLI adapter

- Provide a thin allowlisted CLI runner for documented REA commands (e.g. JavaScript application
  analysis) with:
  - strict `workspaceOnly` path confinement (`realpath`, symlink refusal, no `..`);
  - fixed command templates + argument validation (no shell interpolation; spawn argv only);
  - timeout/output bounds, exit-code reporting, no secret-shaped output retention;
  - evidence JSON import into AI Studio evidence store as references, not executable replay;
  - explicit per-run human approval card showing target, command, provider tools that may run.

### Phase 3 (not recommended now): deeper UI/analysis integration

- Only if REA publishes stable versioned MCP contracts: optional read-only evidence viewer in AI
  Studio UI, provider readiness display (licensed tools detected, never auto-installed), and
  Designer/Pentester workflow prompts. No vendoring or re-licensing of REA code; respect MIT
  notices and third-party licenses.

### Security acceptance criteria for any future phase

1. Disabled by default; enabling requires explicit config + human authorized-use confirmation.
2. No network egress added to screenshot capture/CDP target-origin lock.
3. No secret/cookie/env forwarding to REA; outputs redacted and bounded (`maxOutputChars`).
4. Commands resolved from allowlist, no shell interpolation, loopback/workspace confinement.
5. No auto-install of REA or commercial providers; missing provider = clear `BLOCKED`/`NOT VERIFIED`.
6. Provider/tool failures and unverified evidence are labeled honestly in UI/reports.
7. Tests cover disabled-by-default, authorize-required, path escape refusal, output bounds, secret
   redaction, timeout/process cleanup, and no-network guarantee.
8. README/SECURITY documents legal/authorization responsibilities and third-party licenses.

### Open questions requiring human approval

1. Approve Phase 1 documentation + opt-in config/evidence-reference contract, or keep REA fully
   external with docs only?
2. Should Pentester (`cybersecurity`) or Designer be the primary consumer of optional REA
   evidence, or both with separate allowlists?
3. Which REA modes may be enabled first: JavaScript/Electron/website analysis only, or broader
   native/Android/firmware/recordings?
4. Confirm whether REA may remain an external npm/Nix-installed dependency (`rea-agents`) or must
   be pinned/vendored by hash; this spec recommends external, human-installed, never auto-installed.
5. Confirm no AI Studio binary expansion or MCP schema work proceeds until this spec is approved.

**No AI Studio feature expansion beyond this audit/spec has been coded.** The only implemented AI
Studio change in this round is checksum-verified cached Chromium provisioning for existing
screenshot capture.
