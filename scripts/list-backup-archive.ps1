# List archived local backups. This script NEVER deletes or moves anything.
$archive = Join-Path $HOME 'memoirly-data\backups\archive'
if (-not (Test-Path -LiteralPath $archive)) {
  Write-Output 'Archive folder does not exist yet — nothing to list.'
  exit 0
}
$files = @(Get-ChildItem -LiteralPath $archive -File | Sort-Object LastWriteTime -Descending)
if ($files.Count -eq 0) {
  Write-Output 'Archive folder is empty.'
  exit 0
}
$files | Select-Object Name, Length, LastWriteTime | Format-Table -AutoSize
$total = ($files | Measure-Object -Property Length -Sum).Sum
Write-Output ("TOTAL_FILES={0} TOTAL_BYTES={1}" -f $files.Count, $total)
Write-Output 'Prune by hand only — this script does not delete anything.'
