#!/bin/sh
set -eu
bridge="$(cd "$(dirname "$0")" && pwd -P)/bridge.cjs"
node=$(command -v node) || { echo 'Install Node.js first.' >&2; exit 1; }
case "${1:-}" in
    codex)
        codex mcp add plugnplay -- "$node" "$bridge" Codex
        ;;
    claude)
        claude mcp add --scope user --transport stdio plugnplay -- "$node" "$bridge" ClaudeCode
        ;;
    gemini)
        gemini mcp add --scope user plugnplay "$node" "$bridge" GeminiCLI
        ;;
    *)
        echo 'Usage: sh connect.sh codex|claude|gemini' >&2
        exit 1
        ;;
esac
echo 'Restart the client and review the pairing request in Obsidian.'
