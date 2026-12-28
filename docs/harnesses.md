# Kentaur AI Studio — install guides for GUI-capable harnesses

Kentaur AI Studio is verified in two forms:

1. **Native DSH plugin** — the full sidebar preview, annotation, DOM inspector,
   console capture, and `kentaur_ai_studio_targets` / `kentaur_ai_studio_screenshot`
   tools for DeepSeek Harness.
2. **Harness-agnostic core** — a local UI and an MCP stdio server exposing the same
   workspace-scoped target discovery and screenshot tools to any MCP-capable
   GUI harness (`kentaur_ai_studio_targets`, `kentaur_ai_studio_screenshot`).

The tables below cover the GUI-capable harness list. Commands and config locations
were checked against the linked official documentation in December 2026; commands
you do not need for your surface are omitted. “MCP local stdio” means the harness
can launch `bin/kentaur-ai-studio-mcp.mjs` directly. “Remote MCP only” means a local
stdio process cannot be connected by that hosted product.

Before configuring any harness, clone and verify the package:

```bash
git clone https://github.com/kentaurch/kentaur-ai-studio.git
cd kentaur-ai-studio
npm run check
npm test
# Absolute paths for the snippets below:
export KAS_DIR="$(pwd)"
export KAS_WORKSPACE="/absolute/path/to/your/app/workspace"
```

In config files, replace the placeholders with those absolute values. MCP clients
do not expand `$KAS_DIR` inside JSON `command`/`args` arrays unless the client
documents interpolation.

## Summary

| # | Harness | Surface | Official install (verified) | MCP support | Details |
|---|---|---|---|---|---|
| 1 | Goose | GUI + CLI | Desktop download or `curl -fsSL https://github.com/aaif-goose/goose/releases/download/stable/download_cli.sh \| bash` | Local stdio | [Goose](#1-goose) |
| 2 | OpenCode | GUI + CLI | `curl -fsSL https://opencode.ai/v2/install \| bash`; Desktop `brew install --cask opencode-desktop` | Local stdio | [OpenCode](#2-opencode) |
| 3 | Codex | GUI + CLI | `curl -fsSL https://chatgpt.com/codex/install.sh \| sh` or `npm install -g @openai/codex` | Local stdio | [Codex](#3-codex) |
| 4 | Claude Code | GUI + CLI | `curl -fsSL https://claude.ai/install.sh \| bash` | Local stdio | [Claude Code](#4-claude-code) |
| 5 | Hermes Agent | GUI + CLI/Web | `curl -fsSL https://hermesagent.com/install.sh \| bash` | Local stdio | [Hermes Agent](#5-hermes-agent) |
| 6 | Cline | GUI + CLI | VS Code/JetBrains extension; `npm i -g cline` | Local stdio | [Cline](#6-cline) |
| 7 | Qwen Code | GUI + CLI | `npm install -g @qwen-code/qwen-code@latest` or standalone script | Local stdio | [Qwen Code](#7-qwen-code) |
| 8 | OpenHands | GUI + CLI | `npm install -g @openhands/agent-canvas` or Docker image | Local stdio via Agent Canvas UI | [OpenHands](#8-openhands) |
| 9 | ZCode | GUI (desktop) | Download installers from https://zcode.z.ai/ | Local stdio | [ZCode](#9-zcode) |
| 10 | Warp | GUI + CLI | Warp app download; Agent CLI `curl -fsSL https://app.warp.dev/download/agent-cli \| bash` | Local stdio | [Warp](#10-warp) |
| 11 | Kilo Code | GUI + CLI | VS Code/JetBrains extension; `npm install -g @kilocode/cli` | Local stdio | [Kilo Code](#11-kilo-code) |
| 12 | Antigravity | GUI + CLI | App download; CLI `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | Local stdio | [Antigravity](#12-antigravity) |
| 13 | Grok Build | GUI + CLI | Desktop download; CLI `curl -fsSL https://x.ai/cli/unified/install.sh \| bash` | Local stdio | [Grok Build](#13-grok-build) |
| 14 | Kiro | GUI + CLI | IDE download; CLI `curl -fsSL https://cli.kiro.dev/install \| bash` | Local stdio | [Kiro](#14-kiro) |
| 15 | Trae | GUI | Download from https://www.trae.ai/ | Local stdio via MCP settings | [Trae](#15-trae) |
| 16 | Qoder | GUI + CLI | `curl -fsSL https://qoder.com/install \| bash` or IDE download | Local stdio | [Qoder](#16-qoder) |
| 17 | OpenClaw | GUI/Web + CLI | `curl -fsSL https://openclaw.ai/install.sh \| bash` or `npm install -g openclaw@latest --allow-scripts=openclaw` | Local stdio | [OpenClaw](#17-openclaw) |
| 18 | Kimi Code | Web/TUI + CLI | `curl -fsSL https://code.kimi.com/kimi-code/install.sh \| bash` or `npm install -g @moonshot-ai/kimi-code` | Local stdio via `/mcp-config` | [Kimi Code](#18-kimi-code) |
| 19 | Devin | GUI + CLI | `curl -fsSL https://cli.devin.ai/install.sh \| bash` or `npm install -g devin` | Local stdio | [Devin](#19-devin) |
| 20 | Replit Agent | GUI/Web | Use https://replit.com (no local install) | Remote HTTPS MCP only; no local stdio | [Replit Agent](#20-replit-agent) |

---

## 1. Goose

Official docs: [Install](https://goose-docs.ai/docs/getting-started/installation) · [Using Extensions](https://goose-docs.ai/docs/getting-started/using-extensions)

```bash
# CLI (the repo is now aaif-goose/goose)
curl -fsSL https://github.com/aaif-goose/goose/releases/download/stable/download_cli.sh | bash
# Or download the desktop app from the installation page above.
```

Config (`~/.config/goose/config.yaml`):

```yaml
extensions:
  kentaur-ai-studio:
    name: Kentaur AI Studio
    cmd: node
    args:
      - /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs
      - --workspace
      - /absolute/path/to/your/app/workspace
    enabled: true
    type: stdio
    timeout: 300
```

One-off CLI session: `goose session --with-extension "node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace"`.

## 2. OpenCode

Official docs: [Install](https://opencode.ai/docs/) · [MCP servers](https://opencode.ai/docs/mcp-servers/)

```bash
curl -fsSL https://opencode.ai/v2/install | bash
# Desktop app: brew install --cask opencode-desktop
opencode mcp add kentaur-ai-studio -- node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
```

Or `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "kentaur-ai-studio": {
        "type": "local",
        "command": ["node", "/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
      }
    }
  }
}
```

## 3. Codex

Official docs: [Codex CLI](https://github.com/openai/codex) · [MCP](https://developers.openai.com/codex/mcp/)

```bash
curl -fsSL https://chatgpt.com/codex/install.sh | sh
# or npm install -g @openai/codex
# Windows: powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"
```

`~/.codex/config.toml` (also shared by the ChatGPT desktop app and Codex IDE extension):

```toml
[mcp_servers.kentaur-ai-studio]
command = "node"
args = ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
startup_timeout_sec = 20
```

## 4. Claude Code

Official docs: [Setup](https://code.claude.com/docs/en/setup) · [MCP](https://code.claude.com/docs/en/mcp)

```bash
curl -fsSL https://claude.ai/install.sh | bash
claude mcp add --transport stdio kentaur-ai-studio -- node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
claude mcp list
```

## 5. Hermes Agent

Official docs: [Installation](https://hermesagent.com/docs/getting-started/installation) · [MCP](https://hermesagent.com/docs/user-guide/features/mcp)

```bash
curl -fsSL https://hermesagent.com/install.sh | bash
hermes mcp add kentaur-ai-studio --command node --args /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
```

Or `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  kentaur-ai-studio:
    command: "node"
    args: ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
```

## 6. Cline

Official docs: [Install](https://github.com/cline/cline) · [MCP](https://docs.cline.bot/mcp/configuring-mcp-servers)

```bash
npm i -g cline
cline mcp add kentaur-ai-studio --yes -- node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
```

VS Code / JetBrains extension: install Cline from the marketplace, open **MCP Servers → Configure → Configure MCP Servers**, and add under `mcpServers`:

```json
{
  "mcpServers": {
    "kentaur-ai-studio": {
      "command": "node",
      "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
    }
  }
}
```

## 7. Qwen Code

Official docs: [Install](https://github.com/QwenLM/qwen-code) · [MCP](https://qwenlm.github.io/qwen-code-docs/en/users/features/mcp/)

```bash
npm install -g @qwen-code/qwen-code@latest
# Standalone script from the README:
# curl -fsSL https://qwen-code-assets.oss-cn-hangzhou.aliyuncs.com/installation/install-qwen-standalone.sh | bash
qwen mcp add kentaur-ai-studio node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
```

Or `~/.qwen/settings.json` / `.qwen/settings.json`:

```json
{
  "mcpServers": {
    "kentaur-ai-studio": {
      "command": "node",
      "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"],
      "timeout": 30000
    }
  }
}
```

## 8. OpenHands

Official docs: [OpenHands](https://github.com/OpenHands/OpenHands) · [MCP](https://docs.openhands.dev/openhands/usage/mcp)

```bash
npm install -g @openhands/agent-canvas
agent-canvas
# Or Docker: ghcr.io/openhands/agent-canvas (see the README quickstart; the tag changes with releases)
```

In Agent Canvas open **Customize → MCP Servers → Add custom server**, choose **STDIO**, set **Name** `kentaur-ai-studio`, **Command** `node`, and **Command Arguments** (one per line): `/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs`, `--workspace`, `/absolute/path/to/your/app/workspace`. Save; new conversations use it.

## 9. ZCode

Official docs: [Download/Install](https://zcode.z.ai/en/docs/install) · [MCP](https://zcode.z.ai/en/docs/mcp-services)

Download the desktop installer for your OS from https://zcode.z.ai/ (macOS `.dmg`, Windows `.exe`, Linux `.deb`/`.rpm`/`.AppImage`).

In **Settings → MCP Servers → New**, choose stdio and enter command `node` and arguments, or edit `~/.zcode/cli/config.json` (`mcp.servers`):

```json
{
  "mcp": {
    "servers": {
      "kentaur-ai-studio": {
        "command": "node",
        "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"],
        "env": {}
      }
    }
  }
}
```

Workspace-scoped servers in `.zcode/config.json` require clicking **Trust** before connecting.

## 10. Warp

Official docs: [Warp quickstart](https://docs.warp.dev/getting-started/quickstart) · [Warp Agent CLI](https://docs.warp.dev/agents/cli/quickstart/) · [CLI configuration/MCP](https://docs.warp.dev/agents/cli/configuration/)

```bash
# Warp app: download from https://www.warp.dev/download (or brew install --cask warp)
# Warp Agent CLI:
curl -fsSL https://app.warp.dev/download/agent-cli | bash
# or brew install --cask warp-agent-cli
```

Warp Agent CLI reads its own `mcpServers` JSON from `~/.warp_cli/.mcp.json` (macOS) or `~/.config/warp-terminal/cli/.mcp.json` (Linux, respects `$XDG_CONFIG_HOME`):

```json
{
  "mcpServers": {
    "kentaur-ai-studio": {
      "command": "node",
      "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
    }
  }
}
```

In the Warp app, add the same local MCP server through Warp Drive → MCP servers. Restart or run `/mcp` in the Agent CLI to connect.

## 11. Kilo Code

Official docs: [Kilo Code](https://github.com/Kilo-Org/kilocode) · [MCP in Kilo](https://kilocode.ai/docs/features/mcp/using-mcp-in-kilo-code)

```bash
# VS Code / JetBrains: install the Kilo Code extension from the marketplace.
# CLI:
npm install -g @kilocode/cli
# or curl -fsSL https://kilo.ai/cli/install | bash
```

Global `~/.config/kilo/kilo.jsonc` or project `kilo.jsonc` / `.kilo/kilo.jsonc`:

```json
{
  "mcp": {
    "kentaur-ai-studio": {
      "type": "local",
      "command": ["node", "/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"],
      "enabled": true,
      "timeout": 30000
    }
  }
}
```

VS Code extension: **Settings → Agent Behaviour → MCP Servers**.

## 12. Antigravity

Official docs: [Get started](https://antigravity.google/docs/getting-started/) · [MCP](https://antigravity.google/docs/mcp/)

```bash
# Antigravity App: download from https://antigravity.google/download/
# Antigravity CLI (`agy`):
curl -fsSL https://antigravity.google/cli/install.sh | bash
agy --version
```

`agy mcp add` (writes `~/.gemini/config/mcp_config.json`):

```bash
agy mcp add kentaur-ai-studio -- node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
```

Or config (`~/.gemini/config/mcp_config.json` for App/IDE/CLI, or workspace `.agents/mcp_config.json`):

```json
{
  "mcpServers": {
    "kentaur-ai-studio": {
      "command": "node",
      "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
    }
  }
}
```

## 13. Grok Build

Official docs: [Install](https://docs.grok.com/build/agents-window/help/getting-started/install) · [TUI MCP](https://docs.grok.com/build/features/mcp-servers) · [Agents Window MCP](https://docs.grok.com/build/agents-window/mcp)

```bash
# Terminal UI (`grok`):
curl -fsSL https://x.ai/cli/unified/install.sh | bash
grok mcp add kentaur-ai-studio -- node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
# Agents Window desktop app: download from https://cursor.com/download
```

Terminal UI config `~/.grok/config.toml`:

```toml
[mcp_servers.kentaur-ai-studio]
command = "node"
args = ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
```

Agents Window / shared compatibility config `~/.cursor/mcp.json` or project `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "kentaur-ai-studio": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
    }
  }
}
```

## 14. Kiro

Official docs: [Install](https://kiro.dev/docs/getting-started/installation/) · [MCP](https://kiro.dev/docs/mcp/)

```bash
# Kiro IDE: download from https://kiro.dev/downloads/
# Kiro CLI:
curl -fsSL https://cli.kiro.dev/install | bash
# or macOS: brew install --cask kiro-cli
```

Edit `~/.kiro/settings/mcp.json` (global) or `.kiro/settings/mcp.json` (workspace):

```json
{
  "mcpServers": {
    "kentaur-ai-studio": {
      "command": "node",
      "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
    }
  }
}
```

CLI alternative: `kiro-cli mcp add --name kentaur-ai-studio --scope global --command node --args /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace`.

## 15. Trae

Official docs: [TRAE](https://www.trae.ai/) · [MCP overview](https://docs.trae.ai/ide/model-context-protocol)

Download and install TRAE from https://www.trae.ai/. TRAE documents stdio, SSE, and Streamable HTTP MCP servers. In TRAE’s MCP Servers settings, add a local **stdio** server named `kentaur-ai-studio` with command `node` and arguments `/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs`, `--workspace`, `/absolute/path/to/your/app/workspace`. TRAE’s docs do not publish a stable JSON config path, so configure it through the MCP Servers UI.

## 16. Qoder

Official docs: [CLI install](https://docs.qoder.com/cli/installation) · [CLI MCP](https://docs.qoder.com/cli/mcp-servers) · [IDE/Desktop](https://qoder.com/download)

```bash
# Qoder CLI:
curl -fsSL https://qoder.com/install | bash
qoder mcp add kentaur-ai-studio -- node /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace
# Desktop/IDE: download from https://qoder.com/download and add the same stdio server in MCP settings.
```

Stored in `~/.qoder/settings.json` (user scope), `${project}/.qoder/settings.local.json` (local), or `${project}/.mcp.json` (project). Use `qoder mcp list` / `/mcp reload`.

## 17. OpenClaw

Official docs: [OpenClaw](https://github.com/openclaw/openclaw) · [MCP registry](https://docs.openclaw.ai/cli/mcp/registry)

```bash
curl -fsSL https://openclaw.ai/install.sh | bash
# or npm install -g openclaw@latest --allow-scripts=openclaw
openclaw mcp add kentaur-ai-studio --command node --arg /absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --env KENTAUR_AI_STUDIO_WORKSPACE=/absolute/path/to/your/app/workspace --cwd /absolute/path/to/your/app/workspace
openclaw mcp probe kentaur-ai-studio
```

The MCP server uses `KENTAUR_AI_STUDIO_WORKSPACE` when `--workspace` is not passed.

## 18. Kimi Code

Official docs: [Getting started](https://moonshotai.github.io/kimi-code/en/guides/getting-started.html) · [MCP](https://moonshotai.github.io/kimi-code/en/customization/mcp.html)

```bash
curl -fsSL https://code.kimi.com/kimi-code/install.sh | bash
# or npm install -g @moonshot-ai/kimi-code
kimi
```

Inside Kimi Code run `/mcp-config` and add a local stdio server named `kentaur-ai-studio` with command `node` and arguments `/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs --workspace /absolute/path/to/your/app/workspace` (follow the official MCP page for the current prompt flow).

## 19. Devin

Official docs: [Devin CLI](https://github.com/CognitionAI/devin-cli) · [MCP](https://docs.devin.ai/cli/extensibility/mcp/overview)

```bash
curl -fsSL https://cli.devin.ai/install.sh | bash
# or npm install -g devin
```

Project `.devin/mcp_config.local.json` (gitignored, or `.devin/mcp_config.json` for shared non-secret config):

```json
{
  "mcpServers": {
    "kentaur-ai-studio": {
      "command": "node",
      "args": ["/absolute/path/to/kentaur-ai-studio/bin/kentaur-ai-studio-mcp.mjs", "--workspace", "/absolute/path/to/your/app/workspace"]
    }
  }
}
```

The Devin web app is available at https://app.devin.ai; for local projects use Devin CLI for the local stdio MCP server above.

## 20. Replit Agent

Official docs: [Replit](https://docs.replit.com/) · [MCP](https://docs.replit.com/features/mcp/overview)

Replit Agent runs in the browser/Replit workspace at https://replit.com (no local CLI install). Replit connects to hosted MCP servers over HTTPS (`baseUrl` in its install links); it does not launch a local stdio process. Therefore:

- Use the standalone local UI on your machine (`kentaur-ai-studio-ui --workspace ...`) for preview/screenshot evidence.
- Use a remote HTTPS MCP endpoint only if you host one yourself; Kentaur AI Studio ships no hosted remote endpoint.
- Portable role/skill files can still be uploaded to a Replit project; see the Kentaur Flow README for the portable role pack.
