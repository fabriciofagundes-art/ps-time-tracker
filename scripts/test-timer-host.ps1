# Repeat the real-host timer integration using one prepared synthetic run.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$PhotoshopVersion,
    [switch]$Storage,
    [switch]$Panel,
    [switch]$Privacy,
    [switch]$Corrections,
    [switch]$Import,
    [switch]$Layout,
    [switch]$Demo,
    [ValidatePattern('^run-[0-9a-f]{32}$')][string]$FromRun
)

$ErrorActionPreference = 'Stop'
if ($FromRun -and -not $Demo) { throw '-FromRun requires -Demo.' }
if (@($Demo, $Privacy, $Corrections, $Import, $Layout).Where({ $_ }).Count -gt 1) { throw 'Select one panel scenario.' }
if ($Demo -or $Privacy -or $Corrections -or $Import -or $Layout) { $Panel = $true }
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

function Assert-ReferenceBoxes($actual, [hashtable]$expected) {
    foreach ($id in $expected.Keys) {
        $observed = $actual.$id
        $reference = $expected[$id]
        if ($null -eq $observed) { throw "No layout measurement for $id." }
        for ($axis = 0; $axis -lt $reference.Count; $axis++) {
            if ([Math]::Abs($observed[$axis] - $reference[$axis]) -gt 2) {
                throw "Reference geometry differs for $($id): actual $($observed -join ',') expected $($reference -join ',')."
            }
        }
    }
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
        } elseif ($Layout) {
            @('--panel-first','--panel-correct-time')
        } elseif ($Corrections) {
            @('--panel-first','--panel-correct-time','--panel-verify-corrections','--panel-copy','--panel-erase','--panel-verify-erase')
        } elseif ($Privacy) {
            @('--panel-first','--panel-copy','--panel-erase','--panel-verify-erase')
        } else {
            @('--panel-first','--panel-next','--panel-recover','--panel-keep','--panel-copy','--panel-erase','--panel-verify-erase')
        }
        foreach ($operation in $operations) {
            if ($operation -eq '--panel-recover') {
                & $uxp Reload -PhotoshopVersion $PhotoshopVersion -HostRun $run.runId
                if ($LASTEXITCODE -ne 0) { throw 'Panel reload failed.' }
                $watch = Invoke-TimerCommand '--watch'
                if (-not $watch.safe -or @($watch.open).Count -ne 0) { throw 'Expected an empty session after reload.' }
                $ready = Invoke-TimerCommand '--panel-connect'
                if (-not $ready.empty) { throw 'Expected empty panel.' }
            }
            $fixture = if ($operation -eq '--panel-import') { 'b' } else { 'a' }
            & $opener -HostRun $run.runId -PhotoshopVersion $PhotoshopVersion -Fixture $fixture
            if ($operation -eq '--panel-import') {
                Write-Output ('Select only synthetic fixture A in the PSD picker: ' + (Join-Path $run.fixtures ($run.runId + '-a.psd')))
            }
            $result = Invoke-TimerCommand $operation
            $result | Select-Object -ExcludeProperty request,runId | ConvertTo-Json -Compress -Depth 4
            if ($Layout -and $operation -eq '--panel-first') {
                # PNG coordinates after excluding the 42 px Photoshop title area.
                Assert-ReferenceBoxes $result.home @{
                    'panel-scroll' = @(0,0,342,622); 'doc-title' = @(19,20); 'doc-subtitle' = @(19,38)
                    artist = @(19,87,304,26); stage = @(19,139,304,26); mode = @(19,190,304,26); idle = @(19,241,304,26)
                    'document-rate' = @(19,296,304,26); 'project-budget' = @(19,331,304,26)
                    start = @(81,388,180,32); 'import-record' = @(81,430,180,32); 'privacy-warning' = @(19,527,304,75)
                }
                Assert-ReferenceBoxes $result.running @{
                    'panel-tabs' = @(0,0,342,44); 'doc-title' = @(19,68)
                    'clock-ring' = @(67,118,208,208); pause = @(82,346,85,32); stop = @(175,346,85,32)
                    'session-info' = @(19,416)
                }
                Assert-ReferenceBoxes $result.budgetLayout @{
                    'budget-rate' = @(19,88,304,26); 'budget-price' = @(19,123,304,26)
                    'budget-chart' = @(19,204,304,193); 'budget-legend' = @(59,409)
                }
                Assert-ReferenceBoxes $result.summary @{
                    'clock-ring' = @(67,70,208,208); 'session-info' = @(19,292)
                    'continue-stage' = @(81,446,180,32); 'new-stage' = @(81,488,180,32)
                    'adjust-time' = @(81,530,180,32); 'erase-record' = @(81,572,180,32)
                }
            }
            if ($Layout -and $operation -eq '--panel-correct-time') {
                Assert-ReferenceBoxes $result.addition @{
                    artist = @(19,87,304,26); stage = @(19,139,304,26); 'correction-duration' = @(19,190,304,26)
                    'apply-correction' = @(81,247,180,32); 'cancel-correction' = @(81,289,180,32)
                }
                Write-Output '{"result":"PASS","referenceWidth":342,"tolerancePx":2}'
            }
        }
        if ($Layout) { return }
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
