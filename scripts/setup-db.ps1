<#
.SYNOPSIS
  Creates the UniServe PostgreSQL role and databases on this computer.

.DESCRIPTION
  Creates (only if missing):
    - role     uniserve_app  (can log in; not a superuser; cannot create roles or databases)
    - database uniserve        (the app's data)
    - database uniserve_test   (automated tests)
    - database uniserve_shadow (scratch database Prisma uses when creating migrations)
  All three databases are owned by uniserve_app.

  Passwords are typed by you at hidden prompts. They are passed to psql only through
  standard input and the PGPASSWORD variable of that single process. They are never
  written to disk, never placed on a command line, and never printed.

  Safe to run more than once.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1
#>
[CmdletBinding()]
param(
  [string]$HostName = "localhost",
  [int]$Port = 5432,
  [string]$SuperUser = "postgres"
)

$ErrorActionPreference = "Stop"
$AppRole = "uniserve_app"
$Databases = @("uniserve", "uniserve_test", "uniserve_shadow")

function Find-Psql {
  $command = Get-Command psql -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  $candidates = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending
  if ($candidates) { return $candidates[0].FullName }
  throw "psql was not found. Install PostgreSQL and add its bin folder to PATH, then open a new terminal."
}

function ConvertTo-PlainText([Security.SecureString]$Secure) {
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function Invoke-Psql([string]$Sql, [string]$Password) {
  # SQL goes through standard input, so nothing secret appears in the process list.
  $previous = $env:PGPASSWORD
  try {
    $env:PGPASSWORD = $Password
    $output = $Sql | & $script:Psql -X -q -t -A -v ON_ERROR_STOP=1 -h $HostName -p $Port -U $SuperUser -d postgres 2>&1
    if ($LASTEXITCODE -ne 0) {
      throw "psql failed: $($output | Out-String)"
    }
    return ($output | Out-String).Trim()
  }
  finally {
    $env:PGPASSWORD = $previous
  }
}

function Format-SqlLiteral([string]$Value) {
  return "'" + $Value.Replace("'", "''") + "'"
}

$script:Psql = Find-Psql
Write-Host "Using psql: $script:Psql"

$superPassword = ConvertTo-PlainText (Read-Host "Password of the PostgreSQL '$SuperUser' superuser" -AsSecureString)

try {
  $roleExists = (Invoke-Psql "SELECT 1 FROM pg_roles WHERE rolname = '$AppRole';" $superPassword) -eq "1"
}
catch {
  Write-Host "Could not connect as '$SuperUser'. Check that the PostgreSQL service is running and the password is correct." -ForegroundColor Red
  exit 1
}

if ($roleExists) {
  Write-Host "Role '$AppRole' already exists (password unchanged)."
}
else {
  while ($true) {
    $first = ConvertTo-PlainText (Read-Host "Choose a password for '$AppRole' (12+ characters)" -AsSecureString)
    $second = ConvertTo-PlainText (Read-Host "Type the same password again" -AsSecureString)
    if ($first -ne $second) { Write-Host "The passwords do not match. Try again." -ForegroundColor Yellow; continue }
    if ($first.Length -lt 12) { Write-Host "Use at least 12 characters. Try again." -ForegroundColor Yellow; continue }
    break
  }
  Invoke-Psql "CREATE ROLE $AppRole LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD $(Format-SqlLiteral $first);" $superPassword | Out-Null
  $first = $null; $second = $null
  Write-Host "Created role '$AppRole'."
}

foreach ($database in $Databases) {
  $exists = (Invoke-Psql "SELECT 1 FROM pg_database WHERE datname = '$database';" $superPassword) -eq "1"
  if ($exists) {
    Write-Host "Database '$database' already exists."
  }
  else {
    Invoke-Psql "CREATE DATABASE $database OWNER $AppRole ENCODING 'UTF8';" $superPassword | Out-Null
    Write-Host "Created database '$database'."
  }
}

$superPassword = $null

Write-Host ""
Write-Host "Done. Put these lines in your .env file, replacing <password> with the '$AppRole' password:" -ForegroundColor Green
Write-Host "DATABASE_URL=`"postgresql://${AppRole}:<password>@${HostName}:${Port}/uniserve`""
Write-Host "DATABASE_URL_TEST=`"postgresql://${AppRole}:<password>@${HostName}:${Port}/uniserve_test`""
Write-Host "DATABASE_URL_SHADOW=`"postgresql://${AppRole}:<password>@${HostName}:${Port}/uniserve_shadow`""
Write-Host "If the password contains characters such as @ : / ? # %, write them URL-encoded (for example @ becomes %40)."
