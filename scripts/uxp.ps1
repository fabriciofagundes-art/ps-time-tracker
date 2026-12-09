# Run Adobe's UXP CLI from a project-local installation on Windows.
[CmdletBinding()]
param(
    [ValidateSet('Setup', 'Help', 'Apps', 'Validate', 'Load', 'Reload', 'Unload')]
    [string]$Action = 'Help',

    [ValidatePattern('^\d+\.\d+\.\d+$')]
    [string]$PhotoshopVersion,

    [ValidatePattern('^run-[0-9a-f]{32}$')]
    [string]$HostRun
)

$ErrorActionPreference = 'Stop'
$repo = (Split-Path -Parent $PSScriptRoot)
$toolsDir = Join-Path $repo '.local'
$install = Join-Path $toolsDir 'uxp-cli-1.2.0'
$cli = Join-Path $install 'node_modules/@adobe/uxp-devtools-cli/src/uxp.js'
$helper = Join-Path $install 'node_modules/@adobe/uxp-devtools-helper'
$build = Join-Path $helper 'build'

function Assert-Sha([string]$Path, [string]$Algorithm, [string]$Expected) {
    if ((Get-FileHash -LiteralPath $Path -Algorithm $Algorithm).Hash -ne $Expected) {
        throw "Unexpected $Algorithm checksum for $([IO.Path]::GetFileName($Path))."
    }
}

if ($Action -eq 'Setup') {
    if (Test-Path -LiteralPath $install) {
        throw 'This CLI installation path already exists. Use Help to check the installed CLI.'
    }
    if ((Test-Path -LiteralPath $toolsDir) -and
        ((Get-Item -LiteralPath $toolsDir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'The local tools directory must not be a symlink or junction.'
    }
    & git -C $repo check-ignore --quiet -- '.local/uxp-cli-1.2.0/npm.tgz'
    if ($LASTEXITCODE -ne 0) { throw 'The local tools directory must be ignored by Git.' }

    [void][IO.Directory]::CreateDirectory($install)
    $archive = Join-Path $install 'npm.tgz'
    Invoke-WebRequest -Uri 'https://registry.npmjs.org/npm/-/npm-10.9.8.tgz' -OutFile $archive -TimeoutSec 60
    Assert-Sha $archive SHA512 '7d8c1be8e0d298792aac9410682c58dccda53dffe6a600bb8a4d074b3cc8c06e421ad69b469e1b36a8a46adbc2a13e366f920d412aae7551f447bc95982f6156'
    & tar -xzf $archive -C $install
    if ($LASTEXITCODE -ne 0) { throw 'Could not extract npm.' }

    $npm = Join-Path $install 'package/bin/npm-cli.js'
    & node $npm install --prefix $install --cache (Join-Path $install 'cache') `
        --userconfig (Join-Path $install 'npmrc') --globalconfig (Join-Path $install 'global-npmrc') `
        --registry https://registry.npmjs.org --ignore-scripts --no-audit --no-fund --no-save --prefer-offline `
        '@adobe/uxp-devtools-cli@1.2.0' '@adobe/uxp-devtools-core@1.2.0' '@adobe/uxp-devtools-helper@1.2.0'
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the UXP CLI locally.' }

    # The Adobe helper contains its Windows binary in this archive. Extract only
    # the pinned archive rather than running the package install hooks.
    $native = Join-Path $helper 'scripts/native-libs/DevtoolsHelper-v1.0.0-node-win32.tar.gz'
    Assert-Sha $native SHA256 '6b0fc2a6e4a2030a9e30639541b8b5096d963c9134814b74d9167d2b0777b713'
    [void][IO.Directory]::CreateDirectory($build)
    & tar -xzf $native -C $build
    if ($LASTEXITCODE -ne 0) { throw 'Could not extract the Adobe native helper.' }
    $Action = 'Help'
}

if (-not (Test-Path -LiteralPath $cli -PathType Leaf)) {
    throw 'Run this script with Setup to prepare the Adobe CLI.'
}

$plugin = Join-Path $repo 'plugin'
if ($HostRun) {
    $sandbox = Join-Path $repo 'sandbox'
    $run = Join-Path $sandbox $HostRun
    $plugin = Join-Path $run 'plugin'
    $fixtures = Join-Path $run 'fixtures'
    foreach ($path in @($sandbox, $run, $plugin, $fixtures)) {
        $item = Get-Item -LiteralPath $path -Force
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw 'The host run directory must be a plain directory inside sandbox.'
        }
    }
}
$manifest = Join-Path $plugin 'manifest.json'
switch ($Action) {
    'Help' { $cliArgs = @('help') }
    'Apps' { $cliArgs = @('apps', 'list') }
    'Validate' { $cliArgs = @('plugin', 'validate', '--manifest', $manifest) }
    default {
        if (-not $PhotoshopVersion) { throw 'Specify the exact Photoshop version from Apps.' }
        $cliArgs = @('plugin', $Action.ToLowerInvariant(), '--apps', "PS@$PhotoshopVersion")
        if ($Action -eq 'Load') { $cliArgs += @('--manifest', $manifest) }
    }
}

Push-Location -LiteralPath $plugin
try {
    & node $cli @cliArgs
    $exitCode = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $exitCode
