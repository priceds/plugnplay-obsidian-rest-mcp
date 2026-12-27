[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string] $Vault,
    [switch] $Update,
    [switch] $Built
)
$ErrorActionPreference = 'Stop'
$vaultPath = (Resolve-Path -LiteralPath $Vault).ProviderPath
if (-not (Test-Path -LiteralPath (Join-Path $vaultPath '.obsidian') -PathType Container)) {
    throw 'Select a vault that has already been opened in Obsidian.'
}

Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not $Built) {
        npm.cmd ci --ignore-scripts
        if ($LASTEXITCODE -ne 0) {
            throw 'Dependency installation failed.'
        }
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) {
            throw 'Build failed.'
        }
    }
    $options = @()
    if ($Update) {
        $options += '--update'
    }
    node scripts/install.mjs $vaultPath @options
    if ($LASTEXITCODE -ne 0) {
        throw 'Plugin installation failed.'
    }
} finally {
    Pop-Location
}
