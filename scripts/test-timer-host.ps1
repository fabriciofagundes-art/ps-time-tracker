# Repeat the real-host timer integration using one prepared synthetic run.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$PhotoshopVersion,
    [switch]$Storage,
    [switch]$Panel,
    [switch]$Privacy,
    [switch]$Corrections,
    [switch]$Import,
    [switch]$Demo,
    [ValidatePattern('^run-[0-9a-f]{32}$')][string]$FromRun
)

$ErrorActionPreference = 'Stop'
if ($FromRun -and -not $Demo) { throw '-FromRun requires -Demo.' }
if (@($Demo, $Privacy, $Corrections, $Import).Where({ $_ }).Count -gt 1) { throw 'Select one panel scenario.' }
if ($Demo -or $Privacy -or $Corrections -or $Import) { $Panel = $true }
$demoReady = $false
$watchReady = $false
if ($Panel -and $Storage) { throw 'Select one integration scenario.' }
$prepare = @{ Panel = [bool]$Panel }
if ($FromRun) { $prepare.FromRun = $FromRun }
$run = & (Join-Path $PSScriptRoot 'prepare-timer-run.ps1') @prepare | ConvertFrom-Json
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
    if (-not ($Storage -or $Panel)) { $connection = Invoke-TimerCommand '--timer-connect' }
    $watch = Invoke-TimerCommand '--watch'
    if (-not $watch.safe -or @($watch.open).Count -ne 0) {
        throw 'The Photoshop fixture observer did not confirm an empty test session.'
    }
    $watchReady = $true
    if ($Panel) {
        $ready = Invoke-TimerCommand '--panel-connect'
        if (-not $ready.empty) { throw 'Expected empty panel.' }
        if ($Demo) {
            & $opener -HostRun $run.runId -PhotoshopVersion $PhotoshopVersion -Fixture a
            $demoReady = $true
            Write-Output 'Abra Plugins > PS Time Tracker Host Test > PS Time Tracker - Teste pratico.'
            Write-Output ('PSD desta demonstracao: ' + (Join-Path $run.fixtures ($run.runId + '-a.psd')))
            Write-Output 'Para terminar, encerre a sessao no painel e feche o PSD sintetico.'
            Write-Output ('.\scripts\uxp.ps1 Unload -PhotoshopVersion ' + $PhotoshopVersion + ' -HostRun ' + $run.runId)
            return
        }
        $operations = if ($Import) {
            @('--panel-first','--panel-import')
        } elseif ($Corrections) {
            @('--panel-first','--panel-correct-time','--panel-verify-corrections','--panel-save-preset',
              '--panel-apply-preset','--panel-verify-preset','--panel-copy','--panel-erase','--panel-verify-erase')
        } elseif ($Privacy) {
            @('--panel-first','--panel-copy','--panel-erase','--panel-verify-erase')
        } else {
            @('--panel-first','--panel-next','--panel-recover','--panel-keep','--panel-copy','--panel-erase','--panel-verify-erase')
        }
        foreach ($operation in $operations) {
            if ($operation -in @('--panel-recover', '--panel-apply-preset')) {
                & $uxp Reload -PhotoshopVersion $PhotoshopVersion -HostRun $run.runId
                if ($LASTEXITCODE -ne 0) { throw 'Panel reload failed.' }
                $watch = Invoke-TimerCommand '--watch'
                if (-not $watch.safe -or @($watch.open).Count -ne 0) { throw 'Expected an empty session after reload.' }
                $ready = Invoke-TimerCommand '--panel-connect'
                if (-not $ready.empty) { throw 'Expected empty panel.' }
            }
            $fixture = if ($operation -in @('--panel-apply-preset', '--panel-verify-preset', '--panel-import')) { 'b' } else { 'a' }
            & $opener -HostRun $run.runId -PhotoshopVersion $PhotoshopVersion -Fixture $fixture
            if ($operation -eq '--panel-import') {
                Write-Output ('Select only synthetic fixture A in the PSD picker: ' + (Join-Path $run.fixtures ($run.runId + '-a.psd')))
            }
            $result = Invoke-TimerCommand $operation
            $result | Select-Object -ExcludeProperty request,runId | ConvertTo-Json -Compress
        }
        $checkArgs = @($run.runId)
        if ($Import) { $checkArgs += '--import' }
        & node (Join-Path $PSScriptRoot 'check-psd-xmp.cjs') @checkArgs
        if ($LASTEXITCODE -ne 0) { throw 'The independent check of the saved PSD fixtures failed.' }
        return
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
        if ($Panel -and $watchReady -and -not $demoReady) { $cleanup = Invoke-TimerCommand '--panel-cleanup' }
        if ($watchReady -and -not ($Storage -or $Panel)) { $finished = Invoke-TimerCommand '--timer-finish' }
    } finally {
        if (-not $demoReady) {
            & $uxp Unload -PhotoshopVersion $PhotoshopVersion -HostRun $run.runId
            if ($LASTEXITCODE -ne 0) { throw 'The development test instance could not be unloaded.' }
        }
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
