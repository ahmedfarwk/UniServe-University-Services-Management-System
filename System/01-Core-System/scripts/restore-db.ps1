<#
.SYNOPSIS
  Restores a backup made by backup-db.ps1 (SNFR-06).

.DESCRIPTION
  DESTRUCTIVE: replaces every table in the target database with the backup's
  contents. The restore runs in one transaction, so it either fully succeeds or
  changes nothing. You must type the target database's name to confirm.
  Connection details come from .env (DATABASE_URL by default).

.EXAMPLE
  npm run db:restore -- -File backups\uniserve-20261213-180000.dump
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\restore-db.ps1 -File backups\x.dump -EnvKey DATABASE_URL_TEST
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][string]$File,
  [string]$EnvKey = "DATABASE_URL",
  # Skips the prompt only when it matches the target database's name exactly.
  [string]$ConfirmDatabase
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "db-common.ps1")

if (-not (Test-Path $File)) { throw "Backup file not found: $File" }
$db = Get-DbConnection $root $EnvKey
$pgRestore = Find-PgTool "pg_restore"

Write-Host "This replaces ALL data in database '$($db.Database)' on $($db.Host):$($db.Port) with:"
Write-Host "  $File"
$answer = if ($ConfirmDatabase) { $ConfirmDatabase } else { Read-Host "Type the database name to continue" }
if ($answer -cne $db.Database) {
  Write-Host "Cancelled: the name did not match. Nothing was changed."
  exit 1
}

$env:PGPASSWORD = $db.Password
try {
  & $pgRestore --host $db.Host --port $db.Port --username $db.User --dbname $db.Database `
    --clean --if-exists --no-owner --single-transaction --exit-on-error $File
  if ($LASTEXITCODE -ne 0) { throw "pg_restore failed (exit code $LASTEXITCODE). Nothing was changed." }
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
Write-Host "Restore complete: $($db.Database)"
