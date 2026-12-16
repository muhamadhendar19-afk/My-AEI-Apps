# Data Mapping Final – My AEI (Tahap 2)

Status: **DISETUJUI** (16 Des 2026)
Sumber: spreadsheet "Master Database My AEI" (`12lAHTS93z1-z4Xw8CLZhE1Bm5B7gFzhfgbAZFhU66qE`), diperiksa 16 Des 2026.
Kolom di bawah adalah header **persis** yang ada di spreadsheet saat ini.

Keputusan Anda yang sudah diterapkan:
- CGR = **Ceger**.
- Kategori komplain = **Komplain / Klaim** → kolom `jenis` di KOMPLAIN dihapus (dobel dengan `kategori`).
- Jenis BAK = **Internal / Eksternal**. Area improvement = **Cabang / Dept / AEI**.
- Komplain, BAK, Improvement, Dokumen Legal, Buletin: **satu tab nasional** (bukan per cabang).
- Laporan harian cabang: **dibaca jika perlu** → tidak ikut mapping awal; bisa didaftarkan nanti di `REGISTRY_SHEETS`.
- Login: **email yang terdaftar di USERS + password** (hash bcrypt, disimpan di database aplikasi, bukan di spreadsheet).

Konvensi tipe: `teks`, `tanggal` (YYYY-MM-DD), `jam` (HH:MM), `waktu` (YYYY-MM-DD HH:MM:SS WIB), `rupiah` (angka bulat ≥ 0), `bool` (TRUE/FALSE), `email`, `url`, `ref:<LIST>` (nilai dari REF_LIST), `fk:<tab.kolom>`.
Kolom `dibuat_*`/`diubah_*`/`disetujui_*` selalu diisi server, tidak bisa diisi user.

---

## 1. KOMPLAIN → modul Registrasi Komplain & Klaim (21 kolom)

| Kolom sheet | Field aplikasi | Tipe | Validasi server |
|---|---|---|---|
| no_registrasi | noRegistrasi | teks | otomatis `KMP/YYYYMM/NNN`, urut ulang tiap bulan, unik |
| tanggal_lapor | tanggalLapor | tanggal | wajib, ≤ hari ini |
| kode_cabang | kodeCabang | fk:MASTER_CABANG.kode_cabang | wajib; BM terkunci ke cabangnya; ROO hanya cabang tanggung jawabnya |
| nama_nasabah | namaNasabah | teks | wajib, 2–100 karakter |
| kontak_nasabah | kontakNasabah | teks | opsional, angka/+/spasi, ≤ 20 |
| kategori | kategori | ref:KATEGORI_KOMPLAIN | wajib (Komplain/Klaim) |
| nilai_klaim | nilaiKlaim | rupiah | wajib & > 0 jika kategori = Klaim; kosong/0 jika Komplain |
| uraian | uraian | teks | wajib, ≤ 2000 |
| pic_email | picEmail | fk:USERS.email | wajib, user aktif |
| target_selesai | targetSelesai | tanggal | wajib, ≥ tanggal_lapor; default + `target_default_komplain_hari` |
| status | status | ref:STATUS_KOMPLAIN | default Open |
| tindak_lanjut | tindakLanjut | teks | wajib jika status Selesai/Ditolak |
| tanggal_selesai | tanggalSelesai | tanggal | otomatis saat Selesai/Ditolak |
| approval_status | approvalStatus | ref:APPROVAL_STATUS | default Menunggu; hanya ROM/COO yang mengubah |
| disetujui_oleh / disetujui_pada | disetujuiOleh / disetujuiPada | email / waktu | server |
| dihapus | dihapus | bool | default FALSE; hanya ROO+ (BM tidak bisa) |
| dibuat_oleh … diubah_pada | audit | | server |

## 2. BAK → modul Registrasi BAK (19 kolom)

| Kolom sheet | Field aplikasi | Tipe | Validasi server |
|---|---|---|---|
| no_bak | noBak | teks | otomatis `BAK/YYYYMM/NNN` |
| tanggal_kejadian | tanggalKejadian | tanggal | wajib, ≤ hari ini |
| jam_kejadian | jamKejadian | jam | wajib |
| kode_cabang | kodeCabang | fk:MASTER_CABANG | wajib, sesuai hak akses |
| lokasi_detail | lokasiDetail | teks | opsional |
| jenis_kejadian | jenisKejadian | ref:JENIS_BAK | wajib (Internal/Eksternal) |
| kronologi | kronologi | teks | wajib, ≤ 5000 |
| estimasi_kerugian | estimasiKerugian | rupiah | ≥ 0, default 0 |
| saksi | saksi | teks | opsional |
| tindakan | tindakan | teks | opsional |
| pelapor_email | pelaporEmail | fk:USERS.email | otomatis = user login |
| status | status | ref:STATUS_BAK | default Baru |
| hasil_investigasi | hasilInvestigasi | teks | wajib jika Selesai |
| tanggal_selesai | tanggalSelesai | tanggal | otomatis saat Selesai |
| dihapus + audit | | | server |

## 3. IMPROVEMENT → modul Registrasi Improvement (19 kolom)

| Kolom sheet | Field aplikasi | Tipe | Validasi server |
|---|---|---|---|
| no_imp | noImp | teks | otomatis `IMP/YYYYMM/NNN` |
| tanggal_pengajuan | tanggalPengajuan | tanggal | wajib |
| pengusul_email | pengusulEmail | fk:USERS.email | otomatis = user login |
| unit | unit | teks | wajib |
| kode_cabang | kodeCabang | fk:MASTER_CABANG | wajib jika area = Cabang |
| area | area | ref:AREA_IMP | wajib (Cabang/Dept/AEI) |
| masalah / usulan / manfaat | masalah / usulan / manfaat | teks | wajib, ≤ 2000 |
| status | status | ref:STATUS_IMP | default Diajukan; Ditinjau/Disetujui/Ditolak hanya ROM/COO |
| peninjau_email | peninjauEmail | fk:USERS.email | server saat ditinjau |
| catatan_peninjau | catatanPeninjau | teks | wajib jika Disetujui/Ditolak |
| tanggal_tinjau / tanggal_diterapkan | | tanggal | server |
| dihapus + audit | | | server |

## 4. DOK_LEGAL → modul Dokumen Legal (17 kolom)

| Kolom sheet | Field aplikasi | Tipe | Validasi server |
|---|---|---|---|
| doc_id | docId | teks | otomatis `DOC-000001` |
| jenis_dokumen | jenisDokumen | ref:JENIS_DOK | wajib (PP/SKD/SOP/IK/SE) |
| nomor_dokumen | nomorDokumen | teks | wajib; unik bersama `versi` |
| judul | judul | teks | wajib |
| unit_penerbit | unitPenerbit | teks | wajib |
| tanggal_terbit | tanggalTerbit | tanggal | wajib |
| tanggal_berlaku | tanggalBerlaku | tanggal | ≥ tanggal_terbit |
| versi | versi | angka | bulat ≥ 1 |
| status | status | ref:STATUS_DOK | default Draft |
| revisi_dari_doc_id | revisiDariDocId | fk:DOK_LEGAL.doc_id | opsional → riwayat revisi; versi lama otomatis jadi "Revisi" |
| url_dokumen | urlDokumen | url | https wajib |
| ringkasan | ringkasan | teks | opsional |
| dihapus + audit | | | server |

## 5. BULETIN → modul Papan Buletin (15 kolom)

| Kolom sheet | Field aplikasi | Tipe | Validasi server |
|---|---|---|---|
| post_id | postId | teks | otomatis `BLT-000001` |
| kategori | kategori | ref:KATEGORI_BULETIN | wajib |
| judul | judul | teks | wajib, ≤ 150 |
| isi | isi | teks | wajib |
| disematkan | disematkan | bool | default FALSE |
| target_cabang | targetCabang | teks | `SEMUA` atau kode cabang dipisah koma (semua valid) |
| tanggal_terbit | tanggalTerbit | tanggal | wajib saat Terbit |
| berlaku_sampai | berlakuSampai | tanggal | opsional, ≥ tanggal_terbit |
| url_lampiran | urlLampiran | url | opsional |
| status | status | ref:STATUS_BULETIN | Draft/Terbit/Arsip |
| dihapus + audit | | | server |

## 6. Tab referensi & konfigurasi

| Tab | Kolom | Dipakai untuk |
|---|---|---|
| MASTER_CABANG | kode_cabang, nama_cabang, wilayah, alamat, kota, telepon, status, tanggal_buka | daftar cabang, filter, hak akses BM/ROO/ROM. **Terisi 7 cabang** (HQ, KRJ, MGD, GNB, PSLM, CLD, CGR); kolom lain kosong |
| USERS | user_id, nama, email, role, wilayah, kode_cabang, status, audit | identitas & role. Login dicocokkan ke `email` + `status = Aktif` |
| REF_LIST | list_name, nilai, urutan, aktif | semua dropdown (44 nilai, 12 daftar) |
| SETTINGS | key, value, keterangan | interval sync, jadwal & retensi backup, idle logout, target default |
| REGISTRY_SHEETS | 13 kolom | sumber tambahan (mis. laporan harian cabang) bila diperlukan |

## 7. Database aplikasi (tidak di spreadsheet)

| Tabel | Isi |
|---|---|
| auth_credentials | email, password_hash (bcrypt), gagal_login, terkunci_sampai, wajib_ganti_password |
| sessions | token, email, kadaluarsa, aktivitas_terakhir |
| sync_status | source_id, status, waktu_sync_terakhir, jumlah_baris, hash_header |
| error_log | waktu, sumber, jenis, pesan, status, diselesaikan_oleh, catatan |
| activity_log | waktu, user, aksi (login/sync/config) |
| audit_log | waktu, user, tab, id_baris, aksi, data_sebelum, data_sesudah |
| backups | waktu, lokasi, ukuran, status |

Password awal: Admin membuat akun → user wajib ganti password saat login pertama.

## 8. Hak akses data (ringkas, diterapkan di server)

| Role | Cakupan cabang | Komplain/BAK/Improvement | Approve | Hapus (soft) | Export |
|---|---|---|---|---|---|
| ADMIN | semua | lihat semua | – | ya | penuh |
| COO | semua | lihat semua | ya | ya | penuh |
| ROM | **semua cabang** (perubahan 16-12-2026; `wilayah` hanya informasi) | lihat, ubah | ya (komplain, improvement) | ya | penuh (semua cabang) |
| ROO | `kode_cabang` miliknya (bisa >1) | lihat, tambah, ubah | tidak | tidak | terbatas (cabangnya) |
| BM | 1 cabang | lihat, tambah, ubah miliknya | tidak | tidak | tidak |

Dokumen Legal & Buletin: semua role lihat; tambah/ubah oleh ADMIN & COO (perlu konfirmasi).

---

## 9. Masih terbuka (tidak menghalangi persetujuan mapping, tapi perlu sebelum go-live)
1. ~~Wilayah & pembagian cabang per ROM~~: **diputuskan 16-12-2026, ROM mengakses semua cabang**; kolom `wilayah` opsional.
2. **Platform hosting** – menentukan database aplikasi (bagian 7) dan cara deploy.
3. **Daftar akun awal** (nama – email – role – cabang) untuk tab USERS.
4. **Logo** (PNG/SVG).
5. Siapa yang boleh menulis Dokumen Legal & Buletin (usulan: ADMIN & COO)?
