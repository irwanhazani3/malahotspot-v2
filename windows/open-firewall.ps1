<#
.SYNOPSIS
  Izinkan akses TCP port 8090 dari jaringan lokal (LAN).

.DESCRIPTION
  Membuat aturan firewall inbound jika belum ada. Perlu PowerShell sebagai
  Administrator. Profil yang dipakai: Domain dan Private.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\open-firewall.ps1
#>
$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Jalankan PowerShell sebagai Administrator untuk mengubah aturan firewall.'
}

$ruleName = 'Malahotspot PocketBase 8090'
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue

if ($existing) {
    Write-Host "Aturan '$ruleName' sudah ada."
} else {
    New-NetFirewallRule `
        -DisplayName $ruleName `
        -Direction Inbound `
        -Action Allow `
        -Protocol TCP `
        -LocalPort 8090 `
        -Profile Domain, Private |
        Out-Null
    Write-Host "Aturan '$ruleName' dibuat (TCP 8090, Domain + Private)."
}

Get-NetFirewallRule -DisplayName $ruleName |
    Select-Object DisplayName, Enabled, Direction, Action
