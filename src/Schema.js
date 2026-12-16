/**
 * Skema = header PERSIS sesuai data mapping final (disetujui 16 Des 2026).
 * Jika header di spreadsheet berbeda, aplikasi menolak membaca tab tsb
 * (status "Struktur berubah") alih-alih diam-diam salah baca.
 */
var AUDIT_COLS = ['dibuat_oleh', 'dibuat_pada', 'diubah_oleh', 'diubah_pada'];

var MASTER_SCHEMA = {
  REGISTRY_SHEETS: ['source_id', 'nama_sumber', 'jenis_sumber', 'modul', 'kode_cabang', 'spreadsheet_url', 'nama_tab',
    'baris_header', 'mode_akses', 'aktif', 'catatan', 'dibuat_oleh', 'dibuat_pada'],
  MASTER_CABANG: ['kode_cabang', 'nama_cabang', 'wilayah', 'alamat', 'kota', 'telepon', 'status', 'tanggal_buka'],
  USERS: ['user_id', 'nama', 'email', 'role', 'wilayah', 'kode_cabang', 'status'].concat(AUDIT_COLS),
  REF_LIST: ['list_name', 'nilai', 'urutan', 'aktif'],
  SETTINGS: ['key', 'value', 'keterangan'],
  DOK_LEGAL: ['doc_id', 'jenis_dokumen', 'nomor_dokumen', 'judul', 'unit_penerbit', 'tanggal_terbit', 'tanggal_berlaku',
    'versi', 'status', 'revisi_dari_doc_id', 'url_dokumen', 'ringkasan', 'dihapus'].concat(AUDIT_COLS),
  KOMPLAIN: ['no_registrasi', 'tanggal_lapor', 'kode_cabang', 'nama_nasabah', 'kontak_nasabah', 'kategori', 'nilai_klaim',
    'uraian', 'pic_email', 'target_selesai', 'status', 'tindak_lanjut', 'tanggal_selesai', 'approval_status',
    'disetujui_oleh', 'disetujui_pada', 'dihapus'].concat(AUDIT_COLS),
  BAK: ['no_bak', 'tanggal_kejadian', 'jam_kejadian', 'kode_cabang', 'lokasi_detail', 'jenis_kejadian', 'kronologi',
    'estimasi_kerugian', 'saksi', 'tindakan', 'pelapor_email', 'status', 'hasil_investigasi', 'tanggal_selesai',
    'dihapus'].concat(AUDIT_COLS),
  IMPROVEMENT: ['no_imp', 'tanggal_pengajuan', 'pengusul_email', 'unit', 'kode_cabang', 'area', 'masalah', 'usulan',
    'manfaat', 'status', 'peninjau_email', 'catatan_peninjau', 'tanggal_tinjau', 'tanggal_diterapkan',
    'dihapus'].concat(AUDIT_COLS),
  BULETIN: ['post_id', 'kategori', 'judul', 'isi', 'disematkan', 'target_cabang', 'tanggal_terbit', 'berlaku_sampai',
    'url_lampiran', 'status', 'dihapus'].concat(AUDIT_COLS)
};

/** Spreadsheet sistem terpisah (dibuat setup()) – data teknis, bukan data bisnis. */
var SYSTEM_SCHEMA = {
  AUTH: ['email', 'password_hash', 'salt', 'iterasi', 'gagal_login', 'terkunci_sampai', 'wajib_ganti_password',
    'password_diubah_pada'],
  AUDIT_LOG: ['waktu', 'user', 'tab', 'id_baris', 'kode_cabang', 'aksi', 'data_sebelum', 'data_sesudah'],
  ERROR_LOG: ['error_id', 'waktu', 'source_id', 'jenis', 'pesan', 'status', 'jumlah_kejadian', 'diselesaikan_oleh',
    'diselesaikan_pada', 'catatan'],
  ACTIVITY_LOG: ['waktu', 'user', 'aksi', 'detail'],
  SYNC_STATUS: ['source_id', 'nama_sumber', 'status', 'waktu_sync_terakhir', 'jumlah_baris', 'hash_header',
    'pesan_terakhir'],
  BACKUPS: ['backup_id', 'waktu', 'jenis', 'file_master_id', 'file_sistem_id', 'nama_file', 'dibuat_oleh', 'status']
};

/**
 * Definisi field modul. Tipe: text, longtext, date, time, rupiah, int, bool, email, url,
 * ref (list REF_LIST), cabang (FK MASTER_CABANG), user (FK USERS.email), cabanglist.
 * input: true = boleh diisi user lewat form; selain itu diisi server.
 */
var MODULES = {
  KOMPLAIN: {
    label: 'Komplain & Klaim', tab: 'KOMPLAIN', key: 'no_registrasi', prefix: 'KMP', branchField: 'kode_cabang',
    dateField: 'tanggal_lapor', statusField: 'status', approvable: true,
    fields: {
      no_registrasi: { label: 'No. Registrasi', type: 'text' },
      tanggal_lapor: { label: 'Tanggal Lapor', type: 'date', input: true, required: true },
      kode_cabang: { label: 'Cabang', type: 'cabang', input: true, required: true },
      nama_nasabah: { label: 'Nama Nasabah', type: 'text', input: true, required: true, min: 2, max: 100 },
      kontak_nasabah: { label: 'Kontak Nasabah', type: 'text', input: true, max: 20, pattern: /^[0-9+ ]*$/, sensitive: true },
      kategori: { label: 'Kategori', type: 'ref', list: 'KATEGORI_KOMPLAIN', input: true, required: true },
      nilai_klaim: { label: 'Nilai Klaim (Rp)', type: 'rupiah', input: true },
      uraian: { label: 'Uraian', type: 'longtext', input: true, required: true, max: 2000 },
      pic_email: { label: 'PIC', type: 'user', input: true, required: true },
      target_selesai: { label: 'Target Selesai', type: 'date', input: true },
      status: { label: 'Status', type: 'ref', list: 'STATUS_KOMPLAIN', input: true },
      tindak_lanjut: { label: 'Tindak Lanjut', type: 'longtext', input: true, max: 2000 },
      tanggal_selesai: { label: 'Tanggal Selesai', type: 'date' },
      approval_status: { label: 'Approval', type: 'ref', list: 'APPROVAL_STATUS' },
      disetujui_oleh: { label: 'Disetujui Oleh', type: 'email' },
      disetujui_pada: { label: 'Disetujui Pada', type: 'text' }
    }
  },
  BAK: {
    label: 'Berita Acara Kejadian', tab: 'BAK', key: 'no_bak', prefix: 'BAK', branchField: 'kode_cabang',
    dateField: 'tanggal_kejadian', statusField: 'status',
    fields: {
      no_bak: { label: 'No. BAK', type: 'text' },
      tanggal_kejadian: { label: 'Tanggal Kejadian', type: 'date', input: true, required: true },
      jam_kejadian: { label: 'Jam Kejadian', type: 'time', input: true, required: true },
      kode_cabang: { label: 'Cabang', type: 'cabang', input: true, required: true },
      lokasi_detail: { label: 'Lokasi Detail', type: 'text', input: true, max: 200 },
      jenis_kejadian: { label: 'Jenis Kejadian', type: 'ref', list: 'JENIS_BAK', input: true, required: true },
      kronologi: { label: 'Kronologi', type: 'longtext', input: true, required: true, max: 5000 },
      estimasi_kerugian: { label: 'Estimasi Kerugian (Rp)', type: 'rupiah', input: true },
      saksi: { label: 'Saksi', type: 'text', input: true, max: 500 },
      tindakan: { label: 'Tindakan', type: 'longtext', input: true, max: 2000 },
      pelapor_email: { label: 'Pelapor', type: 'email' },
      status: { label: 'Status', type: 'ref', list: 'STATUS_BAK', input: true },
      hasil_investigasi: { label: 'Hasil Investigasi', type: 'longtext', input: true, max: 5000 },
      tanggal_selesai: { label: 'Tanggal Selesai', type: 'date' }
    }
  },
  IMPROVEMENT: {
    label: 'Improvement', tab: 'IMPROVEMENT', key: 'no_imp', prefix: 'IMP', branchField: 'kode_cabang',
    dateField: 'tanggal_pengajuan', statusField: 'status', approvable: true,
    fields: {
      no_imp: { label: 'No. Improvement', type: 'text' },
      tanggal_pengajuan: { label: 'Tanggal Pengajuan', type: 'date', input: true, required: true },
      pengusul_email: { label: 'Pengusul', type: 'email' },
      unit: { label: 'Unit', type: 'text', input: true, required: true, max: 100 },
      kode_cabang: { label: 'Cabang', type: 'cabang', input: true },
      area: { label: 'Area', type: 'ref', list: 'AREA_IMP', input: true, required: true },
      masalah: { label: 'Masalah', type: 'longtext', input: true, required: true, max: 2000 },
      usulan: { label: 'Usulan', type: 'longtext', input: true, required: true, max: 2000 },
      manfaat: { label: 'Manfaat', type: 'longtext', input: true, required: true, max: 2000 },
      status: { label: 'Status', type: 'ref', list: 'STATUS_IMP' },
      peninjau_email: { label: 'Peninjau', type: 'email' },
      catatan_peninjau: { label: 'Catatan Peninjau', type: 'longtext', max: 2000 },
      tanggal_tinjau: { label: 'Tanggal Tinjau', type: 'date' },
      tanggal_diterapkan: { label: 'Tanggal Diterapkan', type: 'date' }
    }
  },
  DOK_LEGAL: {
    label: 'Dokumen Legal', tab: 'DOK_LEGAL', key: 'doc_id', prefix: 'DOC', idStyle: 'serial',
    dateField: 'tanggal_terbit', statusField: 'status',
    fields: {
      doc_id: { label: 'ID', type: 'text' },
      jenis_dokumen: { label: 'Jenis', type: 'ref', list: 'JENIS_DOK', input: true, required: true },
      nomor_dokumen: { label: 'Nomor Dokumen', type: 'text', input: true, required: true, max: 100 },
      judul: { label: 'Judul', type: 'text', input: true, required: true, max: 250 },
      unit_penerbit: { label: 'Unit Penerbit', type: 'text', input: true, required: true, max: 100 },
      tanggal_terbit: { label: 'Tanggal Terbit', type: 'date', input: true, required: true },
      tanggal_berlaku: { label: 'Tanggal Berlaku', type: 'date', input: true },
      versi: { label: 'Versi', type: 'int', input: true, min: 1 },
      status: { label: 'Status', type: 'ref', list: 'STATUS_DOK', input: true },
      revisi_dari_doc_id: { label: 'Revisi dari (ID)', type: 'text', input: true, max: 20 },
      url_dokumen: { label: 'Link Dokumen', type: 'url', input: true },
      ringkasan: { label: 'Ringkasan', type: 'longtext', input: true, max: 2000 }
    }
  },
  BULETIN: {
    label: 'Papan Buletin', tab: 'BULETIN', key: 'post_id', prefix: 'BLT', idStyle: 'serial',
    dateField: 'tanggal_terbit', statusField: 'status',
    fields: {
      post_id: { label: 'ID', type: 'text' },
      kategori: { label: 'Kategori', type: 'ref', list: 'KATEGORI_BULETIN', input: true, required: true },
      judul: { label: 'Judul', type: 'text', input: true, required: true, max: 150 },
      isi: { label: 'Isi', type: 'longtext', input: true, required: true, max: 5000 },
      disematkan: { label: 'Sematkan', type: 'bool', input: true },
      target_cabang: { label: 'Target Cabang', type: 'cabanglist', input: true },
      tanggal_terbit: { label: 'Tanggal Terbit', type: 'date', input: true },
      berlaku_sampai: { label: 'Berlaku Sampai', type: 'date', input: true },
      url_lampiran: { label: 'Link Lampiran', type: 'url', input: true },
      status: { label: 'Status', type: 'ref', list: 'STATUS_BULETIN', input: true, required: true }
    }
  }
};

function moduleDef_(name) {
  var m = MODULES[name];
  if (!m) throw appError_('BAD_REQUEST', 'Modul tidak dikenal: ' + name);
  return m;
}
