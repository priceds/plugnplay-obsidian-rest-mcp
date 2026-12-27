# PlugNPlay REST API and MCP

<p align="center">
  <img src="assets/plugnplay.svg" width="100%" alt="PlugNPlay for Obsidian — local REST API and MCP server">
</p>

<p>
  <img alt="Status: preview" src="https://img.shields.io/badge/status-preview-f59e0b">
  <img alt="Obsidian desktop 1.8+" src="https://img.shields.io/badge/Obsidian-desktop%201.8%2B-8b5cf6">
  <img alt="Windows, macOS, Linux" src="https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-0369a1">
  <img alt="Read only by default" src="https://img.shields.io/badge/default-read--only-047857">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-db2777"></a>
</p>

Search your Markdown notes from an AI assistant, explore backlinks, or automate a daily workflow with a script. **PlugNPlay** runs inside Obsidian Desktop. It provides a local Model Context Protocol (MCP) server and a REST API with the same folder permissions and approval rules.

[🚀 Install](#install) · [🔌 Connect an assistant](#connect) · [🧪 Test](#test) · [🛠️ REST API](#rest) · [🤝 Contribute](#contribute)

> [!WARNING]
> **Developer preview • Use a disposable test vault.** Pairing gives a client read access to all accessible notes in that vault. Restrict its folder in settings. An AI client can send what it reads to its provider. The bridge caches a bearer token in your local user profile.

## ✨ What can I do?

| | Try asking your assistant |
| --- | --- |
| 🔎 Search | “Find notes about the launch tagged #project.” |
| 📖 Read | “Summarize the Decisions section of Roadmap.md.” |
| 🕸️ Explore | “Which notes link to Roadmap.md?” |
| ✍️ Edit | “Append these action items to Meeting.md.” |
| ↩️ Recover | “Undo your last change.” |

Reads start enabled after pairing. Changes require a separate grant. Deletion sends a note to trash after approval. Undo keeps up to 20 changes per connection in memory and resets on reload. Arbitrary commands are disabled.

<a id="install"></a>
## 🚀 Install on Windows, macOS or Linux

This preview installs from source. It is not listed in the Obsidian community directory yet.

1. Install [Obsidian Desktop](https://obsidian.md/download), [Node.js 22.13 or newer with npm](https://nodejs.org/en/download) and [Git](https://git-scm.com/downloads).
2. Create an empty **PlugNPlay Test** vault in Obsidian, open it once, then close the vault. Use the standard `.obsidian` configuration folder.
3. Clone the project somewhere you plan to keep it. The CLI connectors use the absolute path to this checkout.

```sh
git clone https://github.com/priceds/plugnplay-obsidian-rest-mcp.git
cd plugnplay-obsidian-rest-mcp
```

Choose your operating system and **replace the example vault path**. The installer runs `npm ci --ignore-scripts`, builds the plugin and Claude extension, then verifies each copied file. It leaves community plugin settings and saved grants untouched.

### 🪟 Windows · PowerShell

```powershell
.\install.ps1 -Vault "$HOME\Documents\PlugNPlay Test"
```

### 🍎 macOS · Terminal

```sh
sh install.sh "$HOME/Documents/PlugNPlay Test"
```

### 🐧 Linux · Terminal

```sh
sh install.sh "$HOME/Documents/PlugNPlay Test"
```

Open the vault. In **Settings → Community plugins**, review the trust prompt and enable **PlugNPlay REST API and MCP**. Check its settings for `http://127.0.0.1:27491`. Keep this vault open during use. Only one vault can own that port.

<details>
<summary>📦 Manual installation, upgrades and removal</summary>

Run `npm ci --ignore-scripts` and `npm run build` in the checkout. Create the folder `.obsidian/plugins/plugnplay-rest-mcp/` inside the vault. Copy these files from the repository root.

- `main.js`
- `manifest.json`
- `styles.css`
- `THIRD-PARTY-NOTICES.txt`

Enable the plugin in Obsidian. To reuse a completed build with the installer, pass `-Built` on Windows or `--built` on macOS and Linux.

**Upgrade** — Back up your vault, close it and update your checkout. Run the install command with `-Update` on Windows or `--update` on macOS and Linux. The installer checks the existing plugin ID. It preserves `data.json`. Reloading clears session undo history.

**Remove** — Revoke the connection in PlugNPlay settings. Remove the `plugnplay` MCP entry from the client or uninstall the Claude extension. Disable and uninstall PlugNPlay in Obsidian. Remove only the corresponding cached token if still present.

</details>

<a id="connect"></a>
## 🔌 Connect an assistant

Use **one** setup path per client. Before registering, check the client's MCP list for an existing `plugnplay` entry. The scripts register a user-level stdio server with the installed CLI. They do not install the AI application. Restart the client and approve only the matching request you just initiated in Obsidian.

### ⌨️ Command-line clients

Run the matching command from the repository root. The three CLIs pair independently, including when they belong to the same provider as a desktop app.

| Client | Windows PowerShell | macOS or Linux | Verify |
| --- | --- | --- | --- |
| [OpenAI Codex](https://developers.openai.com/codex/mcp/) | `.\connect.ps1 -Client codex` | `sh connect.sh codex` | `codex mcp list` |
| [Claude Code](https://code.claude.com/docs/en/mcp) | `.\connect.ps1 -Client claude` | `sh connect.sh claude` | `claude mcp list` |
| [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) | `.\connect.ps1 -Client gemini` | `sh connect.sh gemini` | `gemini mcp list` |

<details>
<summary>🧰 Register a CLI manually without the connect scripts</summary>

Replace each placeholder with the absolute path on your machine. To find Node, run `node -p "process.execPath"`. Keep the final client label unchanged. Execute only the line for your installed client.

```sh
codex mcp add plugnplay -- "<node>" "<checkout>/bridge.cjs" Codex
claude mcp add --scope user --transport stdio plugnplay -- "<node>" "<checkout>/bridge.cjs" ClaudeCode
gemini mcp add --scope user plugnplay "<node>" "<checkout>/bridge.cjs" GeminiCLI
```

On Windows, use the installed executable path such as `C:\Program Files\nodejs\node.exe`. If Codex times out during first approval, set `startup_timeout_sec = 120` in its existing `[mcp_servers.plugnplay]` table and restart it.

</details>

### 🖥️ Desktop clients

| Host | Setup and limits |
| --- | --- |
| 🟢 OpenAI ChatGPT or Codex desktop | For a local runtime sharing Codex MCP settings, use the Codex registration above. For a runtime with manual stdio settings, see the example below. A local ChatGPT desktop runtime was tested on Windows. Standard cloud connectors cannot reach this loopback address. |
| 🟠 Claude Desktop | Open the generated `dist/plugnplay-claude.mcpb` in Claude Desktop, or choose **Settings → Desktop app → Extensions → Manage → Advanced settings → Install Extension**. Review the unsigned extension and approve **Claude** in Obsidian. The packaged bridge passed automated checks. Live installation remains unverified. [Claude guide](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) |
| 🔵 Google Gemini Desktop | A local stdio setup for this app is unverified. Use Gemini CLI for local access. [Google's custom apps](https://support.google.com/gemini/answer/17209137) use a server URL through the web app. Keep this test server private. |

<details>
<summary>⚙️ Manual OpenAI local runtime configuration</summary>

If your desktop runtime reads Codex TOML, add this table once in its user config (usually `~/.codex/config.toml`). Skip this if you already used the Codex connector. Replace both paths. Single quotes preserve Windows backslashes.

```toml
[mcp_servers.plugnplay]
command = '/absolute/path/to/node'
args = ['/absolute/path/to/plugnplay-obsidian-rest-mcp/bridge.cjs', 'ChatGPT']
startup_timeout_sec = 120
```

This is a local runtime configuration. Availability varies across desktop clients and managed accounts. See [OpenAI's desktop-only plugin guidance](https://developers.openai.com/plugins/deploy/desktop-only).

</details>

### 🤖 Ask an AI coding assistant to install it

Give a local coding assistant access to the checkout, then paste this prompt with your details filled in.

> Read AGENT.md and README.md. Install PlugNPlay from this checkout into my existing test vault at **[absolute path]** on **[OS]**. Configure only **[client]**. Preserve unrelated settings. Stop for my approval in Obsidian. Verify the connection with a synthetic note and report any step that still needs my attention.

<a id="test"></a>
## 🧪 Verify your connection

1. Create `Connection test.md` in the test vault. Type a phrase that only you know.
2. Ask the assistant, “Use only PlugNPlay to read Connection test.md. What phrase did I write?”
3. Confirm the tool call and the phrase. Ask it to create `Trial.md`. The first attempt should be denied.
4. In **Settings → PlugNPlay REST API and MCP**, enter an existing folder path, select **Apply** and turn on **Allow changes** only if needed. Retry inside that folder, then use **Undo last change**.

> [!TIP]
> If pairing fails, confirm that the right vault is open, the plugin is enabled, and no other vault uses port 27491. After a revoked token is rejected, restart the client again to pair. Cached credentials live under `%LOCALAPPDATA%\.plugnplay-rest-mcp` on Windows or `~/.plugnplay-rest-mcp` on macOS and Linux. Keep them private.

<a id="rest"></a>
## 🛠️ Use the REST API

In plugin settings, select **Create token**. Copy the selected token manually with Ctrl+C or Cmd+C. The dialog closes after 60 seconds. Store the bearer token securely in your current process as `PNP_TOKEN`. Never paste a real key into a commit, issue or AI prompt.

**PowerShell**

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:27491/vault' -Headers @{ Authorization = "Bearer $env:PNP_TOKEN" }
```

**macOS or Linux**

```sh
curl --fail -H "Authorization: Bearer $PNP_TOKEN" http://127.0.0.1:27491/vault
```

See [OpenAPI](openapi.json) for JSON tool routes. The MCP endpoint is `/mcp`. The REST aliases provide partial compatibility with other note APIs.

## 🛡️ Permissions and build provenance

- **Filesystem metadata.** The desktop plugin uses Node to resolve paths and inspect link metadata before access. These checks reject symlinks, junctions, hard-linked files and paths outside the vault. Obsidian's APIs handle note contents and changes.
- **Vault access.** Search and listing start in the allowed folder or a requested subfolder. A whole-vault grant allows traversal from the root. Link operations consult Obsidian's vault-wide metadata and filter results by permission. Set a folder in settings before using sensitive data.
- **Clipboard.** The plugin displays a script key once for manual copying. It does not read or write the clipboard. Closing the dialog does not expire the key. Revoke it in settings.

GitHub Actions builds and attests the plugin files after the platform checks pass on a push. For releases made with this workflow, download the individual assets and use the [GitHub CLI](https://cli.github.com/) to verify them against the release tag. Replace `X.Y.Z` with the exact version. The original 0.1.0 release predates this workflow.

```sh
gh attestation verify main.js --repo priceds/plugnplay-obsidian-rest-mcp --source-ref refs/tags/X.Y.Z
gh attestation verify styles.css --repo priceds/plugnplay-obsidian-rest-mcp --source-ref refs/tags/X.Y.Z
```

<a id="contribute"></a>
## 🤝 Contribute

Read [AGENT.md](AGENT.md) for contribution guidance. Windows is the live-tested platform. Native macOS and Linux verification and additional desktop host tests are welcome.

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run build
npm run supply-chain
```

The optional supply chain check sends public package names and versions to npm and OSV. Keep private reports, credentials and vault content out of pull requests.

[MIT License](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.txt) · [Report a bug](https://github.com/priceds/plugnplay-obsidian-rest-mcp/issues)
