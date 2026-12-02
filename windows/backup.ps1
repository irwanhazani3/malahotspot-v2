<#
.SYNOPSIS
  Backup pb_data ke backups\daily dan backups\weekly (format .zip).

.DESCRIPTION
  Meniru backup.sh: server dihentikan sebentar agar SQLite konsisten, folder
  pb_data dikompres, lalu server dinyalakan kembali. Retensi: 7 harian dan
  4 mingguan. Pakai Task Scheduler untuk menjalankan ini tiap hari.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\backup.ps1
#>
[CmdletBinding()]
param(
    # Jangan nyalakan lagi aplikasi setelah backup (misalnya Will dihentikan).
    [switch]$NoRestart
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root 'pb_data'
$backupRoot = Join-Path $root 'backups'
$dailyDir = Join-Path $backupRoot 'daily'
$weeklyDir = Join-Path $backupRoot 'weekly'
$exePath = Join-Path $root 'pocketbase.exe'
$startScript = Join-Path $root 'windows\start.ps1'
$taskName = 'Malahotspot PocketBase'

if (-not (Test-Path -LiteralPath $source -PathType Container)) {
    throw "pb_data tidak ditemukan: $source"
}
New-Item -ItemType Directory -Path $dailyDir, $weeklyDir -Force | Out-Null

# --- Deteksi aplikasi yang sedang berjalan ---
$exeKey = $exePath.ToLowerInvariant()
$processes = @(Get-CimInstance Win32_Process -Filter "Name='pocketbase.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLowerInvariant() -eq $exeKey })
$wasRunning = $processes.Count -gt 0

$task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
$taskWasRunning = $null -ne $task -and $task.State -eq 'Running'

if ($taskWasRunning) {
    Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
}
foreach ($p in $processes) {
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop } catch { }
}
if ($wasRunning -or $taskWasRunning) {
    Start-Sleep -Seconds 2
}

function Start-App {
    if ($taskWasRunning -and $null -ne $task) {
        Start-ScheduledTask -TaskName $taskName
    } elseif ($wasRunning) {
        $psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $arg = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $startScript
        Start-Process -FilePath $psExe -ArgumentList $arg -WorkingDirectory $root -WindowStyle Hidden | Out-Null
    }
}

try {
    $now = Get-Date
    $timestamp = $now.ToString('yyyyMMdd-HHmmss')
    $dayTag = $now.ToString('yyyyMMdd')

    # Senin pekan ini dipakai sebagai tag snapshot mingguan.
    $dayOfWeek = [int]$now.DayOfWeek
    if ($dayOfWeek -eq 0) { $dayOfWeek = 7 }
    $monday = $now.AddDays(-($dayOfWeek - 1)).Date
    $weekTag = $monday.ToString('yyyy-MM-dd')

    $archive = Join-Path $dailyDir "pb_data-$timestamp.zip"
    Compress-Archive -Path $source -DestinationPath $archive -CompressionLevel Optimal
    Write-Host "Backup harian dibuat: $archive"

    $weekly = Join-Path $weeklyDir "pb_data-$weekTag.zip"
    if (-not (Test-Path -LiteralPath $weekly)) {
        Copy-Item -LiteralPath $archive -Destination $weekly -Force
        Write-Host "Snapshot mingguan: $weekly"
    }

    Get-ChildItem -LiteralPath $dailyDir -Filter 'pb_data-*.zip' -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip 7 |
        Remove-Item -Force -ErrorAction SilentlyContinue

    Get-ChildItem -LiteralPath $weeklyDir -Filter 'pb_data-*.zip' -File |
        Sort-Object LastWriteTime -Descending |
        Select-Object -Skip 4 |
        Remove-Item -Force -ErrorAction SilentlyContinue

    Write-Host 'Backup selesai (7 harian + 4 mingguan terakhir disimpan).'
} finally {
    if (-not $NoRestart) { Start-App }
}
