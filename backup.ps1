# Backup pb_data ala backup.sh, untuk Windows.
# Pemakaian: powershell -ExecutionPolicy Bypass -File .\backup.ps1 [folder-backup]
param([string]$BackupDir = (Join-Path $PSScriptRoot 'backups'))

$ErrorActionPreference = 'Stop'
$src = Join-Path $PSScriptRoot 'pb_data'
if (-not (Test-Path $src)) { throw "pb_data tidak ditemukan: $src" }

$daily = Join-Path $BackupDir 'daily'
$weekly = Join-Path $BackupDir 'weekly'
New-Item -ItemType Directory -Force -Path $daily, $weekly | Out-Null

$ts = Get-Date -Format 'yyyyMMdd-HHmmss'
$archive = Join-Path $daily "pb_data-$ts.zip"
Compress-Archive -Path $src -DestinationPath $archive -Force
Write-Host "Backup dibuat: $archive"

# Snapshot mingguan: satu file per Senin.
$dow = [int](Get-Date).DayOfWeek
if ($dow -eq 0) { $dow = 7 }
$monday = (Get-Date).Date.AddDays(1 - $dow)
$weekTag = $monday.ToString('yyyyMMdd')
$weekArchive = Join-Path $weekly "pb_data-$weekTag.zip"
if (-not (Test-Path $weekArchive)) {
  Copy-Item $archive $weekArchive
  Write-Host "Snapshot mingguan: $weekArchive"
}

# Retensi: 7 backup harian, 4 mingguan.
Get-ChildItem -Path $daily -Filter 'pb_data-*.zip' -File |
  Sort-Object LastWriteTime -Descending | Select-Object -Skip 7 | Remove-Item -Force
Get-ChildItem -Path $weekly -Filter 'pb_data-*.zip' -File |
  Sort-Object LastWriteTime -Descending | Select-Object -Skip 4 | Remove-Item -Force

Write-Host 'Backup selesai.'
