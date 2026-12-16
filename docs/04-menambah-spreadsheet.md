# 4. Menambahkan Spreadsheet Baru agar Otomatis Terbaca

Contoh: laporan harian cabang "AEI KRJ - Januari - Laporan Harian".

## Lewat aplikasi (disarankan)
1. **Bagikan** spreadsheet tersebut ke akun pemilik My AEI (cukup *Viewer* untuk mode BACA).
2. Login sebagai Admin → **Administrasi › Sumber Data › + Tambah Sumber**.
3. Isi:
   | Field | Isi |
   |---|---|
   | Nama sumber | mis. `Laporan Harian KRJ Januari 2027` |
   | Link spreadsheet | URL lengkap `https://docs.google.com/spreadsheets/d/...` |
   | Nama tab | nama tab **persis** (huruf besar/kecil & spasi) |
   | Baris header | nomor baris tempat judul kolom berada (default 1) |
   | Jenis | Cabang / Modul / Referensi |
   | Cabang | kode cabang pemilik data (menentukan siapa yang boleh melihat) |
   | Mode akses | BACA (aplikasi tidak menulis ke file ini) |
   | Aktif | TRUE |
4. **Simpan** → aplikasi langsung menguji koneksi & struktur. Hasilnya tampil (Terhubung / Akses ditolak / Struktur berubah / Gagal).
5. Sumber ikut sync terjadwal dan tampil di **Monitoring Sync**. Data bisa dilihat lewat tombol **Lihat Data** (sesuai hak akses cabang).

## Lewat spreadsheet master (alternatif)
Tambah satu baris di tab `REGISTRY_SHEETS` dengan kolom yang sama (`source_id` unik, mis. `SRC-010`; `aktif` = `TRUE`).
Sumber terbaca pada sync berikutnya atau saat Admin menekan **Sync Semua Sekarang**.

## Jika struktur sumber berubah
- Status menjadi **Struktur berubah** dan error tercatat di Riwayat Error.
- Periksa perubahan header. Jika memang disengaja, Admin menekan **Terima Struktur Baru**; lalu **Tandai Error Selesai** dengan catatan.
- Untuk 10 tab master, struktur **tidak bisa diterima begitu saja**: header harus dikembalikan sesuai data mapping (atau kode aplikasi diperbarui).

## Catatan
Data sumber tambahan saat ini **ditampilkan apa adanya** (pratinjau 200 baris) – belum dipetakan ke field/laporan My AEI, sesuai keputusan "laporan cabang dibaca jika perlu". Jika suatu sumber perlu masuk dashboard/laporan, buat data mapping khusus untuk sumber itu terlebih dahulu.
