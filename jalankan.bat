@echo off
REM ============================================================
REM  Jastip China (Next.js) - jalankan aplikasi + scheduler kurs (sekali klik)
REM  1. Nyalakan Laragon dulu (Start All, minimal MySQL).
REM  2. Klik dua kali file ini. Biarkan jendela-jendelanya terbuka
REM     selama aplikasi dipakai.
REM  3. Kalau Tailscale terhubung, tim bisa membuka
REM     http://<nama-mesin-tailscale>:8000 (hanya dari jaringan Tailscale,
REM     tidak dari Wi-Fi/LAN).
REM  Cek tanpa membuka browser/server/scheduler:  jalankan.bat cek
REM ============================================================
setlocal
title Jastip China - server (jangan ditutup)
cd /d "%~dp0"

REM Port 8000: alamat tim sejak pindah dari versi Laravel (docs\PERPINDAHAN.md, selesai 12 November 2026).
set "PORT=8000"
set "URL=http://localhost:%PORT%"

REM --- Node.js, dependency, dan .env ---
where node >nul 2>&1
if errorlevel 1 (
    echo [GAGAL] Node.js tidak ditemukan. Pasang Node.js 20 atau lebih baru, lalu jalankan file ini lagi.
    pause
    exit /b 1
)
for /f "delims=" %%V in ('node -v') do echo Node     : %%V
if not exist "node_modules\next" (
    echo [GAGAL] Dependency belum terpasang. Jalankan "npm install" sekali di folder ini.
    pause
    exit /b 1
)
if not exist ".env" (
    echo [GAGAL] File .env belum ada. Salin .env.example menjadi .env lalu isi nilainya ^(lihat README^).
    pause
    exit /b 1
)

REM --- MySQL menyala dan struktur database terbaru? ---
call npx prisma migrate status >"%TEMP%\jastip-china-db.txt" 2>&1
if errorlevel 1 (
    echo [GAGAL] Database belum bisa dipakai. Pesan dari Prisma:
    echo.
    type "%TEMP%\jastip-china-db.txt"
    echo.
    echo         - MySQL mati: buka Laragon lalu klik "Start All", kemudian jalankan file ini lagi.
    echo         - Ada migrasi yang belum diterapkan: jalankan "npx prisma migrate deploy".
    del /q "%TEMP%\jastip-china-db.txt" >nul 2>&1
    pause
    exit /b 1
)
del /q "%TEMP%\jastip-china-db.txt" >nul 2>&1
echo Database : OK

REM --- Build: hanya bila belum ada atau kode lebih baru dari hasil build ---
node scripts\perlu-build.mjs
set "PERLU_BUILD=%ERRORLEVEL%"
if "%PERLU_BUILD%"=="0" echo Build    : hasil build OK

REM --- Server lama masih jalan dengan build usang? ---
REM 0 = server tidak jalan, 1 = jalan dengan build terbaru,
REM 2 = jalan tetapi kode lebih baru dari build, atau server dinyalakan sebelum build terakhir.
powershell -NoProfile -Command "$p = @(Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Where-Object { $_.CommandLine -match 'server\.mjs -p %PORT%\b' }); if (-not $p.Count) { exit 0 }; $b = Get-Item '.next\BUILD_ID' -ErrorAction SilentlyContinue; if ($env:PERLU_BUILD -ne '0' -or -not $b -or @($p | Where-Object { $_.CreationDate -lt $b.LastWriteTime }).Count) { exit 2 }; exit 1" >nul 2>&1
set "SERVER_STATUS=%ERRORLEVEL%"

if /i "%~1"=="cek" (
    if not "%PERLU_BUILD%"=="0" echo [PERINGATAN] Perlu "npm run build". Akan dijalankan otomatis saat file ini dibuka tanpa "cek".
    if "%SERVER_STATUS%"=="2" echo [PERINGATAN] Server yang sedang jalan memakai build lama. Buka file ini tanpa "cek" untuk memperbaruinya.
) else (
    if "%SERVER_STATUS%"=="2" (
        echo Server   : masih memakai build lama, dihentikan dulu untuk diperbarui...
        REM Judul jendela ini diganti sementara supaya berhenti.bat tidak ikut menutupnya.
        title Jastip China - memperbarui
        call "%~dp0berhenti.bat" diam
        title Jastip China - server ^(jangan ditutup^)
    )
    if not "%PERLU_BUILD%"=="0" (
        echo Build    : menjalankan npm run build, tunggu sebentar...
        call npm run build
        if errorlevel 1 (
            echo [GAGAL] Build gagal. Lihat pesan di atas.
            pause
            exit /b 1
        )
    )
)

REM --- Tailscale: IP diambil otomatis (bisa berubah), jangan ditulis manual ---
set "TS="
set "TSIP="
set "TSNAMA="
if exist "%ProgramFiles%\Tailscale\tailscale.exe" set "TS=%ProgramFiles%\Tailscale\tailscale.exe"
if not defined TS for /f "delims=" %%P in ('where tailscale 2^>nul') do if not defined TS set "TS=%%P"
if defined TS (
    for /f "delims=" %%I in ('""%TS%" ip -4 2>nul"') do if not defined TSIP set "TSIP=%%I"
)
if defined TSIP (
    echo %TSIP%| findstr /b /c:"100." >nul || set "TSIP="
)
if defined TSIP (
    for /f "tokens=1,2" %%A in ('""%TS%" status 2>nul"') do if "%%A"=="%TSIP%" if not defined TSNAMA set "TSNAMA=%%B"
)
if not defined TSNAMA set "TSNAMA=%TSIP%"

REM Server hanya mendengarkan di localhost + IP Tailscale, tidak pernah 0.0.0.0.
set "HOSTS=127.0.0.1,::1"
if defined TSIP (
    set "HOSTS=127.0.0.1,::1,%TSIP%"
    echo Tailscale: %TSIP% ^(%TSNAMA%^) terhubung
    REM Link invoice di pesan WA selalu memakai alamat tim, walau admin membuka dari localhost (SPEC 11.13).
    set "INVOICE_BASE_URL=http://%TSNAMA%:%PORT%"
) else (
    echo.
    echo [INFO] Tailscale belum terpasang, belum login, atau belum terhubung.
    echo        Akses tim lewat Tailscale TIDAK dinyalakan. Aplikasi tetap jalan lokal di %URL%
    echo        Untuk tim: buka aplikasi Tailscale, login, pastikan statusnya "Connected",
    echo        lalu tutup jendela ini dan jalankan file ini lagi.
    echo.
)

REM --- Ambil kurs sekarang (kalau API gagal, Mode Fallback tetap jalan) ---
call npm run --silent kurs:fetch

if /i "%~1"=="cek" (
    echo.
    echo Pemeriksaan selesai.
    exit /b 0
)

REM --- Scheduler kurs di jendela terpisah (sekali saja, tidak dobel) ---
powershell -NoProfile -Command "if (Get-CimInstance Win32_Process -Filter \"Name = 'node.exe' AND CommandLine LIKE '%%kurs-scheduler%%'\") { exit 0 } else { exit 1 }" >nul 2>&1
if errorlevel 1 (
    start "Jastip China - scheduler kurs (jangan ditutup)" cmd /k npm run kurs:scheduler
    echo Scheduler: dinyalakan di jendela "Jastip China - scheduler kurs"
) else (
    echo Scheduler: sudah berjalan
)

REM --- Server sudah berjalan? Cukup buka browser ---
curl -s -o nul --max-time 3 "http://127.0.0.1:%PORT%/login"
if not errorlevel 1 (
    echo Server   : sudah berjalan di %URL%
    start "" "%URL%/dashboard"
    exit /b 0
)

echo.
echo ============================================================
echo  Aplikasi : %URL%
if defined TSIP echo  Link tim : http://%TSNAMA%:%PORT%  ^(atau http://%TSIP%:%PORT%^)
if defined TSIP echo  Invoice  : link invoice di pesan WA memakai http://%TSNAMA%:%PORT%
echo  JANGAN tutup jendela ini selama aplikasi dipakai.
echo  Tekan Ctrl+C untuk berhenti.
echo ============================================================
node server.mjs -p %PORT% -H %HOSTS% --buka "%URL%/dashboard"
if errorlevel 1 pause
