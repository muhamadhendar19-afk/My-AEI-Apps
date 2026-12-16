# 1. Panduan Instalasi & Deploy – My AEI

My AEI berjalan sebagai **Google Apps Script Web App** yang terikat ke akun Google pemilik spreadsheet master.
Tidak perlu server sendiri.

## Kebutuhan
| Kebutuhan | Keterangan |
|---|---|
| Akun Google pemilik | Akun yang memiliki "Master Database My AEI". Skrip berjalan sebagai akun ini. |
| Spreadsheet master | `Master Database My AEI` dengan 10 tab sesuai data mapping (lihat `03-data-mapping-final.md`). |
| Browser | Chrome/Edge/Safari versi terbaru (desktop & HP). |
| Opsional (deploy via CLI) | Node.js ≥ 18 dan [`clasp`](https://github.com/google/clasp) (`npm i -g @google/clasp`). |

Kuota Apps Script (akun Gmail biasa) berlaku: mis. waktu eksekusi maks. 6 menit per panggilan dan 90 menit/hari total trigger. Untuk ukuran data My AEI saat ini ini cukup.

## Langkah A – via clasp (disarankan)
1. Di komputer Anda: `clasp login` (login dengan akun pemilik).
2. Buat project Apps Script yang terikat ke master:
   buka spreadsheet master → **Extensions › Apps Script** → catat **Script ID** (Project Settings).
3. Di folder repo ini buat file `.clasp.json` (contoh di `.clasp.json.example`):
   ```json
   { "scriptId": "<SCRIPT_ID>", "rootDir": "src" }
   ```
4. `clasp push` → semua file `src/` terunggah.
5. Lanjut ke **Langkah C**.

## Langkah B – manual (tanpa CLI)
1. Buka spreadsheet master → **Extensions › Apps Script**.
2. Untuk setiap file `src/*.js` buat file **Script** dengan nama sama (tanpa `.js`) dan salin isinya.
3. Untuk setiap file `src/*.html` buat file **HTML** dengan nama sama (`Index`, `Styles`, `App`, `Logo`).
4. **Project Settings › Show "appsscript.json"** → salin isi `src/appsscript.json`.

## Langkah C – Setup awal (sekali)
1. Di editor Apps Script pilih fungsi **`setup`** → **Run**. Setujui izin yang diminta (Sheets, Drive, trigger, akses eksternal untuk export XLSX/PDF).
2. `setup` akan:
   - memeriksa struktur 10 tab master (berhenti jika header tidak sesuai data mapping),
   - membuat spreadsheet **"My AEI – System DB"** (password hash, audit log, riwayat error/aktivitas, status sync, daftar backup),
   - membuat folder **"My AEI – Backups"**,
   - membuat pepper password acak (Script Properties),
   - menambahkan akun Anda sebagai **ADMIN** di tab `USERS` dan mencetak **password sementara** di *Execution log*,
   - memasang trigger sync terjadwal & backup harian.
3. Buka **Execution log**, salin password sementara.

## Langkah D – Deploy web app
1. **Deploy › New deployment › Web app**.
2. *Execute as*: **Me** (akun pemilik). *Who has access*: **Anyone** (login My AEI memakai email + password aplikasi, bukan akun Google).
   - Jika semua pengguna punya akun Google dan Anda ingin lapisan login Google tambahan, pilih *Anyone with Google account*.
3. Salin URL web app → buka → login dengan email Anda + password sementara → wajib ganti password.
4. Menu **Administrasi › Akun & Role** → tambahkan akun COO/ROM/ROO/BM. Password sementara tiap akun tampil sekali; kirim lewat jalur aman.

## Update versi
`clasp push` lalu **Deploy › Manage deployments › Edit › Version: New version** (URL tetap sama).

## Menjalankan pengujian (developer)
```
npm test            # 54 test backend (layanan Google tiruan)
npm run test:ui     # 6 test UI end-to-end (butuh Playwright + Chromium)
```
