[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('codex', 'claude', 'gemini')]
    [string] $Client
)
$ErrorActionPreference = 'Stop'
$bridge = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'bridge.cjs')).ProviderPath
$node = (Get-Command node.exe -CommandType Application).Source
$hostCli = Get-Command "$Client.cmd", "$Client.exe" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $hostCli) {
    throw "Install $Client CLI first and check your PATH."
}
switch ($Client) {
    'codex' {
        & $hostCli.Source mcp add plugnplay -- $node $bridge Codex
    }
    'claude' {
        & $hostCli.Source mcp add --scope user --transport stdio plugnplay -- $node $bridge ClaudeCode
    }
    'gemini' {
        & $hostCli.Source mcp add --scope user plugnplay $node $bridge GeminiCLI
    }
}
if ($LASTEXITCODE -ne 0) {
    throw 'Registration failed. Check existing MCP entries before retrying.'
}
Write-Output 'Restart the client and review the pairing request in Obsidian.'
