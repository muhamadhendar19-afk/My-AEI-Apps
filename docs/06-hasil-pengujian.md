# 6. Hasil Pengujian & Fitur yang Belum Aktif

Tanggal uji: 16 Des 2026 · Versi 1.0.0

## Cara pengujian (penting dibaca)
- **Pengujian otomatis backend (55 test)** menjalankan kode `src/*.js` **asli** di Node.js terhadap **layanan Google tiruan**
  (`test/gas-mock.js`): Spreadsheet, Drive, Cache, Properties, Lock, Trigger, Utilities. Spreadsheet master tiruan dibangun
  dengan 10 tab, header, REF_LIST, SETTINGS, dan MASTER_CABANG **persis** seperti master asli. Tiruan juga meniru konversi
  otomatis Sheets (teks tanggal → tanggal, angka, TRUE/FALSE, awalan apostrof).
- **Pengujian UI end-to-end (6 test)** menjalankan frontend asli (`Index/App/Styles/Logo.html`) di Chromium (Playwright)
  yang terhubung ke backend asli di atas tiruan yang sama. Screenshot ada di `docs/screenshots/`.
- Akun & data yang dipakai saat uji adalah **data uji di memori**; tidak ada yang ditulis ke spreadsheet asli.
- **Belum diuji di Google Apps Script sungguhan** (lihat "Belum aktif" no. 1). Uji penerimaan di lingkungan asli
  tetap diperlukan setelah deploy – daftar periksa ada di bawah.

## Ringkasan
| Kelompok | Jumlah | Lulus | Gagal |
|---|---|---|---|
| 1. Login & sesi | 9 | 9 | 0 |
| 2. Hak akses tiap role | 13 | 13 | 0 |
| 3. Input data & validasi | 11 | 11 | 0 |
| 4. Sinkronisasi & monitoring | 8 | 8 | 0 |
| 5. Laporan & export | 6 | 6 | 0 |
| 6. Error handling | 4 | 4 | 0 |
| 7. Backup & restore | 4 | 4 | 0 |
| UI end-to-end | 6 | 6 | 0 |
| **Total** | **61** | **61** | **0** |

Temuan yang diperbaiki selama pengujian: nilai jam (`01:00`) di SETTINGS terbaca sebagai tanggal 1899 → diperbaiki;
deteksi tipe tanggal dibuat lebih tahan banting; tabel di HP melebarkan halaman sehingga grafik tertutup → diperbaiki.

## Daftar test case backend
| ID | Skenario | Hasil |
|---|---|---|
| TC-01 | setup membuat System DB, folder backup, admin awal, dan trigger | Lulus |
| TC-02 | password disimpan sebagai hash PBKDF2 (bukan teks asli) dan cocok dengan PBKDF2 standar | Lulus |
| TC-03 | login benar berhasil; password salah ditolak dengan pesan umum | Lulus |
| TC-04 | akun terkunci setelah 5x gagal, lalu terbuka setelah 15 menit | Lulus |
| TC-05 | akun Nonaktif tidak bisa login dan sesi yang ada langsung ditolak | Lulus |
| TC-06 | logout otomatis setelah tidak aktif melebihi sesi_idle_menit (30 menit) | Lulus |
| TC-07 | password sementara wajib diganti sebelum memakai fitur lain | Lulus |
| TC-08 | token palsu / tanpa token ditolak; logout membatalkan sesi | Lulus |
| TC-09 | bootstrap tidak mengirim credential/ID rahasia ke browser | Lulus |
| TC-10 | BM hanya melihat cabangnya; BM cabang lain tidak melihat data KRJ | Lulus |
| TC-11 | BM tidak bisa input untuk cabang lain | Lulus |
| TC-12 | BM tidak bisa menghapus, approve, export, atau membuka monitoring/audit/admin | Lulus |
| TC-13 | BM hanya bisa mengubah data yang ia buat sendiri | Lulus |
| TC-14 | ROO melihat & mengelola beberapa cabang tanggung jawabnya saja | Lulus |
| TC-15 | ROO: export terbatas (CSV/XLSX boleh, PDF & laporan eksekutif ditolak), tidak bisa hapus/approve | Lulus |
| TC-16 | ROM melihat semua cabang (KRJ, CGR, MGD), tidak dibatasi wilayah | Lulus |
| TC-17 | ROM & COO bisa approve komplain; keputusan hanya sekali | Lulus |
| TC-18 | ROM bisa approve komplain cabang mana pun; ROO tetap dibatasi cabangnya | Lulus |
| TC-19 | COO melihat semua cabang, laporan eksekutif, dan audit log; tidak bisa membuka Administrasi | Lulus |
| TC-20 | hanya Admin yang mengelola akun, konfigurasi, dan backup | Lulus |
| TC-21 | Dokumen Legal & Buletin: hanya Admin/COO yang menulis; Draft tidak terlihat role lain | Lulus |
| TC-22 | nomor otomatis KMP/BAK/IMP/YYYYMM/NNN berurutan dan reset tiap bulan | Lulus |
| TC-23 | field wajib, format tanggal, dropdown, email, & URL divalidasi di server | Lulus |
| TC-24 | aturan Klaim/Komplain: Klaim wajib nilai > 0; Komplain tidak boleh bernilai; rupiah "1.500.000" diterima | Lulus |
| TC-25 | tanggal masa depan ditolak; target selesai default +7 hari; Selesai wajib tindak lanjut | Lulus |
| TC-26 | teks berbahaya (rumus) & nomor telepon dengan 0 di depan disimpan aman sebagai teks | Lulus |
| TC-27 | Improvement: status awal Diajukan; alur tinjau → setuju (catatan wajib) → diterapkan | Lulus |
| TC-28 | Improvement area Cabang wajib kode cabang; area AEI tanpa cabang boleh (COO) | Lulus |
| TC-29 | Dokumen Legal: nomor+versi unik, riwayat revisi, versi lama otomatis jadi Revisi | Lulus |
| TC-30 | Buletin: target cabang, sematkan di atas, Draft/kedaluwarsa tidak tampil untuk BM | Lulus |
| TC-31 | soft delete: data ditandai dihapus (tidak hilang), alasan wajib, tidak tampil di daftar | Lulus |
| TC-32 | setiap penulisan tercatat di audit log dengan data sebelum & sesudah | Lulus |
| TC-33 | semua tab master berstatus Terhubung dengan jumlah baris setelah setup | Lulus |
| TC-34 | spreadsheet baru di REGISTRY_SHEETS langsung diuji & terbaca (status, baris, data) | Lulus |
| TC-35 | perubahan header sumber terdeteksi → "Struktur berubah" + error tercatat; Terima Struktur Baru memulihkan | Lulus |
| TC-36 | header master diubah manual → status Struktur berubah dan aplikasi menolak membaca (tidak salah baca) | Lulus |
| TC-37 | akses ditolak & tab hilang terdeteksi; Retry Sync & Refresh Koneksi bekerja setelah diperbaiki | Lulus |
| TC-38 | error berulang digabung (jumlah_kejadian), Tandai Error Selesai mencatat catatan & nama user | Lulus |
| TC-39 | sync terjadwal (trigger) berjalan & tercatat di riwayat aktivitas; interval bisa diubah | Lulus |
| TC-40 | riwayat aktivitas mencatat login, login gagal, dan perubahan konfigurasi | Lulus |
| TC-41 | filter laporan per cabang & periode bulanan/custom bekerja | Lulus |
| TC-42 | laporan eksekutif: ringkasan per cabang, nilai klaim, kerugian BAK, item lewat target, kelengkapan data | Lulus |
| TC-43 | export CSV berisi metadata (waktu & sumber) + data, aman dari formula injection | Lulus |
| TC-44 | export XLSX & PDF memakai file sementara yang dibuang setelah export | Lulus |
| TC-45 | dashboard: kartu ringkasan, tren 6 bulan, buletin, aktivitas terbaru – sesuai cakupan role | Lulus |
| TC-46 | export tercatat di audit log & riwayat aktivitas | Lulus |
| TC-47 | error tak terduga: pesan umum ke user, detail tercatat di riwayat error | Lulus |
| TC-48 | aksi tidak dikenal & data tidak ditemukan ditangani dengan pesan jelas | Lulus |
| TC-49 | setup menolak jalan bila struktur master tidak sesuai data mapping | Lulus |
| TC-55 | BM Kramat Jati: daftar, dashboard & laporan hanya KRJ; laporan cabang lain ditolak | Lulus |
| TC-50 | akun ROM tanpa wilayah tetap sah & tetap melihat semua cabang, tanpa peringatan | Lulus |
| TC-51 | backup manual menyalin master & sistem ke folder backup | Lulus |
| TC-52 | backup terjadwal + retensi: backup otomatis lebih tua dari retensi dipindah ke Trash | Lulus |
| TC-53 | restore oleh Admin: konfirmasi wajib, backup pra-restore dibuat, data kembali, tercatat di audit | Lulus |
| TC-54 | restore ditolak bila struktur backup tidak sesuai data mapping | Lulus |

## Daftar test case UI
| ID | Skenario | Hasil |
|---|---|---|
| UI-01 | Halaman login HP: header putih + logo + ☰, latar navy, kartu "Welcome to My AEI", tombol Login gold, footer navy | Lulus |
| UI-02 | Login salah → pesan; login COO → dashboard; menu COO berisi Audit Log tanpa Administrasi | Lulus |
| UI-03 | Menu BM hanya berisi modul yang diizinkan | Lulus |
| UI-04 | BM input klaim lewat form; error per field; tersimpan dengan nomor otomatis | Lulus |
| UI-05 | Admin: monitoring (10 tab master Terhubung) & matriks hak akses tampil | Lulus |
| UI-06 | Laporan eksekutif tampil dengan waktu & sumber data | Lulus |

## Daftar periksa uji penerimaan di Apps Script asli (setelah deploy)
1. `setup()` selesai tanpa error; System DB & folder backup terbentuk; password sementara admin muncul di log.
2. Login admin, ganti password, buat 1 akun per role, login masing-masing.
3. Input 1 komplain, 1 BAK, 1 improvement; cek baris muncul di master dengan format tanggal benar.
4. Monitoring: 10 tab master "Terhubung"; tambah 1 laporan harian cabang di Sumber Data → "Terhubung".
5. Export XLSX, CSV, PDF dari HP & desktop (unduhan file).
6. Backup Sekarang → file muncul di folder "My AEI – Backups"; uji restore pada salinan master (bukan produksi).
7. Tunggu 1 siklus sync & backup terjadwal → tercatat di Riwayat Aktivitas.

## Fitur yang belum aktif / keterbatasan (beserta alasan & kebutuhannya)
| # | Hal | Alasan | Yang dibutuhkan |
|---|---|---|---|
| 1 | **Belum di-deploy & diuji di Apps Script asli** | Sesi pengembangan ini tidak punya akses login ke akun Google Apps Script Anda (clasp butuh login pemilik). | Anda menjalankan `01-panduan-instalasi.md` lalu daftar periksa di atas. |
| 2 | **Logo resmi** belum dipasang (masih wordmark sementara) | File logo belum dilampirkan. | Kirim PNG/SVG logo → ganti `src/Logo.html`. |
| 3 | ~~Wilayah & pembagian ROM~~ | **Selesai (16-12-2026):** sesuai keputusan Anda, ROM mengakses semua cabang. Kolom `wilayah` kini opsional (informasi saja). | — |
| 4 | **Akun awal** belum dibuat | Daftar nama–email–role–cabang belum diberikan. | Admin membuat akun lewat menu Administrasi. |
| 5 | **Service Account** tidak dipakai | Platform Apps Script menjalankan akses sebagai akun pemilik (setara akses server-side; pengguna tetap tanpa akses ke spreadsheet). | Jika wajib Service Account → pindah ke platform server (Node.js/Cloud Run). |
| 6 | **Login Google Workspace** tidak dipakai | Sesuai keputusan: email terdaftar + password. | – |
| 7 | **Backup "lokasi terpisah"** masih di Drive akun yang sama | Apps Script hanya bisa menyalin ke Drive akun pemilik. | Bagikan folder backup ke akun perusahaan lain / unduh berkala. |
| 8 | **Data laporan harian cabang** hanya pratinjau (baca-saja), belum masuk dashboard/laporan | Keputusan "dibaca jika perlu"; strukturnya belum dipetakan. | Data mapping khusus per sumber bila diperlukan. Tombol pratinjau saat ini hanya di menu Administrasi. |
| 9 | **Unduhan file dari web app** di beberapa browser HP belum terverifikasi | Web app Apps Script berjalan di iframe Google; perilaku unduhan berbeda antar browser. Hanya diuji di Chromium lokal. | Uji di HP pengguna (daftar periksa no. 5). |
| 10 | **Upload file** lampiran dokumen/buletin | Field berupa **link** (Drive) sesuai data mapping; upload langsung tidak dibuat. | Bila perlu, fitur upload ke folder Drive. |
| 11 | **Hash password** PBKDF2 2.000 iterasi (lebih rendah dari standar server ~600.000) | Batas waktu eksekusi Apps Script; diimbangi salt + pepper rahasia + lock akun 5x gagal. | Platform server bila standar lebih tinggi diwajibkan. |
| 12 | Kuota Apps Script (Gmail): trigger maks. 90 menit/hari, 6 menit/eksekusi | Batas platform. | Google Workspace menaikkan kuota bila data membesar. |
