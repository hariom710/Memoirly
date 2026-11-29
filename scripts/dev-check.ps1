$bin = 'C:\Program Files\PostgreSQL\17\bin'
& "$bin\pg_isready.exe" -h 127.0.0.1 -p 5433 -U memoirly -d memoirly 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Memoirly local database is NOT running. Start it with: pnpm db:start' -ForegroundColor Red
  exit 1
}
Write-Host 'Memoirly local database is running on 127.0.0.1:5433' -ForegroundColor Green
