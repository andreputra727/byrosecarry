@echo off
REM ============================================================
REM  Jastip China - backup database + foto (sekali klik)
REM  Hasil: backup\jastip_china_next_<tanggal>_<jam>\
REM           database.sql  (mysqldump)
REM           uploads\      (salinan foto katalog & kunjungan pabrik)
REM  Disimpan 30 backup terbaru; yang lebih lama dihapus otomatis.
REM  Butuh MySQL Laragon menyala. Cara restore: lihat README.
REM  Tanpa jeda di akhir (untuk Task Scheduler):  backup.bat diam
REM ============================================================
setlocal
title Jastip China - backup
cd /d "%~dp0"

call npx tsx scripts\backup.ts
set "HASIL=%ERRORLEVEL%"
if not "%HASIL%"=="0" (
    echo.
    echo [GAGAL] Backup tidak dibuat. Pastikan MySQL di Laragon menyala, lalu coba lagi.
)
if /i not "%~1"=="diam" pause
exit /b %HASIL%
