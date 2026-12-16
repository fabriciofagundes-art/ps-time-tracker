# Windows PowerShell or PowerShell 7. Run after --audio-begin with fixture A as the only open PSD.
# Each condition is observed for ten further one-minute transitions.
param(
    [Parameter(Mandatory)][ValidatePattern('^run-[0-9a-f]{32}$')][string]$RunId,
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [Parameter(Mandatory)][ValidatePattern('^Photoshop\.Application\.\d+$')][string]$ProgId,
    [ValidateRange(0,1000)][int]$StartIndex = 0,
    [ValidateRange(1,10)][int]$Rounds = 10,
    [ValidateSet('foreground-pomodoro','foreground-tracker','background','minimized')]
    [string[]]$Conditions = @('foreground-pomodoro','foreground-tracker','background','minimized')
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$fixture = (Get-Item -LiteralPath (Join-Path $repo "sandbox/$RunId/fixtures/$RunId-a.psd")).FullName
$logs = (Get-Item -LiteralPath (Join-Path $repo "logs/$RunId")).FullName
$reader = Join-Path $repo 'scripts/read-uxp-logs.cjs'
Add-Type -Namespace PomodoroLab -Name RunningApp -MemberDefinition @"
[DllImport("oleaut32.dll", PreserveSig=false)]
public static extern void GetActiveObject(ref Guid id, IntPtr reserved, [MarshalAs(UnmanagedType.IUnknown)] out object application);
public static object Find(string progId) {
    Guid clsid = Type.GetTypeFromProgID(progId, true).GUID;
    object app; GetActiveObject(ref clsid, IntPtr.Zero, out app); return app;
}
"@
$app = [PomodoroLab.RunningApp]::Find($ProgId)
$psProcess = @(Get-Process Photoshop)
if ($psProcess.Count -ne 1) { throw 'Expected exactly one Photoshop process.' }
$psProcess = $psProcess[0]
function Guard {
    if ($psProcess.HasExited -or ([string]$app.Version).Split('.')[0] -ne $Version.Split('.')[0] -or $app.Documents.Count -ne 1 -or
        [string]$app.ActiveDocument.FullName -ne $fixture) { throw 'Expected only the current synthetic fixture.' }
}
Guard
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace PomodoroLab -Name Frame -MemberDefinition @'
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
[DllImport("user32.dll")] public static extern bool AttachThreadInput(uint current, uint foreground, bool attach);
[DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
'@
$frame = [PomodoroLab.Frame]::FindWindow('Photoshop',[NullString]::Value)
[uint32]$framePid = 0
$null = [PomodoroLab.Frame]::GetWindowThreadProcessId($frame,[ref]$framePid)
if ($frame -eq [IntPtr]::Zero -or $framePid -ne $psProcess.Id) { throw 'Cannot identify Photoshop frame.' }
function Events {
    $lines = @(& node $reader $Version $RunId)
    if ($LASTEXITCODE -ne 0) { throw 'Could not collect host markers.' }
    foreach ($line in $lines) {
        if ($line -match '^\[PS Time Tracker Host\] (.+)$') {
            $row = $Matches[1] | ConvertFrom-Json
            if ($row.runId -ceq $RunId) { $row }
        }
    }
}
function Mark($data) {
    $data.at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    $json = $data | ConvertTo-Json -Compress
    Add-Content -LiteralPath (Join-Path $logs 'conditions.jsonl') -Value $json
    Write-Output $json
}
function Set-TestForeground([IntPtr]$target) {
    [uint32]$ignored = 0
    $front = [PomodoroLab.Frame]::GetWindowThreadProcessId([PomodoroLab.Frame]::GetForegroundWindow(),[ref]$ignored)
    $current = [PomodoroLab.Frame]::GetCurrentThreadId()
    $attached = $front -ne 0 -and $front -ne $current -and [PomodoroLab.Frame]::AttachThreadInput($current,$front,$true)
    try {
        $null = [PomodoroLab.Frame]::BringWindowToTop($target)
        $null = [PomodoroLab.Frame]::SetForegroundWindow($target)
    } finally {
        if ($attached) { $null = [PomodoroLab.Frame]::AttachThreadInput($current,$front,$false) }
    }
}
$other = $null
try {
    foreach ($condition in $Conditions) {
        Guard
        # Changing the UXP tab can activate Photoshop. Set the tab first so
        # window states reflect the intended condition at the deadline.
        $tab = if ($condition -eq 'foreground-tracker') { 'tracker' } else { 'pomodoro' }
        & node $reader $Version $RunId "--audio-$tab"
        if ($LASTEXITCODE -ne 0) { throw 'Tab selection failed.' }
        Guard
        if ($other) { $other.Close(); $other.Dispose(); $other = $null }
        if ($condition -eq 'minimized') { $null = [PomodoroLab.Frame]::ShowWindowAsync($frame,6) }
        else {
            if ([PomodoroLab.Frame]::IsIconic($frame)) {
                $null = [PomodoroLab.Frame]::ShowWindowAsync($frame,9)
                Start-Sleep -Milliseconds 350
            }
            if ($condition -eq 'background') {
                # Use only a window owned by this bounded harness.
                $other = New-Object System.Windows.Forms.Form
                $other.Text = 'PS Time Tracker - teste de segundo plano'
                $other.Width = 360
                $other.Height = 100
                $other.Show()
                $other.Activate()
                Set-TestForeground $other.Handle
            } else {
                Set-TestForeground $frame
            }
        }
        $limit = [Diagnostics.Stopwatch]::StartNew()
        $poll = -1
        $last = $null
        $lastState = ''
        $goal = $StartIndex + $Rounds
        Mark @{condition=$condition; startIndex=$StartIndex; goal=$goal}
        while ($limit.Elapsed.TotalMinutes -lt 12) {
            [System.Windows.Forms.Application]::DoEvents()
            [uint32]$foregroundPid = 0
            $null = [PomodoroLab.Frame]::GetWindowThreadProcessId([PomodoroLab.Frame]::GetForegroundWindow(),[ref]$foregroundPid)
            $minimized = [PomodoroLab.Frame]::IsIconic($frame)
            $foreground = $foregroundPid -eq $psProcess.Id
            if ("$minimized/$foreground" -ne $lastState) {
                Mark @{condition=$condition; minimized=$minimized; foreground=$foreground}
                $lastState = "$minimized/$foreground"
            }
            if ($limit.Elapsed.TotalSeconds -ge $poll) {
                Guard
                $rows = @(Events)
                $rows | ForEach-Object { $_ | ConvertTo-Json -Compress } | Set-Content -LiteralPath (Join-Path $logs "$condition-host.jsonl") -Encoding UTF8
                $last = $rows | Where-Object phase -eq 'transition' | Select-Object -Last 1
                if ($last -and $last.index -ge $goal) { break }
                $poll = $limit.Elapsed.TotalSeconds + 15
            }
            Start-Sleep -Milliseconds 250
        }
        if (!$last -or $last.index -lt $goal) { throw "Missing transitions for $condition" }
        $StartIndex = $last.index
        Mark @{condition=$condition; completedIndex=$StartIndex}
    }
} finally {
    if ($other) { $other.Close(); $other.Dispose() }
}
