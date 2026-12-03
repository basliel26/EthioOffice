param(
    [Parameter(Mandatory = $true)]
    [string]$SnapshotDir,
    [switch]$Force
)

$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "..\backend")
try {
    if ($Force) {
        .\venv\Scripts\python.exe -m app.cli.backup_restore restore $SnapshotDir --yes
    } else {
        .\venv\Scripts\python.exe -m app.cli.backup_restore verify $SnapshotDir
        Write-Host "Verification passed. Re-run with -Force to restore over target database and storage."
    }
} finally {
    Pop-Location
}
