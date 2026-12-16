# Usulan Struktur Tab – "Master Database My AEI"

Status: **DISETUJUI** (16 Des 2026). 10 tab + header sudah dibuat di spreadsheet. Data mapping final menunggu jawaban bagian 5.
Dasar: modul di prompt My AEI (bagian C, D, F). Ini **rancangan baru**, bukan hasil membaca data yang sudah ada.
Tanggal: 16 Des 2026

---

## 0. Aturan umum untuk semua tab

| Aturan | Isi |
|---|---|
| Header | Baris 1, dibekukan (freeze), huruf kecil `snake_case`, tanpa sel gabung (merge) |
| Kolom pertama | ID unik baris (kunci). Tidak boleh diubah atau dipakai ulang |
| Tanggal | `YYYY-MM-DD` (contoh `2026-12-16`). Jam `HH:MM` 24 jam |
| Waktu sistem | `YYYY-MM-DD HH:MM:SS` zona WIB (Asia/Jakarta) |
| Rupiah | Angka polos tanpa titik/“Rp” (contoh `1500000`). Format tampilan diatur aplikasi |
| Pilihan (dropdown) | Hanya nilai dari tab `REF_LIST`; aplikasi menolak nilai lain |
| Hapus data | Tidak ada hapus fisik. Pakai kolom `dihapus` (`TRUE/FALSE`) – soft delete |
| Kolom audit (wajib di tab modul) | `dibuat_oleh`, `dibuat_pada`, `diubah_oleh`, `diubah_pada` (diisi otomatis oleh server, berisi email user) |
| Struktur | Aplikasi mencocokkan header persis. Jika header/tab berubah → status sumber “Struktur berubah”, sync berhenti untuk sumber itu |

---

## 1. Tab konfigurasi

### 1.1 `REGISTRY_SHEETS` – daftar spreadsheet lain yang dibaca aplikasi
Satu baris = satu tab sumber. Menambah spreadsheet baru cukup menambah baris di sini.

| Kolom | Tipe | Validasi / contoh |
|---|---|---|
| source_id | teks | unik, contoh `SRC-001` |
| nama_sumber | teks | `Laporan Harian KRJ Desember` |
| jenis_sumber | pilihan | `Cabang` / `Modul` / `Referensi` |
| modul | pilihan | `DOK_LEGAL`, `KOMPLAIN`, `BAK`, `IMPROVEMENT`, `BULETIN`, `LAINNYA` |
| kode_cabang | pilihan | dari `MASTER_CABANG`; kosong jika pusat/semua |
| spreadsheet_url | URL | wajib `https://docs.google.com/spreadsheets/d/...` |
| nama_tab | teks | nama tab persis |
| baris_header | angka | default `1` |
| mode_akses | pilihan | `BACA` / `BACA_TULIS` |
| aktif | boolean | `TRUE/FALSE` |
| catatan | teks | bebas |
| dibuat_oleh, dibuat_pada | audit | |

> Status sync, jumlah baris, waktu sync terakhir **tidak** ditulis di sini; disimpan aplikasi (lihat bagian 4).

### 1.2 `MASTER_CABANG`
| Kolom | Tipe | Validasi / contoh |
|---|---|---|
| kode_cabang | teks | unik, huruf besar, contoh `KRJ` |
| nama_cabang | teks | `Kramat Jati` |
| wilayah | pilihan | dari `REF_LIST` (dipakai untuk ROM) |
| alamat | teks | |
| kota | teks | |
| telepon | teks | |
| status | pilihan | `Aktif` / `Tutup` |
| tanggal_buka | tanggal | |

Kode sementara (diambil dari **nama file** laporan harian di Drive Anda, perlu dikonfirmasi):
`HQ` Kantor Pusat · `KRJ` Kramat Jati · `MGD` Margonda Depok · `GNB` Gunung Batu Bogor · `PSLM` Pasar Lama Tangerang · `CLD` Ciledug · `CGR` (nama cabang belum diketahui)

### 1.3 `USERS` – akun & role
| Kolom | Tipe | Validasi / contoh |
|---|---|---|
| user_id | teks | unik, `USR-001` |
| nama | teks | wajib |
| email | email | unik, wajib (dipakai login) |
| role | pilihan | `ADMIN` / `COO` / `ROM` / `ROO` / `BM` |
| wilayah | pilihan | wajib untuk ROM |
| kode_cabang | teks | BM: tepat 1 kode; ROO: 1+ kode dipisah koma (`KRJ,MGD`); COO/ADMIN: kosong |
| status | pilihan | `Aktif` / `Nonaktif` |
| dibuat_oleh, dibuat_pada, diubah_oleh, diubah_pada | audit | |

> **Password tidak disimpan di spreadsheet.** Hash password / login Google disimpan di database aplikasi.

### 1.4 `REF_LIST` – nilai dropdown
| Kolom | Contoh |
|---|---|
| list_name | `STATUS_KOMPLAIN` |
| nilai | `Open` |
| urutan | `1` |
| aktif | `TRUE` |

Isi awal (dari prompt): `JENIS_DOK` PP/SKD/SOP/IK/SE · `STATUS_DOK` Draft/Berlaku/Revisi/Dicabut · `STATUS_KOMPLAIN` Open/Proses/Selesai/Ditolak · `STATUS_BAK` Baru/Investigasi/Selesai · `STATUS_IMP` Diajukan/Ditinjau/Disetujui/Diterapkan/Ditolak · `KATEGORI_BULETIN` Pengumuman/Info/Kebijakan/Prestasi/Acara. Kategori komplain, jenis kejadian BAK, area improvement, wilayah: **perlu Anda isi**.

### 1.5 `SETTINGS`
| key | contoh value | keterangan |
|---|---|---|
| sync_interval_menit | `30` | jadwal sync otomatis |
| backup_jam | `01:00` | jam backup harian |
| backup_retensi_hari | `30` | lama simpan backup |
| sesi_idle_menit | `30` | logout otomatis |
| target_default_komplain_hari | `7` | target selesai default |

---

## 2. Tab modul

### 2.1 `DOK_LEGAL`
| Kolom | Tipe | Validasi |
|---|---|---|
| doc_id | teks | otomatis `DOC-000001` |
| jenis_dokumen | pilihan | `JENIS_DOK` |
| nomor_dokumen | teks | wajib, unik per versi |
| judul | teks | wajib |
| unit_penerbit | teks | wajib |
| tanggal_terbit | tanggal | wajib |
| tanggal_berlaku | tanggal | ≥ tanggal_terbit |
| versi | angka | mulai `1` |
| status | pilihan | `STATUS_DOK` |
| revisi_dari_doc_id | teks | doc_id versi sebelumnya (riwayat revisi) |
| url_dokumen | URL | link file (Drive) |
| ringkasan | teks | |
| dihapus + 4 kolom audit | | |

### 2.2 `KOMPLAIN` (Komplain & Klaim)
| Kolom | Tipe | Validasi |
|---|---|---|
| no_registrasi | teks | otomatis `KMP/YYYYMM/001` (urut ulang tiap bulan) |
| tanggal_lapor | tanggal | wajib, ≤ hari ini |
| kode_cabang | pilihan | BM hanya cabangnya |
| jenis | pilihan | `Komplain` / `Klaim` |
| nama_nasabah | teks | wajib |
| kontak_nasabah | teks | opsional (data pribadi – hanya terlihat sesuai hak akses) |
| kategori | pilihan | `KATEGORI_KOMPLAIN` |
| nilai_klaim | rupiah | ≥ 0; wajib jika jenis = Klaim |
| uraian | teks | wajib |
| pic_email | email | dari `USERS` |
| target_selesai | tanggal | ≥ tanggal_lapor |
| status | pilihan | `STATUS_KOMPLAIN` |
| tindak_lanjut | teks | wajib saat status Selesai/Ditolak |
| tanggal_selesai | tanggal | diisi saat Selesai/Ditolak |
| approval_status | pilihan | `Menunggu` / `Disetujui` / `Ditolak` |
| disetujui_oleh, disetujui_pada | audit | ROM/COO |
| dihapus + 4 kolom audit | | |

### 2.3 `BAK` (Berita Acara Kejadian)
| Kolom | Tipe | Validasi |
|---|---|---|
| no_bak | teks | otomatis `BAK/YYYYMM/001` |
| tanggal_kejadian | tanggal | wajib, ≤ hari ini |
| jam_kejadian | jam | `HH:MM` |
| kode_cabang | pilihan | |
| lokasi_detail | teks | |
| jenis_kejadian | pilihan | `JENIS_BAK` |
| kronologi | teks | wajib |
| estimasi_kerugian | rupiah | ≥ 0 |
| saksi | teks | nama dipisah koma |
| tindakan | teks | |
| pelapor_email | email | otomatis user login |
| status | pilihan | `STATUS_BAK` |
| hasil_investigasi | teks | wajib saat Selesai |
| tanggal_selesai | tanggal | |
| dihapus + 4 kolom audit | | |

### 2.4 `IMPROVEMENT`
| Kolom | Tipe | Validasi |
|---|---|---|
| no_imp | teks | otomatis `IMP/YYYYMM/001` |
| tanggal_pengajuan | tanggal | wajib |
| pengusul_email | email | otomatis user login |
| unit | teks | wajib |
| kode_cabang | pilihan | opsional |
| area | pilihan | `AREA_IMP` |
| masalah | teks | wajib |
| usulan | teks | wajib |
| manfaat | teks | wajib |
| status | pilihan | `STATUS_IMP` |
| peninjau_email | email | ROM/COO |
| catatan_peninjau | teks | wajib saat Disetujui/Ditolak |
| tanggal_tinjau | tanggal | |
| tanggal_diterapkan | tanggal | saat Diterapkan |
| dihapus + 4 kolom audit | | |

### 2.5 `BULETIN`
| Kolom | Tipe | Validasi |
|---|---|---|
| post_id | teks | otomatis `BLT-000001` |
| kategori | pilihan | `KATEGORI_BULETIN` |
| judul | teks | wajib, ≤ 150 karakter |
| isi | teks | wajib |
| disematkan | boolean | |
| target_cabang | teks | `SEMUA` atau kode dipisah koma |
| tanggal_terbit | tanggal | |
| berlaku_sampai | tanggal | opsional |
| url_lampiran | URL | opsional |
| status | pilihan | `Draft` / `Terbit` / `Arsip` |
| dihapus + 4 kolom audit | | |

---

## 3. Relasi antar tab
- `kode_cabang` di semua tab → `MASTER_CABANG.kode_cabang`
- `pic_email`, `pelapor_email`, `pengusul_email`, `peninjau_email`, kolom `*_oleh` → `USERS.email`
- `DOK_LEGAL.revisi_dari_doc_id` → `DOK_LEGAL.doc_id` (riwayat revisi)
- Semua kolom pilihan → `REF_LIST`
- Spreadsheet eksternal → didaftarkan di `REGISTRY_SHEETS`

## 4. Yang **tidak** disimpan di spreadsheet (usulan: di database aplikasi)
Hash password & sesi login · status sync per sumber · riwayat error · riwayat aktivitas sistem · audit log (data sebelum/sesudah) · metadata backup.
Alasan: log tumbuh cepat (master lama Anda sudah ±12.700 baris AUDIT_LOG), perlu dicari/difilter cepat, dan tidak boleh bisa diedit manual di spreadsheet.
Jika Anda ingin log tetap terlihat di spreadsheet, bisa ditambah tab `AUDIT_LOG`/`ERROR_LOG` sebagai salinan baca-saja.

---

## 5. Pertanyaan yang perlu dijawab sebelum disetujui
1. Kode `CGR` itu cabang apa? Apakah daftar cabang di atas sudah lengkap?
2. Daftar **wilayah** dan pembagian cabang per ROM.
3. Isi dropdown: kategori komplain, jenis kejadian BAK, area improvement.
4. Komplain/BAK/Improvement: **satu tab pusat** (usulan ini) atau **satu spreadsheet per cabang** yang didaftarkan di `REGISTRY_SHEETS`?
5. Laporan harian cabang yang sudah ada (CLD, GNB, MGD, PSLM, KRJ, CGR) dan "AEI Master Database" lama: ikut diintegrasikan (dibaca) atau tidak dipakai di My AEI?
6. Platform hosting (menentukan database aplikasi untuk bagian 4).
7. Login: password atau Google (akun Gmail/Workspace)?
