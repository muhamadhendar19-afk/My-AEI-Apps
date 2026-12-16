/**
 * Administrasi (hanya role ADMIN): akun & role, cabang, sumber data (REGISTRY_SHEETS), pengaturan, backup.
 */
function requireAdmin_(user) {
  requirePerm_(user, 'ADMIN', 'update');
}

function adminData_(user) {
  requirePerm_(user, 'ADMIN', 'view');
  var authMap = {};
  readTable_(systemSs_(), 'AUTH').rows.forEach(function (a) { authMap[String(a.email).toLowerCase()] = a; });
  var users = readTable_(masterSs_(), 'USERS').rows.map(function (u) {
    var o = stripInternal_(u);
    var a = authMap[String(u.email).trim().toLowerCase()];
    o.punya_password = !!a;
    o.terkunci = !!(a && a.terkunci_sampai && String(a.terkunci_sampai) > nowStr_());
    o.wajib_ganti_password = !!(a && (a.wajib_ganti_password === true || a.wajib_ganti_password === 'TRUE'));
    return o;
  });
  return {
    users: users,
    cabang: cabangRows_(),
    registry: readTable_(masterSs_(), 'REGISTRY_SHEETS').rows.map(stripInternal_),
    settings: getSettings_(),
    refs: refLists_(),
    backups: listBackups_(user),
    matrix: permissionMatrix_(),
    masterUrl: masterSs_().getUrl()
  };
}

function nextUserId_(rows) {
  var max = 0;
  rows.forEach(function (r) { var m = /^USR-(\d+)$/.exec(String(r.user_id)); if (m) max = Math.max(max, Number(m[1])); });
  return 'USR-' + ('000' + (max + 1)).slice(-3);
}

function saveUser_(user, p) {
  requireAdmin_(user);
  p = p || {};
  var errors = {};
  var email = String(p.email || '').trim().toLowerCase();
  var role = String(p.role || '').trim().toUpperCase();
  var nama = String(p.nama || '').trim();
  var status = p.status === 'Nonaktif' ? 'Nonaktif' : 'Aktif';
  var wilayah = String(p.wilayah || '').trim();
  var codes = String(p.kode_cabang || '').toUpperCase().split(',').map(function (s) { return s.trim(); }).filter(String);
  var cab = cabangRows_().map(function (c) { return c.kode_cabang; });
  if (nama.length < 2) errors.nama = 'wajib diisi';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'email tidak valid';
  if (!ROLES[role]) errors.role = 'role harus ADMIN/COO/ROM/ROO/BM';
  codes.forEach(function (c) { if (cab.indexOf(c) < 0) errors.kode_cabang = 'kode ' + c + ' tidak terdaftar'; });
  if (role === 'BM' && codes.length !== 1) errors.kode_cabang = 'BM wajib tepat 1 cabang';
  if (role === 'ROO' && codes.length < 1) errors.kode_cabang = 'ROO wajib minimal 1 cabang';
  if (role === 'ROM' && !wilayah) errors.wilayah = 'ROM wajib punya wilayah';
  if ((role === 'COO' || role === 'ADMIN') && codes.length) codes = [];
  if (Object.keys(errors).length) failFields_(errors);

  var created = false, tempPw = null, result;
  result = withLock_(function () {
    var t = readTable_(masterSs_(), 'USERS');
    var existing = t.rows.filter(function (r) { return String(r.email).trim().toLowerCase() === email; })[0];
    if (p.user_id && (!existing || existing.user_id !== p.user_id)) {
      var byId = t.rows.filter(function (r) { return r.user_id === p.user_id; })[0];
      if (!byId) throw appError_('NOT_FOUND', 'User tidak ditemukan.');
      if (existing) throw appError_('VALIDATION', 'Email sudah dipakai user lain.');
      existing = byId;
    }
    if (!p.user_id && existing) throw appError_('VALIDATION', 'Email ' + email + ' sudah terdaftar (' + existing.user_id + ').');
    if (existing && existing.email.toLowerCase() === user.email && (role !== 'ADMIN' || status !== 'Aktif')) {
      throw appError_('VALIDATION', 'Anda tidak bisa menurunkan role / menonaktifkan akun Anda sendiri.');
    }
    var rec = {
      user_id: existing ? existing.user_id : nextUserId_(t.rows), nama: nama, email: email, role: role, wilayah: wilayah,
      kode_cabang: codes.join(','), status: status,
      dibuat_oleh: existing ? existing.dibuat_oleh : user.email, dibuat_pada: existing ? existing.dibuat_pada : nowStr_(),
      diubah_oleh: existing ? user.email : '', diubah_pada: existing ? nowStr_() : ''
    };
    if (existing) updateObj_(masterSs_(), 'USERS', existing._row, rec);
    else { appendObj_(masterSs_(), 'USERS', rec); created = true; }
    audit_(user, 'USERS', rec.user_id, '', existing ? 'UPDATE' : 'CREATE', existing || null, rec);
    return rec;
  });
  if (created) {
    tempPw = generateTempPassword_();
    setPassword_(email, tempPw, true);
    activity_(user.email, 'BUAT_AKUN', email + ' (' + role + ')');
  } else {
    activity_(user.email, 'UBAH_AKUN', email);
  }
  return { user: result, tempPassword: tempPw };
}

function resetUserPassword_(user, email) {
  requireAdmin_(user);
  var u = findUser_(email);
  if (!u) throw appError_('NOT_FOUND', 'User tidak ditemukan.');
  var tempPw = generateTempPassword_();
  withLock_(function () { setPassword_(u.email, tempPw, true); });
  activity_(user.email, 'RESET_PASSWORD', u.email);
  audit_(user, 'AUTH', u.email, '', 'RESET_PASSWORD (password sementara dibuat, nilai tidak dicatat)', null, null);
  return { email: u.email, tempPassword: tempPw };
}

function saveCabang_(user, p) {
  requireAdmin_(user);
  p = p || {};
  var errors = {};
  var kode = String(p.kode_cabang || '').trim().toUpperCase();
  if (!/^[A-Z]{2,6}$/.test(kode)) errors.kode_cabang = '2–6 huruf kapital';
  if (String(p.nama_cabang || '').trim().length < 2) errors.nama_cabang = 'wajib diisi';
  if (p.status && ['Aktif', 'Tutup'].indexOf(p.status) < 0) errors.status = 'Aktif atau Tutup';
  if (p.tanggal_buka && !isValidDate_(String(p.tanggal_buka))) errors.tanggal_buka = 'format YYYY-MM-DD';
  if (p.telepon && !/^[0-9+ ()-]{5,20}$/.test(String(p.telepon))) errors.telepon = 'format tidak valid';
  if (Object.keys(errors).length) failFields_(errors);
  return withLock_(function () {
    var t = readTable_(masterSs_(), 'MASTER_CABANG');
    var old = t.rows.filter(function (r) { return String(r.kode_cabang).toUpperCase() === kode; })[0];
    if (p.isNew && old) throw appError_('VALIDATION', 'Kode cabang ' + kode + ' sudah ada.');
    var rec = {
      kode_cabang: kode, nama_cabang: String(p.nama_cabang).trim(), wilayah: String(p.wilayah || '').trim(),
      alamat: String(p.alamat || '').trim(), kota: String(p.kota || '').trim(), telepon: String(p.telepon || '').trim(),
      status: p.status || 'Aktif', tanggal_buka: p.tanggal_buka || ''
    };
    if (old) updateObj_(masterSs_(), 'MASTER_CABANG', old._row, rec);
    else appendObj_(masterSs_(), 'MASTER_CABANG', rec);
    audit_(user, 'MASTER_CABANG', kode, kode, old ? 'UPDATE' : 'CREATE', old || null, rec);
    return rec;
  });
}

function saveRegistry_(user, p) {
  requireAdmin_(user);
  p = p || {};
  var errors = {};
  var url = String(p.spreadsheet_url || '').trim();
  if (!spreadsheetIdFromUrl_(url) || !/^https:\/\/docs\.google\.com\/spreadsheets\/d\//.test(url)) errors.spreadsheet_url = 'harus link Google Sheets (https://docs.google.com/spreadsheets/d/...)';
  if (String(p.nama_sumber || '').trim().length < 3) errors.nama_sumber = 'wajib diisi';
  if (!String(p.nama_tab || '').trim()) errors.nama_tab = 'wajib diisi (nama tab persis)';
  if (['Cabang', 'Modul', 'Referensi'].indexOf(p.jenis_sumber) < 0) errors.jenis_sumber = 'Cabang/Modul/Referensi';
  if (['DOK_LEGAL', 'KOMPLAIN', 'BAK', 'IMPROVEMENT', 'BULETIN', 'LAINNYA'].indexOf(p.modul) < 0) errors.modul = 'modul tidak dikenal';
  if (['BACA', 'BACA_TULIS'].indexOf(p.mode_akses || 'BACA') < 0) errors.mode_akses = 'BACA/BACA_TULIS';
  var hr = Number(p.baris_header || 1);
  if (!(hr >= 1 && hr <= 50 && Math.floor(hr) === hr)) errors.baris_header = 'angka 1–50';
  var kc = String(p.kode_cabang || '').trim().toUpperCase();
  if (kc && cabangRows_().map(function (c) { return c.kode_cabang; }).indexOf(kc) < 0) errors.kode_cabang = 'kode tidak terdaftar';
  if (Object.keys(errors).length) failFields_(errors);
  var rec = withLock_(function () {
    var t = readTable_(masterSs_(), 'REGISTRY_SHEETS');
    var old = p.source_id ? t.rows.filter(function (r) { return r.source_id === p.source_id; })[0] : null;
    if (p.source_id && !old) throw appError_('NOT_FOUND', 'Sumber tidak ditemukan.');
    var max = 0;
    t.rows.forEach(function (r) { var m = /^SRC-(\d+)$/.exec(String(r.source_id)); if (m) max = Math.max(max, Number(m[1])); });
    var r = {
      source_id: old ? old.source_id : 'SRC-' + ('000' + (max + 1)).slice(-3), nama_sumber: String(p.nama_sumber).trim(),
      jenis_sumber: p.jenis_sumber, modul: p.modul, kode_cabang: kc, spreadsheet_url: url, nama_tab: String(p.nama_tab).trim(),
      baris_header: hr, mode_akses: p.mode_akses || 'BACA', aktif: p.aktif !== false && p.aktif !== 'FALSE',
      catatan: String(p.catatan || '').trim().slice(0, 500),
      dibuat_oleh: old ? old.dibuat_oleh : user.email, dibuat_pada: old ? old.dibuat_pada : nowStr_()
    };
    if (old) updateObj_(masterSs_(), 'REGISTRY_SHEETS', old._row, r);
    else appendObj_(masterSs_(), 'REGISTRY_SHEETS', r);
    audit_(user, 'REGISTRY_SHEETS', r.source_id, kc, old ? 'UPDATE' : 'CREATE', old || null, r);
    return r;
  });
  activity_(user.email, 'UBAH_KONFIGURASI', 'Sumber data ' + rec.source_id);
  var check = rec.aktif ? runSync_(user, rec.source_id, 'sync')[0] : null;
  return { source: rec, check: check };
}

var SETTING_RULES_ = {
  sync_interval_menit: function (v) { return [5, 10, 15, 30, 60, 120, 240, 360, 720, 1440].indexOf(Number(v)) >= 0 ? Number(v) : null; },
  backup_jam: function (v) { return /^([01]\d|2[0-3]):00$/.test(String(v)) ? String(v) : null; },
  backup_retensi_hari: function (v) { v = Number(v); return v >= 1 && v <= 365 && Math.floor(v) === v ? v : null; },
  sesi_idle_menit: function (v) { v = Number(v); return v >= 5 && v <= 240 && Math.floor(v) === v ? v : null; },
  target_default_komplain_hari: function (v) { v = Number(v); return v >= 1 && v <= 90 && Math.floor(v) === v ? v : null; }
};
var SETTING_HINT_ = {
  sync_interval_menit: '5, 10, 15, 30, 60, 120, 240, 360, 720, atau 1440',
  backup_jam: 'format HH:00 (jam penuh, WIB)', backup_retensi_hari: '1–365', sesi_idle_menit: '5–240',
  target_default_komplain_hari: '1–90'
};

function saveSettings_(user, p) {
  requireAdmin_(user);
  var errors = {}, clean = {};
  Object.keys(p || {}).forEach(function (k) {
    if (!SETTING_RULES_[k]) { errors[k] = 'pengaturan tidak dikenal'; return; }
    var v = SETTING_RULES_[k](p[k]);
    if (v === null) errors[k] = 'harus ' + SETTING_HINT_[k];
    else clean[k] = v;
  });
  if (Object.keys(errors).length) failFields_(errors);
  withLock_(function () {
    var ss = masterSs_();
    var t = readTable_(ss, 'SETTINGS');
    Object.keys(clean).forEach(function (k) {
      var row = t.rows.filter(function (r) { return r.key === k; })[0];
      var rec = { key: k, value: clean[k], keterangan: row ? row.keterangan : '' };
      if (row) updateObj_(ss, 'SETTINGS', row._row, rec);
      else appendObj_(ss, 'SETTINGS', rec);
      audit_(user, 'SETTINGS', k, '', 'UPDATE', row || null, rec);
    });
  });
  getSettings_._cache = null;
  installTriggers_();
  activity_(user.email, 'UBAH_KONFIGURASI', { settings: clean });
  return getSettings_();
}

function auditList_(user, f) {
  requirePerm_(user, 'AUDIT', 'view');
  f = f || {};
  return listLog_('AUDIT_LOG', function (a) {
    if (f.tab && a.tab !== f.tab) return false;
    if (f.user && String(a.user).toLowerCase().indexOf(String(f.user).toLowerCase()) < 0) return false;
    if (f.from && String(a.waktu).slice(0, 10) < f.from) return false;
    if (f.to && String(a.waktu).slice(0, 10) > f.to) return false;
    if (f.q && (String(a.id_baris) + ' ' + a.aksi).toLowerCase().indexOf(String(f.q).toLowerCase()) < 0) return false;
    return true;
  }, Math.min(Number(f.limit) || 300, 1000));
}
