# A read-only, time-aligned reference for scripts/observe-focus.cjs.
[CmdletBinding()]
param([ValidateRange(5, 300)][int]$Seconds = 45)
$ErrorActionPreference = 'Stop'
$hostsFound = @(Get-Process -Name Photoshop -ErrorAction Stop)
if ($hostsFound.Count -ne 1) { throw 'Expected one running Photoshop process.' }
$psProcess = $hostsFound[0]
if (-not ('PsttWindowProbe' -as [type])) {
    Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class PsttWindowProbe {
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern IntPtr FindWindow(string className, string title);
    public static IntPtr FindFrame() { return FindWindow("Photoshop", null); }
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
}
'@
}
$window = [PsttWindowProbe]::FindFrame()
[uint32]$windowPid = 0
$null = [PsttWindowProbe]::GetWindowThreadProcessId($window, [ref]$windowPid)
if ($window -eq [IntPtr]::Zero -or $windowPid -ne $psProcess.Id) { throw 'No verified Photoshop frame is accessible.' }
$clock = [Diagnostics.Stopwatch]::StartNew()
$last = ''
do {
    $null = [PsttWindowProbe]::GetWindowThreadProcessId($window, [ref]$windowPid)
    if ($psProcess.HasExited -or $windowPid -ne $psProcess.Id) {
        throw 'Photoshop main window changed during observation.'
    }
    [uint32]$foregroundPid = 0
    $null = [PsttWindowProbe]::GetWindowThreadProcessId([PsttWindowProbe]::GetForegroundWindow(), [ref]$foregroundPid)
    $minimized = [PsttWindowProbe]::IsIconic($window)
    $foreground = $foregroundPid -eq $psProcess.Id
    $state = "$minimized/$foreground"
    if ($state -ne $last) {
        [ordered]@{ at = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
            minimized = $minimized; foreground = $foreground } | ConvertTo-Json -Compress
        $last = $state
    }
    Start-Sleep -Milliseconds 100
} while ($clock.Elapsed.TotalSeconds -lt $Seconds)
