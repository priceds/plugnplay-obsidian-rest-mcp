$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$vault = Join-Path $root 'TestVault'
$config = Join-Path $vault '.obsidian'
$plugins = Join-Path $config 'plugins'
$target = Join-Path $plugins 'plugnplay-rest-mcp'
$enabled = Join-Path $config 'community-plugins.json'

function Assert-NoReparsePoint([string] $Path) {
    $itemPath = [IO.Path]::GetFullPath($Path)
    while ($itemPath) {
        if (Test-Path -LiteralPath $itemPath) {
            $item = Get-Item -LiteralPath $itemPath -Force
            if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw "Refusing reparse point: $itemPath"
            }
        }
        $parent = [IO.Directory]::GetParent($itemPath)
        if ($null -eq $parent) {
            break
        }
        $itemPath = $parent.FullName
    }
}

foreach ($path in @($vault, $config, $plugins, $target, $enabled)) {
    Assert-NoReparsePoint $path
}
foreach ($name in @('main.js', 'manifest.json', 'styles.css')) {
    $source = Join-Path $root $name
    $destination = Join-Path $target $name
    Assert-NoReparsePoint $source
    Assert-NoReparsePoint $destination
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
        throw "Missing build file: $source"
    }
}

$entries = @()
if (Test-Path -LiteralPath $enabled) {
    $raw = Get-Content -LiteralPath $enabled -Raw
    $parsed = ConvertFrom-Json -InputObject $raw
    if ($raw.TrimStart() -notmatch '^\[' -or @($parsed | Where-Object { $_ -isnot [string] }).Count -gt 0) {
        throw 'community-plugins.json must contain an array of plugin IDs.'
    }
    $entries = @($parsed)
}
if ($entries -notcontains 'plugnplay-rest-mcp') {
    $entries += 'plugnplay-rest-mcp'
}

New-Item -ItemType Directory -Path $target -Force | Out-Null
foreach ($name in @('main.js', 'manifest.json', 'styles.css')) {
    $source = Join-Path $root $name
    $destination = Join-Path $target $name
    Copy-Item -LiteralPath $source -Destination $destination -Force
    if ((Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash) {
        throw "Hash mismatch: $name"
    }
}
$json = ConvertTo-Json -InputObject @($entries)
[IO.File]::WriteAllText($enabled, $json + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
Write-Output 'Staged and hash-verified plugnplay-rest-mcp in TestVault; enabled in community-plugins.json.'
