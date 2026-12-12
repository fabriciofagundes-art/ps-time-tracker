# Prepare a startup-loaded development harness and terminal-generated fixtures.
[CmdletBinding()]
param(
    [switch]$Panel,
    [ValidatePattern('^run-[0-9a-f]{32}$')][string]$FromRun
)

$ErrorActionPreference = 'Stop'
$run = & (Join-Path $PSScriptRoot 'prepare-xmp-run.ps1') | ConvertFrom-Json
$repo = Split-Path -Parent $PSScriptRoot
$plugin = Join-Path (Split-Path -Parent $run.fixtures) 'plugin'
foreach ($module in @('core/timer.js','core/billing.js','core/time-corrections.js','core/work-log.js','core/session-tracker.js','host/photoshop-timer.js','core/work-log-schema.js','storage/xmp.js','storage/work-log-xmp.js','storage/work-log-store.js')) {
    $dest = Join-Path $plugin $module
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $dest))
    Copy-Item -LiteralPath (Join-Path $repo "plugin/$module") -Destination $dest
}
Copy-Item -LiteralPath (Join-Path $repo 'tests/fixtures/photoshop/timer-observation.js') -Destination $plugin
Copy-Item -LiteralPath (Join-Path $repo 'tests/fixtures/photoshop/storage-observation.js') -Destination $plugin
if ($Panel) {
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/panel.js') -Destination $plugin
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/panel-display.js') -Destination $plugin
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/storage/import-psd.js') -Destination (Join-Path $plugin 'storage')
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/core/stage-presets.js') -Destination (Join-Path $plugin 'core')
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/privacy-dialog.js') -Destination $plugin
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/host/close-privacy.js') -Destination (Join-Path $plugin 'host')
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/panel.css') -Destination $plugin
    Copy-Item -LiteralPath (Join-Path $repo 'tests/fixtures/photoshop/panel-observation.js') -Destination $plugin
    Copy-Item -LiteralPath (Join-Path $repo 'plugin/index.html') -Destination $plugin
    Copy-Item -LiteralPath (Join-Path $repo 'tests/fixtures/photoshop/panel-main.js') -Destination (Join-Path $plugin 'index.js')
}
$manifestPath = Join-Path $plugin 'manifest.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json -AsHashtable
if ($Panel) {
    $developmentManifest = Get-Content -LiteralPath (Join-Path $repo 'plugin/manifest.json') -Raw | ConvertFrom-Json -AsHashtable
    $panelEntry = $developmentManifest.entrypoints | Where-Object { $_.id -eq 'diagnostics' }
    $panelEntry.id = 'hostTest'
    $panelEntry.label = 'PS Time Tracker - Teste pratico'
    $manifest.entrypoints = @($panelEntry)
    $manifest.requiredPermissions = $developmentManifest.requiredPermissions
}
$manifest.host.data = @{ loadEvent = 'startup' }
[IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 8))

$config = [pscustomobject]@{ runId = $run.runId; fixtures = $run.fixtures; timer = $true } | ConvertTo-Json -Compress
[IO.File]::WriteAllText((Join-Path $plugin 'config.js'), "module.exports = $config;")
$generatorArgs = @($run.runId)
if ($FromRun) { $generatorArgs += $FromRun }
& node (Join-Path $repo 'tests/fixtures/write-timer-psds.cjs') @generatorArgs
if ($LASTEXITCODE -ne 0) { throw 'Could not generate disposable PSDs.' }
$run | ConvertTo-Json -Compress
