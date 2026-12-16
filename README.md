# My AEI – Portal Internal Amani Emas Indonesia

Aplikasi web internal (Google Apps Script) untuk dashboard, registrasi data, monitoring, dan pelaporan,
dengan sumber data **Master Database My AEI** (Google Sheets).

**Fitur:** login email + password (hash PBKDF2, sesi dengan logout otomatis) · RBAC server-side (Admin, COO, ROM, ROO, BM) ·
Dokumen Legal · Komplain & Klaim · BAK · Improvement (alur tinjau/approval) · Papan Buletin · Monitoring sync
(Retry Sync, Refresh Koneksi, deteksi perubahan struktur, Tandai Error Selesai) · Riwayat error & aktivitas · Audit log
sebelum/sesudah · Laporan + Laporan Eksekutif · Export XLSX/CSV/PDF · Backup harian + retensi + restore.

## Dokumentasi
| # | Dokumen |
|---|---|
| 1 | [Panduan instalasi & deploy](docs/01-panduan-instalasi.md) |
| 2 | [Panduan konfigurasi](docs/02-panduan-konfigurasi.md) |
| 3 | [Data mapping final](docs/03-data-mapping-final.md) · [Struktur database](docs/03b-struktur-database.md) |
| 4 | [Menambahkan spreadsheet baru](docs/04-menambah-spreadsheet.md) |
| 5 | Panduan pengguna: [COO](docs/panduan/COO.md) · [ROM](docs/panduan/ROM.md) · [ROO](docs/panduan/ROO.md) · [BM](docs/panduan/BM.md) |
| 6 | [Hasil pengujian & fitur belum aktif](docs/06-hasil-pengujian.md) |

## Struktur repo
```
src/    kode Apps Script (di-push dengan clasp, rootDir = src)
test/   layanan Google tiruan + 54 test backend + 6 test UI (Playwright)
docs/   dokumentasi & screenshot
```

## Pengujian
```
npm test
npm run test:ui
```
