<#
.SYNOPSIS
  Pasang Cloudflare Tunnel sebagai service Windows untuk akses domain publik.

.DESCRIPTION
  Membaca TUNNEL_TOKEN dari environment atau dari .env.tunnel di folder project,
  lalu mendaftarkan service cloudflared. Konfigurasi tunnel di dashboard harus
  mengarah ke http://localhost:8090 (bukan pocketbase:8090 seperti di Docker).

.EXAMPLE
  # Simpan dulu .env.tunnel berisi: TUNNEL_TOKEN=xxxx
  powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-tunnel.ps1
#>
[CmdletBinding()]
param(
    [string]$CloudflaredPath
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
if (-not $CloudflaredPath) {
    $CloudflaredPath = Join-Path $root 'cloudflared.exe'
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Jalankan PowerShell sebagai Administrator untuk memasang service cloudflared.'
}

# --- Ambil token ---
$token = $env:TUNNEL_TOKEN
$envTunnel = Join-Path $root '.env.tunnel'
if (-not $token -and (Test-Path -LiteralPath $envTunnel)) {
    foreach ($line in Get-Content -LiteralPath $envTunnel) {
        $text = $line.Trim()
        if ($text -match '^\s*TUNNEL_TOKEN\s*=\s*(.*?)\s*$') {
            $token = $Matches[1].Trim('"', "'")
            break
        }
    }
}
if (-not $token) {
    throw 'TUNNEL_TOKEN tidak ditemukan. Isi .env.tunnel atau environment variable TUNNEL_TOKEN.'
}
if (-not (Test-Path -LiteralPath $CloudflaredPath)) {
    $fallback = Join-Path $env:ProgramFiles 'Cloudflare\cloudflared.exe'
    if (Test-Path -LiteralPath $fallback) {
        $CloudflaredPath = $fallback
    } else {
        throw "cloudflared.exe tidak ditemukan: $CloudflaredPath"
    }
}

# Pasang ulang agar token lama tidak tertinggal. Token tidak dicetak ke layar.
& $CloudflaredPath service uninstall 2>$null | Out-Null
& $CloudflaredPath service install $token
if ($LASTEXITCODE -ne 0) {
    throw "Gagal memasang service cloudflared (kode $LASTEXITCODE)."
}

Start-Service -Name cloudflared -ErrorAction SilentlyContinue
Get-Service -Name cloudflared
Write-Host 'Cloudflared tunnel terpasang. Pastikan hostname di dashboard mengarah ke http://localhost:8090.'
