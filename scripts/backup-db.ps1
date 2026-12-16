<#
.SYNOPSIS
  Backs up a UniServe database to backups\ (SNFR-06).

.DESCRIPTION
  Runs pg_dump in PostgreSQL's compressed custom format. Read-only: the database
  is not changed. The backups\ folder is ignored by Git.
  Connection details come from .env (DATABASE_URL by default).

.EXAMPLE
  npm run db:backup
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\backup-db.ps1 -EnvKey DATABASE_URL_TEST
#>
[CmdletBinding()]
param([string]$EnvKey = "DATABASE_URL")

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot "db-common.ps1")

$db = Get-DbConnection $root $EnvKey
$pgDump = Find-PgTool "pg_dump"
$folder = Join-Path $root "backups"
New-Item -ItemType Directory -Force $folder | Out-Null
$file = Join-Path $folder ("{0}-{1}.dump" -f $db.Database, (Get-Date -Format "yyyyMMdd-HHmmss"))

$env:PGPASSWORD = $db.Password
try {
  & $pgDump --host $db.Host --port $db.Port --username $db.User --format custom --no-owner --file $file $db.Database
  if ($LASTEXITCODE -ne 0) { throw "pg_dump failed (exit code $LASTEXITCODE)." }
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

$size = [Math]::Round((Get-Item $file).Length / 1KB, 1)
Write-Host "Backup saved: backups\$(Split-Path -Leaf $file) ($size KB)"
