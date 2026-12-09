# Repeat the real-host timer integration using one prepared synthetic run.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$PhotoshopVersion,
    [switch]$Storage
)

$ErrorActionPreference = 'Stop'
$run = & (Join-Path $PSScriptRoot 'prepare-timer-run.ps1') | ConvertFrom-Json
$uxp = Join-Path $PSScriptRoot 'uxp.ps1'
$reader = Join-Path $PSScriptRoot 'read-uxp-logs.cjs'
$opener = Join-Path $PSScriptRoot 'open-xmp-fixture.ps1'
$log = Join-Path $run.logs 'timer.txt'
$prefix = '[PS Time Tracker Host] '

function Invoke-TimerCommand([string]$command) {
    $lines = @(& node $reader $PhotoshopVersion $run.runId $command)
    $code = $LASTEXITCODE
    $markers = @($lines | Where-Object { $_.StartsWith($prefix) })
    if ($markers) { Add-Content -LiteralPath $log -Value $markers }
    if ($code -ne 0 -or $markers.Count -eq 0) {
        $detail = if ($markers) { $markers[-1] } else { 'No project marker received.' }
        throw "Host check failed for $command. $detail"
    }
    $markers[-1].Substring($prefix.Length) | ConvertFrom-Json
}

& $uxp Load -PhotoshopVersion $PhotoshopVersion -HostRun $run.runId
if ($LASTEXITCODE -ne 0) { throw 'The timer test plugin could not be loaded.' }
try {
    if (-not $Storage) { $connection = Invoke-TimerCommand '--timer-connect' }
    $watch = Invoke-TimerCommand '--watch'
    if (-not $watch.safe -or @($watch.open).Count -ne 0) {
        throw 'The Photoshop fixture observer did not confirm an empty test session.'
    }
    if ($Storage) {
        foreach ($operation in @('--storage-write','--storage-recover','--storage-verify')) {
            if ($operation -eq '--storage-recover') {
                & $uxp Reload -PhotoshopVersion $PhotoshopVersion -HostRun $run.runId
                if ($LASTEXITCODE -ne 0) { throw 'The development plugin failed to reload.' }
                $watch = Invoke-TimerCommand '--watch'
                if (-not $watch.safe -or @($watch.open).Count -ne 0) { throw 'Expected an empty session after reload.' }
            }
            & $opener -HostRun $run.runId -PhotoshopVersion $PhotoshopVersion -Fixture a
            $result = Invoke-TimerCommand $operation
            $result | Select-Object -ExcludeProperty request,runId | ConvertTo-Json -Compress
        }
        return
    }
    & $opener -HostRun $run.runId -PhotoshopVersion $PhotoshopVersion -Fixture a
    $free = Invoke-TimerCommand '--timer-free'
    & $opener -HostRun $run.runId -PhotoshopVersion $PhotoshopVersion -Fixture b
    $switched = Invoke-TimerCommand '--timer-switch'
    & $opener -HostRun $run.runId -PhotoshopVersion $PhotoshopVersion -Fixture a
    $reactivated = Invoke-TimerCommand '--timer-reactivate'
} finally {
    try {
        if (-not $Storage) { $finished = Invoke-TimerCommand '--timer-finish' }
    } finally {
        & $uxp Unload -PhotoshopVersion $PhotoshopVersion -HostRun $run.runId
        if ($LASTEXITCODE -ne 0) { throw 'The development test instance could not be unloaded.' }
    }
}

if ($finished.openDocuments -ne 0 -or $finished.stopReason -ne 'document-closed') {
    throw 'The host did not confirm that closing the tracked fixture stopped its timer.'
}
if (@($switched.artistStageSessions).Count -ne 2 -or $finished.sessionCount -lt 2 -or -not $finished.archivedStageRetained) {
    throw 'The work log did not preserve both synthetic artist and stage assignments.'
}
[pscustomobject]@{
    artistStageSessions = $switched.artistStageSessions
    sessionCount = $finished.sessionCount
    archivedStageRetained = $finished.archivedStageRetained
    photoshop = $PhotoshopVersion
    manualPauseMs = $free.pausedMs
    elapsedWhilePausedMs = $free.frozenMs
    resumedMs = $free.resumedMs
    documentPauseReasons = $switched.documentPauseReasons
    reactivatedState = $reactivated.state
    reactivatedPauseReasons = $reactivated.pauseReasons
    idleThresholdSeconds = $connection.idleSeconds
    stopReason = $finished.stopReason
    openDocuments = $finished.openDocuments
} | ConvertTo-Json -Compress
