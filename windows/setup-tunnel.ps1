<#
.SYNOPSIS
  Siapkan Cloudflare Tunnel sekali jalan: token -> .env.tunnel -> service.

.DESCRIPTION
  Menanyakan TUNNEL_TOKEN tanpa menampilkannya di layar, menyimpannya ke
  .env.tunnel dengan izin hanya untuk user saat ini, lalu memanggil
  install-tunnel.ps1 dan menampilkan status service cloudflared.

  Route hostname tetap diatur di dashboard Cloudflare:
  Networking > Tunnels > pilih tunnel > Routes > Add route >
  Published application > Service URL = http://localhost:8090

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\setup-tunnel.ps1
#>
[CmdletBinding()]
param(
    # Lewati jika cloudflared.exe bukan di folder project.
    [string]$CloudflaredPath
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$envTunnel = Join-Path $root '.env.tunnel'
$installer = Join-Path $PSScriptRoot 'install-tunnel.ps1'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Jalankan PowerShell sebagai Administrator untuk memasang service cloudflared.'
}
if (-not (Test-Path -LiteralPath $installer)) {
    throw "install-tunnel.ps1 tidak ditemukan: $installer"
}

if (-not $CloudflaredPath) {
    $CloudflaredPath = Join-Path $root 'cloudflared.exe'
}
if (-not (Test-Path -LiteralPath $CloudflaredPath)) {
    $fallback = Join-Path $env:ProgramFiles 'Cloudflare\cloudflared.exe'
    if (Test-Path -LiteralPath $fallback) {
        $CloudflaredPath = $fallback
    } else {
        throw "cloudflared.exe tidak ditemukan: $CloudflaredPath. Unduh cloudflared-windows-amd64.exe dan letakkan di folder project."
    }
}

Write-Host 'Tempel TUNNEL_TOKEN dari Cloudflare (One dash > Networking > Tunnels > tunnel > Add a replica).' -ForegroundColor Cyan
Write-Host 'Token tidak akan ditampilkan di layar.' -ForegroundColor Cyan
$secure = Read-Host -AsSecureString 'TUNNEL_TOKEN'
if (-not $secure -or $secure.Length -eq 0) {
    throw 'TUNNEL_TOKEN kosong.'
}
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $token = [Runtime.InteropServices.Marshal]::PtrToStringUni($bstr)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
try {
    if (-not $token.StartsWith('eyJ')) {
        Write-Warning 'Token biasanya dimulai dengan "eyJ". Periksa lagi bila ragu.'
    }

    # Tulis tanpa BOM, ASCII AMAN karena token berbasis base64url.
    [IO.File]::WriteAllText(
        $envTunnel,
        "TUNNEL_TOKEN=$token`r`n",
        (New-Object System.Text.UTF8Encoding -ArgumentList $false)
    )

    # Batasi akses file token hanya untuk user yang menjalankan script.
    try {
        $acl = Get-Acl -LiteralPath $envTunnel
        $acl.SetAccessRuleProtection($true, $false)
        $user = if ($env:USERDOMAIN) { "$env:USERDOMAIN\$env:USERNAME" } else { $env:USERNAME }
        $rule = New-Object Security.AccessControl.FileSystemAccessRule(
            $user, 'FullControl', 'Allow'
        )
        $acl.SetAccessRule($rule)
        Set-Acl -LiteralPath $envTunnel -AclObject $acl
    } catch {
        Write-Warning "Gagal membatasi izin .env.tunnel: $($_.Exception.Message)"
    }
    Write-Host ".env.tunnel tersimpan di $envTunnel" -ForegroundColor Green
} finally {
    $secure.Dispose()
}

Write-Host 'Memasang service cloudflared ...' -ForegroundColor Cyan
& $installer -CloudflaredPath $CloudflaredPath

Write-Host ''
Write-Host 'Status service:' -ForegroundColor Cyan
Get-Service -Name cloudflared | Select-Object Name, Status, StartType
Write-Host ''
Write-Host 'Verifikasi: buka hostname yang sudah didaftarkan di dashboard Cloudflare.'
Write-Host 'Service URL harus http://localhost:8090 dan PocketBase harus sedang berjalan.'
