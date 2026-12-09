# Stage one development-only UXP plugin and its empty PSD fixture directory.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$run = & (Join-Path $PSScriptRoot 'prepare-host-run.ps1') | ConvertFrom-Json
$repo = Split-Path -Parent $PSScriptRoot
$template = Join-Path $repo 'tests/fixtures/photoshop'
$plugin = Join-Path $run.sandbox 'plugin'
$fixtures = Join-Path $run.sandbox 'fixtures'
[void][IO.Directory]::CreateDirectory($plugin)
[void][IO.Directory]::CreateDirectory($fixtures)

foreach ($file in @('index.html', 'index.js', 'manifest.json', 'safety.js', 'lifecycle.js')) {
    Copy-Item -LiteralPath (Join-Path $template $file) -Destination $plugin
}
Copy-Item -LiteralPath (Join-Path $repo 'plugin/storage/xmp.js') -Destination $plugin
$config = [pscustomobject]@{ runId = $run.runId; fixtures = $fixtures } | ConvertTo-Json -Compress
[IO.File]::WriteAllText((Join-Path $plugin 'config.js'), "module.exports = $config;")

[pscustomobject]@{ runId = $run.runId; fixtures = $fixtures; logs = $run.logs } | ConvertTo-Json -Compress
