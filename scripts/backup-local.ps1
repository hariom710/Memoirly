# LOCAL database backup only. Never touches a remote/non-localhost database.
# Run manually or from your own scheduler (this repo does not schedule anything).
# Older dumps are MOVED to an archive folder, never deleted.
$ErrorActionPreference = 'Stop'

$url = $env:DATABASE_URL
if (-not $url) {
  throw 'Set DATABASE_URL to your LOCAL database before running db:backup.'
}
try {
  $uri = [Uri]$url
} catch {
  throw 'DATABASE_URL is not a valid URL.'
}
if ($uri.Host -notin @('localhost', '127.0.0.1', '::1')) {
  throw "db:backup refuses non-local host '$($uri.Host)'."
}
$database = $uri.AbsolutePath.Trim('/')
if (-not $database) {
  throw 'DATABASE_URL must include a database name.'
}

$pgRoot = 'C:\Program Files\PostgreSQL\17\bin'
$dumpCmd = Get-Command pg_dump -ErrorAction SilentlyContinue
$dumpExe = if ($dumpCmd) { $dumpCmd.Source } else { Join-Path $pgRoot 'pg_dump.exe' }
$userInfo = $uri.UserInfo.Split(':', 2)
$dbUser = if ($userInfo.Length -gt 0) { [Uri]::UnescapeDataString($userInfo[0]) } else { '' }
if ($userInfo.Length -gt 1) { $env:PGPASSWORD = [Uri]::UnescapeDataString($userInfo[1]) }

$backupDir = Join-Path $HOME 'memoirly-data\backups'
$archiveDir = Join-Path $backupDir 'archive'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
New-Item -ItemType Directory -Force -Path $archiveDir | Out-Null

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dumpFile = Join-Path $backupDir "memoirly-$stamp.dump"
& $dumpExe --format=custom --file=$dumpFile --host=$($uri.Host) --port=$($uri.Port) --username=$dbUser $database
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $dumpFile)) {
  throw "pg_dump failed: $dumpFile"
}

# Keep the newest 7 dumps in the main folder; move older ones aside instead of deleting.
$dumps = Get-ChildItem -LiteralPath $backupDir -Filter 'memoirly-*.dump' -File | Sort-Object LastWriteTime -Descending
foreach ($old in $dumps | Select-Object -Skip 7) {
  $target = Join-Path $archiveDir $old.Name
  if (Test-Path -LiteralPath $target) {
    $target = Join-Path $archiveDir ("$($old.BaseName)-$($old.LastWriteTime.ToString('yyyyMMddHHmmss'))$($old.Extension)")
  }
  Move-Item -LiteralPath $old.FullName -Destination $target
}

Write-Output "BACKUP=$dumpFile"
