#Requires -RunAsAdministrator
<#
    Jastip China (Next.js) - aturan Windows Firewall untuk akses tim lewat Tailscale.

    Port server (default 8000 sejak pindah dari versi Laravel, lihat docs\PERPINDAHAN.md) HANYA boleh diakses dari
    jaringan Tailscale (100.64.0.0/10).
    - Aturan IZINKAN : TCP <port> dari 100.64.0.0/10.
    - Aturan BLOKIR  : TCP <port> dari semua alamat IPv4 lain (Wi-Fi kafe/kantor, LAN). Di Windows Firewall aturan
                       blokir selalu menang atas aturan izinkan, jadi port tetap tertutup walau Windows pernah membuat
                       aturan "izinkan node.exe" otomatis lewat jendela peringatan firewall.
    jalankan.bat juga hanya mendengarkan di localhost + IP Tailscale; aturan ini lapisan kedua.

    Cara menjalankan (sebagai Administrator):
      1. Klik Start, ketik "PowerShell", klik kanan > "Run as administrator".
      2. cd C:\laragon\www\jastip-china-next
      3. powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1
    Menghapus aturan:    powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1 -Hapus
    Hapus aturan port 8001 sisa masa uji coba:
                         powershell -ExecutionPolicy Bypass -File .\firewall-tailscale.ps1 -Port 8001 -Hapus
    Aman dijalankan berulang: aturan lama dengan nama yang sama dihapus dulu. Nama aturannya sama dengan versi
    Laravel, jadi menjalankannya untuk port 8000 sekaligus menggantikan aturan port 8000 buatan versi Laravel.
#>
param(
    [int]$Port = 8000,
    [switch]$Hapus
)

$ErrorActionPreference = 'Stop'
$tailscale = '100.64.0.0/10'                     # rentang alamat CGNAT yang dipakai Tailscale
# Semua IPv4 di luar 100.64.0.0/10 (100.64.0.0 - 100.127.255.255)
$diluarTailscale = @('0.0.0.0-100.63.255.255', '100.128.0.0-255.255.255.255')

$namaIzin = "Jastip China - izinkan Tailscale port $Port"
$namaBlokir = "Jastip China - blokir non-Tailscale port $Port"

foreach ($nama in @($namaIzin, $namaBlokir)) {
    Get-NetFirewallRule -DisplayName $nama -ErrorAction SilentlyContinue | Remove-NetFirewallRule
}

if ($Hapus) {
    Write-Host "Aturan firewall Jastip China untuk port $Port dihapus." -ForegroundColor Yellow
    return
}

New-NetFirewallRule -DisplayName $namaIzin -Group 'Jastip China' `
    -Description "Server Jastip China (node server.mjs) hanya dari jaringan Tailscale." `
    -Direction Inbound -Action Allow -Protocol TCP -LocalPort $Port -RemoteAddress $tailscale -Profile Any | Out-Null

New-NetFirewallRule -DisplayName $namaBlokir -Group 'Jastip China' `
    -Description "Tutup port $Port untuk Wi-Fi/LAN; hanya Tailscale yang boleh." `
    -Direction Inbound -Action Block -Protocol TCP -LocalPort $Port -RemoteAddress $diluarTailscale -Profile Any | Out-Null

Write-Host ''
Write-Host "Selesai. Port $Port hanya bisa diakses dari jaringan Tailscale ($tailscale)." -ForegroundColor Green
Get-NetFirewallRule -Group 'Jastip China' |
    Select-Object DisplayName, Action, Enabled,
        @{ n = 'Port'; e = { ($_ | Get-NetFirewallPortFilter).LocalPort } },
        @{ n = 'Dari'; e = { ($_ | Get-NetFirewallAddressFilter).RemoteAddress -join ', ' } } |
    Format-Table -AutoSize
