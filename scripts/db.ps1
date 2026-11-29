param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('start', 'stop', 'status')]
  [string]$Action
)

$bin = 'C:\Program Files\PostgreSQL\17\bin'
$data = if ($env:MEMOIRLY_PGDATA) { $env:MEMOIRLY_PGDATA } else { 'C:\Users\Hp\memoirly-data\pgdata' }
$log = Join-Path (Split-Path -Parent $data) 'pg.log'

if (-not (Test-Path $data)) {
  Write-Host "PGDATA not found: $data" -ForegroundColor Red
  exit 1
}

$isUp = $false
& "$bin\pg_isready.exe" -h 127.0.0.1 -p 5433 -U memoirly -d memoirly 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { $isUp = $true }

switch ($Action) {
  'start' {
    if ($isUp) {
      Write-Host 'Memoirly Postgres is already running on 127.0.0.1:5433'
    } else {
      & "$bin\pg_ctl.exe" -D $data -o '-p 5433 -c listen_addresses=127.0.0.1' -l $log start
      if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
      Write-Host "Memoirly Postgres started from $data"
    }
  }
  'stop' {
    if ($isUp) {
      & "$bin\pg_ctl.exe" -D $data stop -m fast
      if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
      Write-Host 'Memoirly Postgres stopped'
    } else {
      Write-Host 'Memoirly Postgres is not running'
    }
  }
  'status' {
    if ($isUp) {
      Write-Host "Memoirly Postgres: RUNNING (127.0.0.1:5433, PGDATA=$data)"
    } else {
      Write-Host "Memoirly Postgres: STOPPED (PGDATA=$data)"
      exit 1
    }
  }
}
