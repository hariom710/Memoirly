# LOCAL test database reset ONLY. Never runs against production/non-localhost.
# Takes a pg_dump before touching anything. Invoke with: pnpm db:reset-test
$ErrorActionPreference = 'Stop'

if ($env:NODE_ENV -eq 'production') {
  throw 'db:reset-test refuses to run with NODE_ENV=production.'
}

$url = $env:DATABASE_URL
if (-not $url) {
  throw 'Set DATABASE_URL to your LOCAL database before running db:reset-test.'
}
try {
  $uri = [Uri]$url
} catch {
  throw 'DATABASE_URL is not a valid URL.'
}
if ($uri.Scheme -notin @('postgres', 'postgresql')) {
  throw 'db:reset-test only accepts a postgres:// DATABASE_URL.'
}
if ($uri.Host -notin @('localhost', '127.0.0.1', '::1')) {
  throw "db:reset-test refuses non-local host '$($uri.Host)'."
}
$database = $uri.AbsolutePath.Trim('/')
if (-not $database) {
  throw 'DATABASE_URL must include a database name.'
}

$answer = Read-Host "Reset LOCAL database '$database' on $($uri.Host):$($uri.Port)? Type RESET to continue"
if ($answer -ne 'RESET') {
  Write-Output 'Cancelled — nothing was changed.'
  exit 0
}

$pgRoot = 'C:\Program Files\PostgreSQL\17\bin'
$dumpCmd = Get-Command pg_dump -ErrorAction SilentlyContinue
$psqlCmd = Get-Command psql -ErrorAction SilentlyContinue
$dumpExe = if ($dumpCmd) { $dumpCmd.Source } else { Join-Path $pgRoot 'pg_dump.exe' }
$psqlExe = if ($psqlCmd) { $psqlCmd.Source } else { Join-Path $pgRoot 'psql.exe' }

$userInfo = $uri.UserInfo.Split(':', 2)
$dbUser = if ($userInfo.Length -gt 0) { [Uri]::UnescapeDataString($userInfo[0]) } else { '' }
if ($userInfo.Length -gt 1) { $env:PGPASSWORD = [Uri]::UnescapeDataString($userInfo[1]) }

$backupDir = Join-Path $HOME 'memoirly-data'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$dumpFile = Join-Path $backupDir ("memoirly-test-backup-" + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump')

& $dumpExe --format=custom --file=$dumpFile --host=$($uri.Host) --port=$($uri.Port) --username=$dbUser $database
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $dumpFile)) {
  throw 'pg_dump failed — the database was NOT reset.'
}
Write-Output "Dump saved to $dumpFile"

& $psqlExe --host=$($uri.Host) --port=$($uri.Port) --username=$dbUser --dbname=$database --command='DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
if ($LASTEXITCODE -ne 0) {
  throw 'Reset failed after the dump was taken; the dump is still available.'
}
Write-Output 'Local test database reset. Run pnpm db:migrate to recreate the schema.'
