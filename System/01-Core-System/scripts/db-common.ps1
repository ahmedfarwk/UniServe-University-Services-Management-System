# Shared helpers for backup-db.ps1 and restore-db.ps1. Dot-source this file.
# Reads connection details from .env; the password is only ever placed in the
# PGPASSWORD variable of this PowerShell process and removed afterwards.

function Find-PgTool([string]$Name) {
  $command = Get-Command $Name -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  $candidates = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\$Name.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending
  if ($candidates) { return $candidates[0].FullName }
  throw "$Name was not found. Add PostgreSQL's bin folder to PATH, then open a new terminal."
}

function Read-DotEnvValue([string]$Root, [string]$Key) {
  $envFile = Join-Path $Root ".env"
  if (-not (Test-Path $envFile)) { throw ".env was not found. Copy .env.example to .env first." }
  foreach ($line in Get-Content $envFile) {
    if ($line -match "^\s*$Key\s*=\s*(.*)\s*$") {
      return $Matches[1].Trim().Trim('"').Trim("'")
    }
  }
  throw "$Key is not set in .env."
}

function Get-DbConnection([string]$Root, [string]$Key) {
  $uri = [Uri](Read-DotEnvValue $Root $Key)
  if ($uri.Scheme -notin @("postgres", "postgresql")) { throw "$Key is not a postgresql:// URL." }
  $userInfo = $uri.UserInfo.Split(":", 2)
  $port = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
  return [pscustomobject]@{
    Host     = $uri.Host
    Port     = $port
    User     = [Uri]::UnescapeDataString($userInfo[0])
    Password = if ($userInfo.Count -gt 1) { [Uri]::UnescapeDataString($userInfo[1]) } else { "" }
    Database = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart("/"))
  }
}
