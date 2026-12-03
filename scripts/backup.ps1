param(
    [string]$OutputDir = "..\backups"
)

$ErrorActionPreference = "Stop"
Push-Location (Join-Path $PSScriptRoot "..\backend")
try {
    .\venv\Scripts\python.exe -m app.cli.backup_restore backup --output-dir $OutputDir
} finally {
    Pop-Location
}
