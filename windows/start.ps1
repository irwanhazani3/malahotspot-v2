<#
.SYNOPSIS
  Jalankan Malahotspot (PocketBase) secara native di Windows.

.DESCRIPTION
  Membaca .env di folder project, lalu menjalankan pocketbase.exe dengan
  pb_public, pb_hooks, dan pb_migrations. Output dicatat ke logs\pocketbase-
  YYYYMMDD.log. Script ini tidak memasang service; untuk auto-start pakai
  windows\install-service.ps1.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\start.ps1
#>
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'
$exe = Join-Path $root 'pocketbase.exe'

if (-not (Test-Path -LiteralPath $exe)) {
    throw "pocketbase.exe tidak ditemukan di $root. Unduh PocketBase 0.40.6 for Windows dan letakkan di folder project."
}

# --- Muat .env ke environment proses (child process akan mewarisinya) ---
if (Test-Path -LiteralPath $envFile) {
    foreach ($line in Get-Content -LiteralPath $envFile) {
        $text = $line.Trim()
        if (-not $text -or $text.StartsWith('#') -or $text.StartsWith(';')) { continue }
        if ($text -match '^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') {
            $name = $Matches[1]
            $value = $Matches[2].Trim()
            if ($value.Length -ge 2 -and
                (($value.StartsWith('"') -and $value.EndsWith('"')) -or
                 ($value.StartsWith("'") -and $value.EndsWith("'")))) {
                $value = $value.Substring(1, $value.Length - 2)
            }
            [Environment]::SetEnvironmentVariable($name, $value, 'Process')
        }
    }
} else {
    Write-Warning ".env tidak ditemukan. QR_SECRET akan memakai nilai default 'change-me'."
}

foreach ($folder in @('pb_data', 'backups', 'logs')) {
    $path = Join-Path $root $folder
    if (-not (Test-Path -LiteralPath $path)) {
        New-Item -ItemType Directory -Path $path -Force | Out-Null
    }
}

$logDir = Join-Path $root 'logs'
$logFile = Join-Path $logDir ('pocketbase-' + (Get-Date -Format 'yyyyMMdd') + '.log')
$pbArgs = @(
    'serve',
    ('--dir=' + (Join-Path $root 'pb_data')),
    ('--publicDir=' + (Join-Path $root 'pb_public')),
    ('--hooksDir=' + (Join-Path $root 'pb_hooks')),
    ('--migrationsDir=' + (Join-Path $root 'pb_migrations')),
    '--http=0.0.0.0:8090'
)

Write-Host "Malahotspot siap di http://localhost:8090 (log: $logFile)"

# Native command menulis ke stderr; jangan jadikan itu error terminating.
$oldPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    & $exe @pbArgs 2>&1 | Tee-Object -FilePath $logFile -Append
} finally {
    $ErrorActionPreference = $oldPreference
}

$code = $LASTEXITCODE
if ($null -eq $code) { $code = 0 }
exit $code
