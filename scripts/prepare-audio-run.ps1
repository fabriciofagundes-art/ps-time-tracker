# Stage either the isolated playback probe or the guarded product panel.
param([switch]$Integrated)
$ErrorActionPreference = 'Stop'
$run = & (Join-Path $PSScriptRoot 'prepare-xmp-run.ps1') | ConvertFrom-Json
$repo = Split-Path -Parent $PSScriptRoot
$plugin = Join-Path (Split-Path -Parent $run.fixtures) 'plugin'
$lab = Join-Path $repo 'experiments/background-audio'
foreach ($file in @('index.html','index.js','audio.html')) {
    Copy-Item -LiteralPath (Join-Path $lab $file) -Destination (Join-Path $plugin $file) -Force
}
Copy-Item -LiteralPath (Join-Path $repo 'plugin/pomodoro-sound.js') -Destination $plugin
Copy-Item -LiteralPath (Join-Path $repo 'plugin/core/pomodoro.js') -Destination $plugin
$assets = [IO.Directory]::CreateDirectory((Join-Path $plugin 'assets/sounds'))
Copy-Item -Path (Join-Path $repo 'plugin/assets/sounds/*.wav') -Destination $assets.FullName
Copy-Item -LiteralPath (Join-Path $repo 'plugin/pomodoro-audio-page.js') -Destination (Join-Path $plugin 'audio-page.js')
if ($Integrated) {
    foreach ($directory in @('core','storage','host','assets/transport')) {
        $parent = Split-Path -Parent (Join-Path $plugin $directory)
        Copy-Item -LiteralPath (Join-Path $repo "plugin/$directory") -Destination $parent -Recurse
    }
    foreach ($file in @('index.html','panel.css','panel.js','panel-display.js','privacy-dialog.js','pomodoro-panel.js','pomodoro-web-sound.js','pomodoro-audio.html','pomodoro-audio-page.js')) {
        Copy-Item -LiteralPath (Join-Path $repo "plugin/$file") -Destination (Join-Path $plugin $file) -Force
    }
    Copy-Item -LiteralPath (Join-Path $lab 'integration.js') -Destination (Join-Path $plugin 'index.js') -Force
}
$manifestPath = Join-Path $plugin 'manifest.json'
$manifest = Get-Content -Raw -LiteralPath $manifestPath | ConvertFrom-Json -AsHashtable
$manifest.host.data = @{ loadEvent = 'startup' }
$manifest.requiredPermissions = @{ webview = @{ allow='yes'; domains=@(); allowLocalRendering='yes'; enableMessageBridge='localOnly' } }
$manifest.name = 'PS Time Tracker Audio Lab'
$manifest.entrypoints = @($manifest.entrypoints[0])
$manifest.entrypoints[0].label = 'Pomodoro Audio Lab'
[IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 8))
& node (Join-Path $repo 'tests/fixtures/write-timer-psds.cjs') $run.runId
if ($LASTEXITCODE -ne 0) { throw 'Could not generate the audio lab fixture.' }
$run | ConvertTo-Json -Compress
