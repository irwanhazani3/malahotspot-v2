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

## 6. Cloudflare Tunnel (domain publik dengan URL tetap)

Tunnel membuat alamat seperti `https://hotspot.example.com` tetap sama walaupun IP internet berubah. Tidak perlu membuka port 8090 di router/firewall; `cloudflared` hanya membuat koneksi keluar (port `7844`).

### 6.1 Siapkan domain di Cloudflare

1. Domain harus sudah ditambahkan ke akun Cloudflare (nameserver diarahkan ke Cloudflare).
2. Buka **One dash → Networking → Tunnels** <https://dash.cloudflare.com/?to=/:account/tunnels>, pilih **Create a tunnel**, beri nama misalnya `malahotspot`, lalu **Create Tunnel**.
3. Di halaman tunnel, salin perintah instalasi Windows yang berisi token (klik **Add a replica** / **Copy install command**). Token adalah string panjang `eyJ...`. **Jangan jalankan perintah itu langsung** — token akan disimpan lewat file `.env.tunnel` pada langkah 6.3.

### 6.2 Pasang cloudflared di Windows

Unduh `cloudflared-windows-amd64.exe` dari <https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/>, rename menjadi `cloudflared.exe`, dan letakkan di folder project (sejajar dengan `pocketbase.exe`).

Script juga mencari fallback di `%ProgramFiles%\Cloudflare\cloudflared.exe` bila file tidak ada di folder project.

### 6.3 Simpan token dan pasang service (cara cepat)

Jalankan PowerShell **sebagai Administrator** di folder project:

```powershell
cd C:\malahotspot
powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\setup-tunnel.ps1
```

Script akan:

1. Meminta `TUNNEL_TOKEN` tanpa menampilkannya di layar.
2. Menyimpannya ke `.env.tunnel` (izin dibatasi hanya untuk user saat ini).
3. Memanggil `install-tunnel.ps1` untuk mendaftarkan service Windows.
4. Menampilkan status `cloudflared`.

Cara manual (opsional): buat sendiri `.env.tunnel` berisi
`TUNNEL_TOKEN=eyJ...token-panjang-dari-dashboard...`, lalu jalankan
`powershell -NoProfile -ExecutionPolicy Bypass -File .\windows\install-tunnel.ps1`.

### 6.4 Daftarkan route ke aplikasi

Di tunnel yang sama, buka tab **Routes** (atau **Public Hostname** pada dashboard lama) → **Add route** → **Published application**:

- **Subdomain**: `hotspot`
- **Domain**: `example.com`
- **Service URL**: `http://localhost:8090`  ← localhost dari sudut pandang PC Windows

Simpan. Status tunnel harus berubah menjadi **Healthy**.

### 6.5 Cek

```powershell
Get-Service cloudflared
sc query cloudflared
```

Lalu buka `https://hotspot.example.com`. Pastikan aplikasi PocketBase juga sedang berjalan (`start.ps1` atau Task Scheduler).

Ganti hostname/token nanti tanpa prompt: perbarui route di dashboard, lalu
`Restart-Service cloudflared`. Untuk token baru, jalankan ulang `setup-tunnel.ps1`.

### 6.6 Lindungi akses

Tunnel membuat aplikasi bisa diakses siapa pun di internet. Disarankan salah satu:

- Buat **Cloudflare Access application** untuk hostname tersebut dengan policy email/PIN.
- Atau tetap mengandalkan login admin PocketBase dan ganti password default.

> Jangan commit `.env.tunnel` atau `cloudflared.exe`. Jika token bocor, siapa pun bisa menjalankan tunnel atas nama akun Anda — hapus dan buat ulang token di dashboard.
>
> Perubahan `TUNNEL_TOKEN`/route tidak perlu restart PocketBase, cukup restart service `cloudflared`.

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
