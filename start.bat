@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

if not exist ".env" (
  echo [Malahotspot] .env tidak ditemukan. Salin .env.example menjadi .env lalu isi nilainya.
  exit /b 1
)

rem Muat variabel dari .env (baris komentar dan baris kosong diabaikan).
for /f "usebackq eol=# tokens=1,* delims==" %%A in (".env") do (
  set "KEY=%%A"
  set "VAL=%%B"
  if defined KEY if defined VAL set "!KEY!=!VAL!"
)

if not exist "pocketbase.exe" (
  echo [Malahotspot] pocketbase.exe tidak ditemukan.
  echo Download PocketBase 0.40.6 for Windows, lalu letakkan pocketbase.exe di folder ini.
  exit /b 1
)

echo [Malahotspot] Menjalankan server di http://localhost:8090
echo [Malahotspot] Tekan Ctrl+C untuk menghentikan.
pocketbase.exe serve --dir .\pb_data --publicDir .\pb_public --migrationsDir .\pb_migrations --hooksDir .\pb_hooks --http 0.0.0.0:8090

endlocal
