/**
 * Layanan modul data: Komplain & Klaim, BAK, Improvement, Dokumen Legal, Papan Buletin.
 * Semua validasi, penomoran otomatis, cakupan cabang, dan audit dilakukan di server.
 */

/* ---------- Data referensi ---------- */

function refLists_() {
  var out = {};
  readTable_(masterSs_(), 'REF_LIST').rows
    .filter(function (r) { return r.aktif === true || String(r.aktif).toUpperCase() === 'TRUE'; })
    .sort(function (a, b) { return Number(a.urutan) - Number(b.urutan); })
    .forEach(function (r) {
      var k = String(r.list_name).trim();
      (out[k] = out[k] || []).push(String(r.nilai).trim());
    });
  return out;
}

function cabangRows_() {
  return readTable_(masterSs_(), 'MASTER_CABANG').rows.map(function (c) {
    var o = stripInternal_(c);
    o.kode_cabang = String(o.kode_cabang).trim().toUpperCase();
    return o;
  }).filter(function (c) { return c.kode_cabang; });
}

function activeUsers_() {
  return readTable_(masterSs_(), 'USERS').rows
    .filter(function (u) { return String(u.status) === 'Aktif'; })
    .map(function (u) { return { email: String(u.email).trim().toLowerCase(), nama: u.nama, role: u.role }; });
}

function validationCtx_() {
  var cab = cabangRows_();
  return {
    refs: refLists_(),
    cabang: cab.filter(function (c) { return c.status !== 'Tutup'; }).map(function (c) { return c.kode_cabang; }),
    users: activeUsers_().map(function (u) { return u.email; })
  };
}

/* ---------- Validasi ---------- */

function isValidDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var p = s.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  return d.getUTCFullYear() === p[0] && d.getUTCMonth() === p[1] - 1 && d.getUTCDate() === p[2];
}

function coerceField_(spec, v, ctx) {
  if (v === undefined || v === null) v = '';
  if (typeof v === 'string') v = v.trim();
  if (spec.type === 'bool') return v === true || String(v).toUpperCase() === 'TRUE';
  if (v === '') {
    if (spec.required) throw new Error('wajib diisi');
    return '';
  }
  var s = String(v);
  switch (spec.type) {
    case 'text':
    case 'longtext':
      if (spec.min && s.length < spec.min) throw new Error('minimal ' + spec.min + ' karakter');
      if (spec.max && s.length > spec.max) throw new Error('maksimal ' + spec.max + ' karakter');
      if (spec.pattern && !spec.pattern.test(s)) throw new Error('format tidak valid');
      return s;
    case 'date':
      if (!isValidDate_(s)) throw new Error('tanggal tidak valid (format YYYY-MM-DD)');
      return s;
    case 'time':
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw new Error('jam tidak valid (format HH:MM)');
      return s;
    case 'rupiah': {
      var clean = s.replace(/[.\s]/g, '').replace(/^Rp/i, '');
      if (!/^\d{1,13}$/.test(clean)) throw new Error('harus angka bulat ≥ 0 (tanpa desimal)');
      return Number(clean);
    }
    case 'int':
      if (!/^\d{1,6}$/.test(s) || Number(s) < (spec.min || 0)) throw new Error('harus angka bulat ≥ ' + (spec.min || 0));
      return Number(s);
    case 'email':
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new Error('email tidak valid');
      return s.toLowerCase();
    case 'url':
      if (!/^https:\/\/[^\s]{4,500}$/.test(s)) throw new Error('harus link https:// yang valid');
      return s;
    case 'ref': {
      var list = ctx.refs[spec.list] || [];
      if (list.indexOf(s) < 0) throw new Error('nilai tidak ada di daftar ' + spec.list);
      return s;
    }
    case 'cabang': {
      var kc = s.toUpperCase();
      if (ctx.cabang.indexOf(kc) < 0) throw new Error('kode cabang tidak terdaftar/aktif');
      return kc;
    }
    case 'user': {
      var em = s.toLowerCase();
      if (ctx.users.indexOf(em) < 0) throw new Error('user tidak terdaftar/aktif');
      return em;
    }
    case 'cabanglist': {
      var up = s.toUpperCase().replace(/\s/g, '');
      if (up === 'SEMUA') return 'SEMUA';
      var parts = up.split(',').filter(String);
      parts.forEach(function (p) { if (ctx.cabang.indexOf(p) < 0) throw new Error('kode cabang "' + p + '" tidak terdaftar'); });
      return parts.join(',');
    }
  }
  throw new Error('tipe field tidak dikenal');
}

function failFields_(errors) {
  var keys = Object.keys(errors);
  var msg = 'Data tidak valid: ' + keys.map(function (k) { return k + ' ' + errors[k]; }).join('; ');
  throw appError_('VALIDATION', msg, { fields: errors });
}

/** Ambil & validasi field input dari payload (hanya field input:true yang diterima). */
function readInput_(mod, payload, ctx, base) {
  var rec = base ? JSON.parse(JSON.stringify(base)) : {};
  var errors = {};
  Object.keys(mod.fields).forEach(function (f) {
    var spec = mod.fields[f];
    if (!spec.input) return;
    var has = payload && Object.prototype.hasOwnProperty.call(payload, f);
    if (!has && base) return; // update parsial: field tidak dikirim = tidak berubah
    try {
      rec[f] = coerceField_(spec, has ? payload[f] : '', ctx);
    } catch (e) {
      errors[f] = e.message;
    }
  });
  return { rec: rec, errors: errors };
}

/* ---------- Penomoran otomatis ---------- */

function nextId_(mod, rows) {
  var ids = rows.map(function (r) { return String(r[mod.key]); });
  if (mod.idStyle === 'serial') {
    var max = 0;
    ids.forEach(function (id) {
      var m = new RegExp('^' + mod.prefix + '-(\\d+)$').exec(id);
      if (m) max = Math.max(max, Number(m[1]));
    });
    return mod.prefix + '-' + ('000000' + (max + 1)).slice(-6);
  }
  var ym = Utilities.formatDate(now_(), APP.TZ, 'yyyyMM');
  var head = mod.prefix + '/' + ym + '/';
  var n = 0;
  ids.forEach(function (id) {
    if (id.indexOf(head) === 0) n = Math.max(n, Number(id.slice(head.length)) || 0);
  });
  var num = String(n + 1);
  while (num.length < 3) num = '0' + num;
  return head + num;
}

/* ---------- Cakupan & visibilitas ---------- */

function isDeleted_(r) {
  return r.dihapus === true || String(r.dihapus).toUpperCase() === 'TRUE';
}

function visibleRows_(user, modName, rows) {
  var mod = moduleDef_(modName);
  var scope = branchScope_(user);
  if (modName === 'DOK_LEGAL') {
    var canWrite = can_(user, 'DOK_LEGAL', 'create');
    return rows.filter(function (r) { return canWrite || r.status !== 'Draft'; });
  }
  if (modName === 'BULETIN') {
    if (can_(user, 'BULETIN', 'create')) return rows;
    var today = today_();
    return rows.filter(function (r) {
      if (r.status !== 'Terbit') return false;
      if (r.tanggal_terbit && r.tanggal_terbit > today) return false;
      if (r.berlaku_sampai && r.berlaku_sampai < today) return false;
      var tgt = String(r.target_cabang || 'SEMUA');
      if (tgt === 'SEMUA' || scope === null) return true;
      return tgt.split(',').some(function (k) { return scope.indexOf(k) >= 0; });
    });
  }
  return rows.filter(function (r) { return canSeeRecord_(user, mod, r, scope); });
}

/* ---------- Operasi ---------- */

function listRecords_(user, modName, f) {
  requirePerm_(user, modName, 'view');
  f = f || {};
  var mod = moduleDef_(modName);
  var t = readTable_(masterSs_(), mod.tab);
  var rows = t.rows.filter(function (r) { return !isDeleted_(r); });
  rows = visibleRows_(user, modName, rows);
  if (f.cabang && mod.branchField) rows = rows.filter(function (r) { return r[mod.branchField] === String(f.cabang).toUpperCase(); });
  if (f.status) rows = rows.filter(function (r) { return r[mod.statusField] === f.status; });
  if (f.jenis) {
    var jf = { DOK_LEGAL: 'jenis_dokumen', KOMPLAIN: 'kategori', BAK: 'jenis_kejadian', IMPROVEMENT: 'area', BULETIN: 'kategori' }[modName];
    rows = rows.filter(function (r) { return r[jf] === f.jenis; });
  }
  if (f.from) rows = rows.filter(function (r) { return String(r[mod.dateField]) >= f.from; });
  if (f.to) rows = rows.filter(function (r) { return String(r[mod.dateField]) && String(r[mod.dateField]) <= f.to; });
  if (f.q) {
    var q = String(f.q).toLowerCase();
    rows = rows.filter(function (r) {
      return Object.keys(mod.fields).some(function (k) { return String(r[k]).toLowerCase().indexOf(q) >= 0; });
    });
  }
  rows.sort(function (a, b) {
    if (modName === 'BULETIN' && a.disematkan !== b.disematkan) return a.disematkan === true ? -1 : 1;
    return String(b[mod.dateField]).localeCompare(String(a[mod.dateField])) || (b._row - a._row);
  });
  var out = rows.map(stripInternal_);
  return {
    rows: out,
    meta: {
      total: out.length, diambil_pada: nowStr_(), sumber: masterSs_().getUrl(), tab: mod.tab,
      total_baris_sheet: t.rows.length
    }
  };
}

function findRecord_(mod, id) {
  var t = readTable_(masterSs_(), mod.tab);
  var r = t.rows.filter(function (x) { return String(x[mod.key]) === String(id); })[0];
  if (!r || isDeleted_(r)) throw appError_('NOT_FOUND', 'Data ' + id + ' tidak ditemukan.');
  return { rec: r, rows: t.rows };
}

function assertBranchAllowed_(user, mod, rec) {
  if (!mod.branchField) return;
  var kc = rec[mod.branchField];
  if (!kc) return;
  if (!inScope_(user, kc)) throw appError_('FORBIDDEN', 'Cabang ' + kc + ' di luar cakupan akses Anda.');
}

function createRecord_(user, modName, payload) {
  requirePerm_(user, modName, 'create');
  var mod = moduleDef_(modName);
  var ctx = validationCtx_();
  var input = readInput_(mod, payload, ctx, null);
  var rec = input.rec, errors = input.errors;
  if (user.role === 'BM' && mod.branchField) {
    // BM hanya bisa input untuk cabangnya sendiri
    if (rec[mod.branchField] && rec[mod.branchField] !== user.kode_cabang[0]) errors[mod.branchField] = 'BM hanya bisa input untuk cabang ' + user.kode_cabang[0];
  }
  applyRules_(user, modName, rec, null, ctx, errors);
  if (Object.keys(errors).length) failFields_(errors);
  assertBranchAllowed_(user, mod, rec);

  return withLock_(function () {
    var t = readTable_(masterSs_(), mod.tab);
    if (modName === 'DOK_LEGAL') checkDocUnique_(t.rows, rec, null);
    rec[mod.key] = nextId_(mod, t.rows);
    rec.dihapus = false;
    rec.dibuat_oleh = user.email;
    rec.dibuat_pada = nowStr_();
    rec.diubah_oleh = '';
    rec.diubah_pada = '';
    appendObj_(masterSs_(), mod.tab, rec);
    audit_(user, mod.tab, rec[mod.key], rec[mod.branchField], 'CREATE', null, rec);
    if (modName === 'DOK_LEGAL') supersedeOldDoc_(user, t.rows, rec);
    return rec;
  });
}

function canEditRow_(user, modName, mod, rec) {
  if (user.role === 'BM' && rec.dibuat_oleh !== user.email) return false;
  if (mod.branchField && rec[mod.branchField]) return inScope_(user, rec[mod.branchField]);
  if (mod.branchField) return ['ADMIN', 'COO', 'ROM'].indexOf(user.role) >= 0 || rec.dibuat_oleh === user.email;
  return true;
}

function updateRecord_(user, modName, id, payload) {
  requirePerm_(user, modName, 'update');
  var mod = moduleDef_(modName);
  var ctx = validationCtx_();
  return withLock_(function () {
    var found = findRecord_(mod, id);
    var old = found.rec;
    if (!canEditRow_(user, modName, mod, old)) throw appError_('FORBIDDEN', 'Anda tidak berhak mengubah data ' + id + '.');
    if (mod.approvable && old.approval_status === 'Disetujui' && !can_(user, modName, 'approve')) {
      throw appError_('FORBIDDEN', 'Data sudah disetujui dan hanya bisa diubah oleh ROM/COO.');
    }
    var input = readInput_(mod, payload, ctx, old);
    var rec = input.rec, errors = input.errors;
    if (user.role === 'BM' && mod.branchField && rec[mod.branchField] !== old[mod.branchField]) {
      errors[mod.branchField] = 'BM tidak bisa memindahkan data ke cabang lain';
    }
    applyRules_(user, modName, rec, old, ctx, errors);
    if (Object.keys(errors).length) failFields_(errors);
    assertBranchAllowed_(user, mod, rec);
    if (modName === 'DOK_LEGAL') checkDocUnique_(found.rows, rec, old);
    rec.diubah_oleh = user.email;
    rec.diubah_pada = nowStr_();
    updateObj_(masterSs_(), mod.tab, old._row, rec);
    audit_(user, mod.tab, id, rec[mod.branchField], 'UPDATE', old, rec);
    if (modName === 'DOK_LEGAL') supersedeOldDoc_(user, found.rows, rec);
    return stripInternal_(rec);
  });
}

function deleteRecord_(user, modName, id, reason) {
  requirePerm_(user, modName, 'delete');
  var mod = moduleDef_(modName);
  if (!reason || String(reason).trim().length < 5) throw appError_('VALIDATION', 'Alasan penghapusan wajib diisi (min. 5 karakter).');
  return withLock_(function () {
    var found = findRecord_(mod, id);
    var old = found.rec;
    assertBranchAllowed_(user, mod, old);
    var rec = JSON.parse(JSON.stringify(old));
    rec.dihapus = true;
    rec.diubah_oleh = user.email;
    rec.diubah_pada = nowStr_();
    updateObj_(masterSs_(), mod.tab, old._row, rec);
    audit_(user, mod.tab, id, rec[mod.branchField], 'DELETE (soft): ' + String(reason).trim().slice(0, 200), old, rec);
    return true;
  });
}

/** Approval: Komplain (approval_status) & Improvement (status tinjauan). Hanya ROM/COO. */
function approveRecord_(user, modName, id, decision, note) {
  requirePerm_(user, modName, 'approve');
  var mod = moduleDef_(modName);
  if (!mod.approvable) throw appError_('BAD_REQUEST', 'Modul ini tidak memiliki approval.');
  note = String(note || '').trim().slice(0, 2000);
  return withLock_(function () {
    var found = findRecord_(mod, id);
    var old = found.rec;
    assertBranchAllowed_(user, mod, old);
    if (!canSeeRecord_(user, mod, old, branchScope_(user))) throw appError_('FORBIDDEN', 'Data di luar cakupan Anda.');
    var rec = JSON.parse(JSON.stringify(old));
    if (modName === 'KOMPLAIN') {
      if (['Disetujui', 'Ditolak'].indexOf(decision) < 0) throw appError_('VALIDATION', 'Keputusan harus Disetujui atau Ditolak.');
      if (old.approval_status !== 'Menunggu' && old.approval_status !== '') throw appError_('VALIDATION', 'Komplain ini sudah diputuskan (' + old.approval_status + ').');
      if (decision === 'Ditolak' && note.length < 5) throw appError_('VALIDATION', 'Alasan penolakan wajib diisi.');
      rec.approval_status = decision;
      rec.disetujui_oleh = user.email;
      rec.disetujui_pada = nowStr_();
    } else {
      var allowed = { Diajukan: ['Ditinjau', 'Disetujui', 'Ditolak'], Ditinjau: ['Disetujui', 'Ditolak'], Disetujui: ['Diterapkan'] };
      if ((allowed[old.status] || []).indexOf(decision) < 0) {
        throw appError_('VALIDATION', 'Perubahan status dari "' + old.status + '" ke "' + decision + '" tidak diizinkan.');
      }
      if ((decision === 'Disetujui' || decision === 'Ditolak') && note.length < 5) {
        throw appError_('VALIDATION', 'Catatan peninjau wajib diisi untuk keputusan ' + decision + '.');
      }
      rec.status = decision;
      rec.peninjau_email = user.email;
      rec.tanggal_tinjau = today_();
      if (note) rec.catatan_peninjau = note;
      if (decision === 'Diterapkan') rec.tanggal_diterapkan = today_();
    }
    rec.diubah_oleh = user.email;
    rec.diubah_pada = nowStr_();
    updateObj_(masterSs_(), mod.tab, old._row, rec);
    audit_(user, mod.tab, id, rec[mod.branchField], 'APPROVAL: ' + decision + (note ? ' – ' + note.slice(0, 200) : ''), old, rec);
    return stripInternal_(rec);
  });
}

/* ---------- Aturan bisnis per modul ---------- */

function addDays_(dateStr, n) {
  var p = dateStr.split('-').map(Number);
  var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + n));
  return d.toISOString().slice(0, 10);
}

function applyRules_(user, modName, rec, old, ctx, errors) {
  var today = today_();
  var isNew = !old;
  if (modName === 'KOMPLAIN') {
    if (rec.tanggal_lapor && rec.tanggal_lapor > today) errors.tanggal_lapor = 'tidak boleh di masa depan';
    if (isNew) {
      if (!rec.status) rec.status = 'Open';
      rec.approval_status = 'Menunggu';
      rec.disetujui_oleh = ''; rec.disetujui_pada = '';
      if (!rec.target_selesai && rec.tanggal_lapor && !errors.tanggal_lapor) {
        rec.target_selesai = addDays_(rec.tanggal_lapor, Number(getSettings_().target_default_komplain_hari) || 7);
      }
    }
    if (!rec.status) errors.status = 'wajib diisi';
    if (!rec.target_selesai) errors.target_selesai = 'wajib diisi';
    else if (rec.tanggal_lapor && rec.target_selesai < rec.tanggal_lapor) errors.target_selesai = 'tidak boleh sebelum tanggal lapor';
    if (rec.kategori === 'Klaim' && !(Number(rec.nilai_klaim) > 0)) errors.nilai_klaim = 'wajib > 0 untuk kategori Klaim';
    if (rec.kategori === 'Komplain' && Number(rec.nilai_klaim) > 0) errors.nilai_klaim = 'harus kosong untuk kategori Komplain';
    if (rec.kategori === 'Komplain') rec.nilai_klaim = '';
    var final = rec.status === 'Selesai' || rec.status === 'Ditolak';
    if (final && !rec.tindak_lanjut) errors.tindak_lanjut = 'wajib diisi saat status ' + rec.status;
    if (final && (!old || old.status !== rec.status)) rec.tanggal_selesai = today;
    if (!final) rec.tanggal_selesai = '';
  } else if (modName === 'BAK') {
    if (rec.tanggal_kejadian && rec.tanggal_kejadian > today) errors.tanggal_kejadian = 'tidak boleh di masa depan';
    if (isNew) {
      rec.pelapor_email = user.email;
      if (!rec.status) rec.status = 'Baru';
    }
    if (rec.estimasi_kerugian === '') rec.estimasi_kerugian = 0;
    if (!rec.status) errors.status = 'wajib diisi';
    if (rec.status === 'Selesai') {
      if (!rec.hasil_investigasi) errors.hasil_investigasi = 'wajib diisi saat status Selesai';
      if (!old || old.status !== 'Selesai') rec.tanggal_selesai = today;
    } else rec.tanggal_selesai = '';
  } else if (modName === 'IMPROVEMENT') {
    if (isNew) {
      rec.pengusul_email = user.email;
      rec.status = 'Diajukan';
      rec.peninjau_email = ''; rec.catatan_peninjau = ''; rec.tanggal_tinjau = ''; rec.tanggal_diterapkan = '';
    } else if (old.status !== 'Diajukan' && !can_(user, 'IMPROVEMENT', 'approve')) {
      errors.status = 'usulan yang sudah ditinjau tidak bisa diubah pengusul';
    }
    if (rec.area === 'Cabang' && !rec.kode_cabang) errors.kode_cabang = 'wajib diisi untuk area Cabang';
    if (rec.tanggal_pengajuan && rec.tanggal_pengajuan > today) errors.tanggal_pengajuan = 'tidak boleh di masa depan';
    if (!rec.kode_cabang && (user.role === 'BM' || user.role === 'ROO')) {
      errors.kode_cabang = 'wajib diisi (role ' + user.role + ' hanya bisa input untuk cabangnya)';
    }
  } else if (modName === 'DOK_LEGAL') {
    if (!rec.versi) rec.versi = 1;
    if (!rec.status) rec.status = 'Draft';
    if (rec.tanggal_berlaku && rec.tanggal_terbit && rec.tanggal_berlaku < rec.tanggal_terbit) {
      errors.tanggal_berlaku = 'tidak boleh sebelum tanggal terbit';
    }
    if (rec.revisi_dari_doc_id && old && rec.revisi_dari_doc_id === old.doc_id) errors.revisi_dari_doc_id = 'tidak boleh merujuk dirinya sendiri';
  } else if (modName === 'BULETIN') {
    if (!rec.target_cabang) rec.target_cabang = 'SEMUA';
    if (rec.status === 'Terbit' && !rec.tanggal_terbit) rec.tanggal_terbit = today;
    if (rec.berlaku_sampai && rec.tanggal_terbit && rec.berlaku_sampai < rec.tanggal_terbit) {
      errors.berlaku_sampai = 'tidak boleh sebelum tanggal terbit';
    }
  }
}

function checkDocUnique_(rows, rec, old) {
  var errs = {};
  rows.forEach(function (r) {
    if (isDeleted_(r) || (old && r._row === old._row)) return;
    if (String(r.nomor_dokumen).trim().toLowerCase() === String(rec.nomor_dokumen).trim().toLowerCase() &&
      Number(r.versi) === Number(rec.versi)) errs.nomor_dokumen = 'nomor ' + rec.nomor_dokumen + ' versi ' + rec.versi + ' sudah ada (' + r.doc_id + ')';
  });
  if (rec.revisi_dari_doc_id) {
    var ref = rows.filter(function (r) { return r.doc_id === rec.revisi_dari_doc_id && !isDeleted_(r); })[0];
    if (!ref) errs.revisi_dari_doc_id = 'dokumen ' + rec.revisi_dari_doc_id + ' tidak ditemukan';
  }
  if (Object.keys(errs).length) failFields_(errs);
}

/** Jika versi baru berstatus Berlaku, versi lama yang Berlaku otomatis menjadi Revisi (tercatat di audit). */
function supersedeOldDoc_(user, rows, rec) {
  if (rec.status !== 'Berlaku' || !rec.revisi_dari_doc_id) return;
  var oldDoc = rows.filter(function (r) { return r.doc_id === rec.revisi_dari_doc_id; })[0];
  if (!oldDoc || oldDoc.status !== 'Berlaku') return;
  var upd = JSON.parse(JSON.stringify(oldDoc));
  upd.status = 'Revisi';
  upd.diubah_oleh = user.email;
  upd.diubah_pada = nowStr_();
  updateObj_(masterSs_(), 'DOK_LEGAL', oldDoc._row, upd);
  audit_(user, 'DOK_LEGAL', oldDoc.doc_id, '', 'UPDATE (otomatis: digantikan ' + rec.doc_id + ')', oldDoc, upd);
}

/** Riwayat revisi dokumen: rantai revisi_dari_doc_id ke atas & ke bawah. */
function docHistory_(user, docId) {
  requirePerm_(user, 'DOK_LEGAL', 'view');
  var rows = visibleRows_(user, 'DOK_LEGAL', readTable_(masterSs_(), 'DOK_LEGAL').rows.filter(function (r) { return !isDeleted_(r); }));
  var byId = {};
  rows.forEach(function (r) { byId[r.doc_id] = r; });
  if (!byId[docId]) throw appError_('NOT_FOUND', 'Dokumen tidak ditemukan.');
  var root = byId[docId], guard = 0;
  while (root.revisi_dari_doc_id && byId[root.revisi_dari_doc_id] && guard++ < 50) root = byId[root.revisi_dari_doc_id];
  var chain = [root];
  guard = 0;
  var cur = root;
  while (guard++ < 50) {
    var next = rows.filter(function (r) { return r.revisi_dari_doc_id === cur.doc_id; })[0];
    if (!next) break;
    chain.push(next);
    cur = next;
  }
  return chain.map(stripInternal_);
}
