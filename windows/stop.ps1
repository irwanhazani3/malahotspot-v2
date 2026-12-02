<#
.SYNOPSIS
  Hentikan PocketBase yang berjalan native di Windows.

.DESCRIPTION
  Mendukung dua mode:
  1. Jika service Windows (-ServiceName) sudah terpasang, service dihentikan.
  2. Jika tidak, proses pocketbase.exe yang berjalan dari folder project ini
     akan dihentikan dengan aman.

.EXAMPLE
  .\windows\stop.ps1
  .\windows\stop.ps1 -ServiceName MalahotspotPocketBase
#>
[CmdletBinding()]
param(
    [string]$ServiceName = 'MalahotspotPocketBase'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

try {
    $svc = Get-Service -Name $ServiceName -ErrorAction Stop
    if ($svc.Status -ne 'Stopped') {
        Stop-Service -Name $ServiceName -Force
        $svc.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(20))
    }
    Write-Host "Service $ServiceName dihentikan."
    exit 0
} catch {
    # lanjut ke mode proses
}

$exePath = (Join-Path $root 'pocketbase.exe').ToLowerInvariant()
$targets = @(Get-CimInstance Win32_Process -Filter "Name='pocketbase.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -and $_.ExecutablePath.ToLowerInvariant() -eq $exePath })

if (-not $targets -or $targets.Count -eq 0) {
    Write-Host "Tidak ada proses pocketbase.exe untuk folder ini."
    exit 0
}

foreach ($p in $targets) {
    try {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
        Write-Host "Proses PocketBase dihentikan (PID $($p.ProcessId))."
    } catch {
        Write-Warning "Gagal menghentikan PID $($p.ProcessId): $($_.Exception.Message)"
    }
}
