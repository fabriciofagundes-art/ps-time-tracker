# Prepare private, empty directories for one synthetic Photoshop test run.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repo = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))

function Assert-PlainDirectoryPath([string]$path) {
    # Check every existing ancestor before creating or accessing a child.
    $paths = [System.Collections.Generic.Stack[string]]::new()
    for ($ancestor = [IO.DirectoryInfo]::new($path); $null -ne $ancestor; $ancestor = $ancestor.Parent) {
        $paths.Push($ancestor.FullName)
    }
    foreach ($candidate in $paths) {
        $item = Get-Item -LiteralPath $candidate -Force -ErrorAction SilentlyContinue
        if ($null -ne $item -and (
            -not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
        )) {
            throw 'A test path traverses a file, symlink, junction, or other reparse point.'
        }
    }
}

$runId = 'run-' + [Guid]::NewGuid().ToString('N')
$sandbox = Join-Path $repo "sandbox/$runId"
$logs = Join-Path $repo "logs/$runId"

& git -C $repo check-ignore --quiet -- "sandbox/$runId/test.psd"
if ($LASTEXITCODE -ne 0) { throw 'The fixture directory must be ignored by Git.' }
& git -C $repo check-ignore --quiet -- "logs/$runId/evidence.json"
if ($LASTEXITCODE -ne 0) { throw 'The evidence directory must be ignored by Git.' }

foreach ($directory in @($sandbox, $logs)) {
    Assert-PlainDirectoryPath $directory
    if (Test-Path -LiteralPath $directory) { throw 'The generated run directory already exists.' }
    [void][IO.Directory]::CreateDirectory($directory)
    Assert-PlainDirectoryPath $directory
}

[pscustomobject]@{ runId = $runId; sandbox = $sandbox; logs = $logs } | ConvertTo-Json -Compress
