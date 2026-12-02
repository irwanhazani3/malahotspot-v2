# Jalankan Malahotspot di Windows (Native, tanpa Docker)

Folder ini berisi script PowerShell untuk menjalankan PocketBase langsung di Windows. Cocok untuk PC kecil/kantor yang ingin ringan dan tidak memakai Docker/WSL2.

## Yang dibutuhkan

- Windows 10/11
- [PocketBase v0.40.6 for Windows amd64](https://github.com/pocketbase/pocketbase/releases/tag/v0.40.6) → unduh `pocketbase_0.40.6_windows_amd64.zip`, ekstrak `pocketbase.exe` ke folder project (sejajar dengan `pb_public`, `pb_hooks`, `pb_migrations`).
- Folder project yang sudah berisi `pb_data`, `.env`, `pb_public`, `pb_hooks`, `pb_migrations`.
- PowerShell (bawaan Windows).

> **Penting:** salin `pb_data` hanya saat server lama dimatikan. Jangan commit `.env`, `pb_data`, `backups`, atau `pocketbase.exe`.

## Struktur yang diharapkan

```text
malahotspot-v2\
  pocketbase.exe
  .env
  pb_data\
  pb_public\
  pb_hooks\
  pb_migrations\
  backups\
  windows\
    start.ps1
    stop.ps1
    backup.ps1
    install-service.ps1
    install-tunnel.ps1
```

## 1. Siapkan `.env`

Salin `.env.example` menjadi `.env`, lalu isi minimal:

```env
QR_SECRET=isi-secret-acak-panjang
SHEETS_WEBHOOK_URL=
SHEETS_WEBHOOK_TOKEN=
APP_URL=http://localhost:8090
```

Catatan:
- `SHEETS_WEBHOOK_URL` dan `SHEETS_WEBHOOK_TOKEN` opsional di sini jika Anda sudah mengisinya lewat menu **Pengaturan → Sinkron Google Sheets**. Nilai di menu mengalahkan env.
- `start.ps1` membaca `.env` saat dijalankan, lalu meneruskannya ke PocketBase.

## 2. Jalankan manual

Buka PowerShell di folder project:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\start.ps1
```

Buka `http://localhost:8090`.

Untuk akses dari HP/PC lain di LAN yang sama, izinkan port 8090 di Windows Firewall. Jalankan PowerShell **sebagai Administrator**:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\open-firewall.ps1
```

Atau buat aturannya manual:

```powershell
New-NetFirewallRule -DisplayName "Malahotspot PocketBase 8090" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8090
```

## 3. Hentikan

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\stop.ps1
```

Script ini menghentikan service `MalahotspotPocketBase` bila ada, atau proses `pocketbase.exe` yang berjalan dari folder project ini.

## 4. Auto-start saat login

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-service.ps1
```

Script membuat Task Scheduler bernama **Malahotspot PocketBase** yang berjalan saat user login. Tidak butuh Administrator.

Perintah berguna:

```powershell
Start-ScheduledTask -TaskName "Malahotspot PocketBase"
Stop-ScheduledTask  -TaskName "Malahotspot PocketBase"
Unregister-ScheduledTask -TaskName "Malahotspot PocketBase" -Confirm:$false
```

> Jika ingin berjalan sebelum user login, ubah trigger menjadi `-AtStartup` dan daftarkan dengan hak Administrator. Untuk kasus itu, NSSM/Windows Service juga bisa dipakai, tetapi Task Scheduler bawaan sudah cukup untuk sebagian besar kebutuhan.

## 5. Backup harian

Backup otomatis `pb_data` (retensi 7 harian + 4 mingguan, format `.zip`):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\backup.ps1
```

Script berhenti sebentar, mengompres `pb_data`, lalu menyalakan ulang jika sebelumnya berjalan. Untuk menjadwalkan tiap hari jam 02:00:

```powershell
$root = (Get-Location).Path
$action = New-ScheduledTaskAction `
  -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$root\windows\backup.ps1`"" `
  -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At 2:00am
Register-ScheduledTask -TaskName "Malahotspot Backup" -Action $action -Trigger $trigger -Force
```

Simpan arsip backup ke drive lain/flashdisk/cloud juga; jangan hanya di disk yang sama.

## 6. Cloudflare Tunnel (opsional, domain publik)

1. Unduh `cloudflared-windows-amd64.exe`, rename menjadi `cloudflared.exe`, letakkan di folder project (atau catat path-nya).
2. Buat tunnel di Cloudflare Zero Trust, arahkan hostname ke `http://localhost:8090`.
3. Buat file `.env.tunnel` di folder project:

   ```env
   TUNNEL_TOKEN=token-dari-cloudflare
   ```

4. Jalankan PowerShell **sebagai Administrator**:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-tunnel.ps1
   ```

5. Cek:

   ```powershell
   Get-Service cloudflared
   ```

> Jangan commit `.env.tunnel` atau `cloudflared.exe`.

## 7. Update aplikasi

1. Backup dulu: `.\windows\backup.ps1 -NoRestart`
2. Hentikan: `.\windows\stop.ps1`
3. Salin file baru (`pb_public`, `pb_hooks`, `pb_migrations`, `windows`, dll). **Jangan timpa `pb_data` dan `.env`.**
4. Jika ada update PocketBase, ganti `pocketbase.exe` dengan versi yang sama seperti yang diuji.
5. Start lagi: `.\windows\start.ps1` atau `Start-ScheduledTask -TaskName "Malahotspot PocketBase"`.

## Pemecahan masalah

- **Port 8090 sudah dipakai**: hentikan aplikasi lain atau ubah argumen `--http=0.0.0.0:8090` di `start.ps1`.
- **`pocketbase.exe` tidak ditemukan**: pastikan file ada di folder project, bukan di `windows/`.
- **QR_SECRET masih default**: isi `.env` lalu restart.
- **Tidak bisa diakses dari HP**: cek firewall TCP 8090 dan pastikan HP satu jaringan.
- **Database lambat / error aneh**: pastikan `pb_data` di disk lokal (NTFS), bukan flashdisk/network share. Kecualikan folder project dari pemindaian real-time antivirus bila perlu.
- **Log**: lihat `logs\pocketbase-YYYYMMDD.log`.
