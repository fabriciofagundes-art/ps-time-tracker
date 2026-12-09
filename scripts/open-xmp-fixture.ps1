# Open or activate one generated PSD through Photoshop's normal file-open path.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^run-[0-9a-f]{32}$')][string]$HostRun,
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$PhotoshopVersion,
    [Parameter(Mandatory)][ValidateSet('a', 'b')][string]$Fixture
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$sandbox = Join-Path $repo 'sandbox'
$run = Join-Path $sandbox $HostRun
$fixtures = Join-Path $run 'fixtures'
$path = Join-Path $fixtures "$HostRun-$Fixture.psd"

foreach ($ancestor in @($repo, $sandbox, $run, $fixtures)) {
    $item = Get-Item -LiteralPath $ancestor -Force
    if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'Host fixture paths must use plain directories.'
    }
}

$file = Get-Item -LiteralPath $path -Force
if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
    $file.Length -lt 26 -or $file.Length -gt 1MB) {
    throw 'The expected synthetic PSD is not a regular fixture file.'
}

$reader = Join-Path $PSScriptRoot 'read-uxp-logs.cjs'
$prefix = '[PS Time Tracker Host] '
function Read-FixtureStatus {
    $markers = @(& node $reader $PhotoshopVersion $HostRun --status)
    if ($LASTEXITCODE -ne 0) { throw 'Unable to verify the current Photoshop session.' }
    $status = $markers | Where-Object { $_.StartsWith($prefix) } |
        ForEach-Object { $_.Substring($prefix.Length) | ConvertFrom-Json } |
        Where-Object { $_.phase -ceq 'status' } | Select-Object -Last 1
    if (-not $status.watching -or -not $status.safe -or -not $status.saved -or
        $status.count -ne @($status.open).Count) {
        throw 'The observer is inactive or a non-fixture or unsaved document is open.'
    }
    $status
}

$before = Read-FixtureStatus
if ($before.active -ceq $Fixture) { return }

$processes = @(Get-Process -Name Photoshop)
if ($processes.Count -ne 1 -or -not $processes[0].Path) {
    throw 'The test requires one running Photoshop instance.'
}
& $processes[0].Path $file.FullName

# The native opener hands work to the running process asynchronously.
for ($attempt = 0; $attempt -lt 5; $attempt++) {
    $after = Read-FixtureStatus
    if ($after.active -ceq $Fixture) { return }
}
throw 'Photoshop did not activate the requested fixture before the timeout.'