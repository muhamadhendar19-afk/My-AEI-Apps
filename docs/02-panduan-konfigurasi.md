# 2. Panduan Konfigurasi – My AEI

## Akses ke Google Sheets (pengganti Service Account)
Prompt awal meminta Service Account/OAuth server-side. Dengan platform **Apps Script** yang dipilih, fungsinya dipenuhi oleh
**akun pemilik skrip** ("Execute as: Me"):
- Semua baca/tulis spreadsheet dilakukan server (Apps Script) atas nama akun pemilik.
- Spreadsheet master, System DB, dan folder backup **tidak dibagikan** ke pengguna aplikasi; pengguna tidak punya akses edit langsung.
- Tidak ada credential/API key di kode frontend; browser hanya memegang token sesi miliknya sendiri.
- Jika nanti ingin memakai Service Account khusus, aplikasi perlu dipindah ke platform server (Node.js/Cloud Run) – lihat `06-hasil-pengujian.md` bagian "Belum aktif".

## Script Properties (Project Settings › Script properties)
Diisi otomatis oleh `setup()`. **Jangan dibagikan.**

| Key | Isi |
|---|---|
| `MASTER_SPREADSHEET_ID` | ID spreadsheet master (default `12lAHTS93z1-z4Xw8CLZhE1Bm5B7gFzhfgbAZFhU66qE`) |
| `SYSTEM_SPREADSHEET_ID` | ID "My AEI – System DB" |
| `BACKUP_FOLDER_ID` | ID folder "My AEI – Backups" |
| `PASSWORD_PEPPER` | Rahasia tambahan hash password. **Jika diubah, semua password harus di-reset.** |

Untuk memindahkan master ke file lain: ubah `MASTER_SPREADSHEET_ID`, pastikan struktur 10 tab identik, jalankan `setup()` lagi.

## Pengaturan yang bisa diubah Admin (menu Administrasi › Pengaturan)
Tersimpan di tab `SETTINGS` master; trigger dipasang ulang otomatis saat disimpan.

| Key | Default | Rentang yang diterima |
|---|---|---|
| `sync_interval_menit` | 30 | 5, 10, 15, 30, 60, 120, 240, 360, 720, 1440 |
| `backup_jam` | 01:00 | jam penuh `HH:00` (WIB) |
| `backup_retensi_hari` | 30 | 1–365 (backup **otomatis** lebih tua dipindah ke Trash Drive) |
| `sesi_idle_menit` | 30 | 5–240 (logout otomatis) |
| `target_default_komplain_hari` | 7 | 1–90 |

Nilai tetap di kode (`src/Config.js`): lock akun setelah 5x gagal selama 15 menit; sesi maks. 12 jam; password min. 10 karakter berisi huruf + angka; PBKDF2 2.000 iterasi.

## Jadwal sync
Trigger `scheduledSync` memeriksa semua sumber (10 tab master + sumber aktif di `REGISTRY_SHEETS`): akses, keberadaan tab, header, dan jumlah baris.
Data modul sendiri **dibaca langsung** dari master setiap kali halaman dibuka (selalu sama dengan sumber), jadi sync berfungsi sebagai pemantau kesehatan & deteksi perubahan struktur.

## Jadwal backup
Trigger `scheduledBackup` harian pada `backup_jam`: menyalin master + System DB ke folder backup, lalu menerapkan retensi.
**Catatan "lokasi terpisah":** folder backup berada di Drive akun yang sama. Untuk perlindungan terhadap hilangnya akun, bagikan folder backup (Viewer) ke akun Google lain milik perusahaan, atau unduh berkala.

## Logo
Ganti isi `src/Logo.html` dengan logo resmi (SVG inline atau `<img src="data:image/png;base64,...">`). Saat ini berisi wordmark sementara.

## Darurat
- Lupa password admin: jalankan `resetAdminPassword()` dari editor → password sementara di Execution log.
- Akun terkunci: Admin › Akun & Role › Reset Password (juga membuka kunci).
