# Read-only Windows environment discovery; no installs, network, or application launch.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
Write-Output 'PS Time Tracker: local preflight (read-only)'
Write-Output ('PowerShell: ' + $PSVersionTable.PSVersion)
Write-Output ('OS: ' + [Environment]::OSVersion.VersionString)
foreach ($name in @('git','node','npm','code','uxp','uxp-cli','codex')) {
    $cmd = Get-Command $name -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) { Write-Output "$name : found ($($cmd.CommandType))" }
    else { Write-Output "$name : not found on PATH (not proof of absence)" }
}
$git = Get-Command git -ErrorAction SilentlyContinue | Select-Object -First 1
if ($git) {
    $root = Split-Path -Parent $PSScriptRoot
    $inside = & git -C $root rev-parse --is-inside-work-tree 2>$null
    if ($LASTEXITCODE -eq 0 -and $inside -eq 'true') {
        $branch = & git -C $root branch --show-current
        if ($LASTEXITCODE -eq 0) { Write-Output "Git branch: $branch" }
        $head = & git -C $root rev-parse --short HEAD
        if ($LASTEXITCODE -eq 0) { Write-Output "Git HEAD: $head" }
        $changes = @(& git --no-optional-locks -C $root status --porcelain)
        if ($LASTEXITCODE -eq 0) { Write-Output "Git changed entries: $($changes.Count)" }
        else { Write-Output 'Git status: unavailable' }
    } else { Write-Output 'Git worktree: unavailable' }
}
$keys = @(
    'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
    'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
$apps = @(Get-ItemProperty -Path $keys -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -match 'Photoshop|UXP Developer Tool|Visual Studio Code' } |
    Select-Object DisplayName, DisplayVersion -Unique)
if ($apps.Count) { $apps | Format-Table -AutoSize | Out-String | Write-Output }
else { Write-Output 'Matching installed-app entries unavailable; verify in Creative Cloud.' }
$procs = @(Get-Process -ErrorAction SilentlyContinue |
    Where-Object { $_.ProcessName -match 'Photoshop|UXP' } |
    Select-Object -ExpandProperty ProcessName -Unique)
if ($procs.Count) { Write-Output ('Matching processes: ' + ($procs -join ', ')) }
else { Write-Output 'Matching processes: none observed' }
Write-Output 'Host connection, open-document safety, CLI functionality and test results: NOT VERIFIED.'
