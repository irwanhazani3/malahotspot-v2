<#
.SYNOPSIS
  Pasang auto-start PocketBase lewat Task Scheduler (bawaan Windows).

.DESCRIPTION
  Mendaftarkan windows\start.ps1 agar berjalan saat user login. Tidak perlu
  NSSM / winsw dan tidak perlu hak Administrator untuk akun sendiri.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-service.ps1
#>
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$startScript = Join-Path $root 'windows\start.ps1'
$taskName = 'Malahotspot PocketBase'

if (-not (Test-Path -LiteralPath $startScript)) {
    throw "start.ps1 tidak ditemukan: $startScript"
}

$powershellExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
if (-not (Test-Path -LiteralPath $powershellExe)) {
    $powershellExe = (Get-Command powershell.exe -ErrorAction Stop).Source
}

$user = if ($env:USERDOMAIN) { "$env:USERDOMAIN\$env:USERNAME" } else { $env:USERNAME }
$argument = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $startScript

$action = New-ScheduledTaskAction -Execute $powershellExe -Argument $argument -WorkingDirectory $root
# AtLogOn tidak perlu Administrator. Untuk jalan sebelum login, ganti ke
# -AtStartup dan daftarkan dengan RunLevel Highest (perlu Administrator).
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask `
    -TaskName $taskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description 'Jalankan aplikasi Malahotspot (PocketBase) saat user login.' `
    -Force | Out-Null

Write-Host "Task '$taskName' terdaftar."
Write-Host "Mulai sekarang: Start-ScheduledTask -TaskName '$taskName'"
Write-Host "Hapus nanti : Unregister-ScheduledTask -TaskName '$taskName' -Confirm:`$false"
