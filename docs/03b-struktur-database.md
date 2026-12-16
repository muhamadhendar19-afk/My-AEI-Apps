# 3b. Struktur Database

My AEI memakai dua spreadsheet. Data bisnis ada di **master**, data teknis di **System DB**. Data mapping lengkap
(kolom → field → tipe → validasi) ada di `03-data-mapping-final.md`.

## Spreadsheet master – "Master Database My AEI"
| Tab | Isi | Kunci | Ditulis oleh |
|---|---|---|---|
| REGISTRY_SHEETS | daftar spreadsheet tambahan | source_id | Admin |
| MASTER_CABANG | 7 cabang (HQ, KRJ, MGD, GNB, PSLM, CLD, CGR) | kode_cabang | Admin |
| USERS | akun & role (tanpa password) | user_id / email | Admin |
| REF_LIST | 44 nilai dropdown dalam 12 daftar | list_name + nilai | manual (pemilik) |
| SETTINGS | 5 pengaturan | key | Admin |
| DOK_LEGAL | dokumen PP/SKD/SOP/IK/SE | doc_id `DOC-000001` | Admin, COO |
| KOMPLAIN | komplain & klaim nasional | no_registrasi `KMP/YYYYMM/NNN` | semua role sesuai cakupan |
| BAK | berita acara kejadian | no_bak `BAK/YYYYMM/NNN` | semua role sesuai cakupan |
| IMPROVEMENT | usulan improvement nasional | no_imp `IMP/YYYYMM/NNN` | semua role; status oleh ROM/COO |
| BULETIN | papan buletin | post_id `BLT-000001` | Admin, COO |

## Spreadsheet sistem – "My AEI – System DB" (dibuat `setup()`)
| Tab | Kolom |
|---|---|
| AUTH | email, password_hash, salt, iterasi, gagal_login, terkunci_sampai, wajib_ganti_password, password_diubah_pada |
| AUDIT_LOG | waktu, user, tab, id_baris, kode_cabang, aksi, data_sebelum, data_sesudah (JSON) |
| ERROR_LOG | error_id, waktu, source_id, jenis, pesan, status (Open/Selesai), jumlah_kejadian, diselesaikan_oleh, diselesaikan_pada, catatan |
| ACTIVITY_LOG | waktu, user, aksi (LOGIN, LOGIN_GAGAL, LOGOUT, SYNC, RETRY_SYNC, REFRESH_KONEKSI, BACKUP, RESTORE, UBAH_KONFIGURASI, EXPORT, …), detail |
| SYNC_STATUS | source_id, nama_sumber, status, waktu_sync_terakhir, jumlah_baris, hash_header, pesan_terakhir |
| BACKUPS | backup_id, waktu, jenis (Otomatis/Manual/Pra-restore), file_master_id, file_sistem_id, nama_file, dibuat_oleh, status |

Sesi login disimpan di CacheService Apps Script (kedaluwarsa otomatis), bukan di spreadsheet.

## Aturan integritas
- Header diverifikasi sebelum setiap baca/tulis; bila berbeda → tolak & catat "Struktur berubah".
- Tidak ada hapus fisik: kolom `dihapus = TRUE` (soft delete) + alasan di audit log.
- Teks yang diawali `= + - @` atau angka berawalan 0 disimpan sebagai teks (cegah formula injection & hilangnya 0).
- Penulisan dilindungi `LockService` agar penomoran otomatis tidak bentrok.
- Setiap penulisan → AUDIT_LOG berisi data sebelum & sesudah.

## Arsitektur kode (`src/`)
| File | Modul |
|---|---|
| Config.js | konstanta, settings, waktu |
| Schema.js | skema tab & definisi field modul |
| Repo.js | akses tabel berbasis header, lock |
| Auth.js | login, hash, sesi, ganti password |
| Rbac.js | matriks hak akses & cakupan cabang |
| Modules.js | Komplain, BAK, Improvement, Dokumen Legal, Buletin |
| Sync.js | sinkronisasi & monitoring |
| Reports.js | dashboard, laporan, laporan eksekutif, export |
| Backup.js | backup, retensi, restore |
| Admin.js | akun, cabang, sumber data, pengaturan, audit |
| Logs.js | audit, aktivitas, error |
| Setup.js | setup awal & trigger |
| Code.js | web app & dispatcher API |
| Index/Styles/App/Logo.html | frontend |
