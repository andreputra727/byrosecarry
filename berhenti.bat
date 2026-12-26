@echo off
REM ============================================================
REM  Jastip China (Next.js) - hentikan server dan scheduler kurs
REM  Pasangan jalankan.bat. Dipakai sebelum update/restart, restore
REM  backup, atau pindah port. Data tidak tersentuh.
REM  Tanpa jeda di akhir:  berhenti.bat diam
REM ============================================================
setlocal
title Jastip China - berhenti
cd /d "%~dp0"

REM Proses node milik aplikasi ini saja (server.mjs dan scheduler kurs), bukan node lain di laptop.
powershell -NoProfile -Command ^
  "$p = Get-CimInstance Win32_Process -Filter \"Name = 'node.exe'\" | Where-Object { $_.CommandLine -match 'server\.mjs|kurs-scheduler' };" ^
  "if (-not $p) { Write-Host 'Server dan scheduler kurs tidak sedang berjalan.'; exit 0 };" ^
  "$p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue };" ^
  "Write-Host ('Dihentikan: ' + $p.Count + ' proses (server dan/atau scheduler kurs).')"

REM Tutup jendela yang dibuka jalankan.bat.
taskkill /fi "WINDOWTITLE eq Jastip China - scheduler kurs*" /t /f >nul 2>&1
taskkill /fi "WINDOWTITLE eq Jastip China - server*" /t /f >nul 2>&1

echo Selesai. Jalankan jalankan.bat untuk menyalakan lagi.
if /i not "%~1"=="diam" pause
exit /b 0
