/**
 * Dashboard, laporan operasional, laporan eksekutif (COO/ROM), dan export CSV / XLSX / PDF.
 * Setiap laporan mencantumkan waktu pengambilan data & sumbernya.
 */
var FINAL_KOMPLAIN_ = ['Selesai', 'Ditolak'];

function scopedRows_(user, modName) {
  if (!can_(user, modName, 'view')) return [];
  var mod = moduleDef_(modName);
  var rows = readTable_(masterSs_(), mod.tab).rows.filter(function (r) { return !isDeleted_(r); });
  return visibleRows_(user, modName, rows);
}

function countBy_(rows, field) {
  var o = {};
  rows.forEach(function (r) { var k = r[field] || '(kosong)'; o[k] = (o[k] || 0) + 1; });
  return o;
}

function lastMonths_(n) {
  var d = now_();
  var y = Number(Utilities.formatDate(d, APP.TZ, 'yyyy')), m = Number(Utilities.formatDate(d, APP.TZ, 'MM'));
  var out = [];
  for (var i = n - 1; i >= 0; i--) {
    var mm = m - i, yy = y;
    while (mm <= 0) { mm += 12; yy--; }
    out.push(yy + '-' + ('0' + mm).slice(-2));
  }
  return out;
}

function isOverdue_(r, today) {
  return r.target_selesai && r.target_selesai < today && FINAL_KOMPLAIN_.indexOf(r.status) < 0;
}

function dashboard_(user) {
  requirePerm_(user, 'DASHBOARD', 'view');
  var today = today_();
  var k = scopedRows_(user, 'KOMPLAIN');
  var b = scopedRows_(user, 'BAK');
  var im = scopedRows_(user, 'IMPROVEMENT');
  var d = scopedRows_(user, 'DOK_LEGAL');
  var bl = scopedRows_(user, 'BULETIN').filter(function (x) { return x.status === 'Terbit'; });
  var months = lastMonths_(6);
  var trend = months.map(function (ym) {
    return {
      bulan: ym,
      komplain: k.filter(function (r) { return String(r.tanggal_lapor).slice(0, 7) === ym && r.kategori === 'Komplain'; }).length,
      klaim: k.filter(function (r) { return String(r.tanggal_lapor).slice(0, 7) === ym && r.kategori === 'Klaim'; }).length,
      bak: b.filter(function (r) { return String(r.tanggal_kejadian).slice(0, 7) === ym; }).length
    };
  });
  bl.sort(function (a, c) {
    if (a.disematkan !== c.disematkan) return a.disematkan === true ? -1 : 1;
    return String(c.tanggal_terbit).localeCompare(String(a.tanggal_terbit));
  });
  var scope = branchScope_(user);
  var recent = [];
  try {
    recent = listLog_('AUDIT_LOG', function (a) {
      if (['KOMPLAIN', 'BAK', 'IMPROVEMENT', 'DOK_LEGAL', 'BULETIN'].indexOf(a.tab) < 0) return false;
      if (scope === null) return true;
      if (a.tab === 'DOK_LEGAL' || a.tab === 'BULETIN') return false;
      return a.kode_cabang ? scope.indexOf(a.kode_cabang) >= 0 : a.user === user.email;
    }, 10).map(function (a) { return { waktu: a.waktu, user: a.user, tab: a.tab, id: a.id_baris, aksi: a.aksi }; });
  } catch (e) { recent = []; }
  return {
    cards: {
      komplain: { total: k.length, status: countBy_(k, 'status'), lewat_target: k.filter(function (r) { return isOverdue_(r, today); }).length,
        menunggu_approval: k.filter(function (r) { return r.approval_status === 'Menunggu'; }).length,
        nilai_klaim: k.reduce(function (s, r) { return s + (Number(r.nilai_klaim) || 0); }, 0) },
      bak: { total: b.length, status: countBy_(b, 'status'),
        kerugian: b.reduce(function (s, r) { return s + (Number(r.estimasi_kerugian) || 0); }, 0) },
      improvement: { total: im.length, status: countBy_(im, 'status') },
      dok_legal: { total: d.length, status: countBy_(d, 'status') }
    },
    trend: trend,
    buletin: bl.slice(0, 5).map(stripInternal_),
    recent: recent,
    meta: { diambil_pada: nowStr_(), sumber: masterSs_().getUrl(), cakupan: scope === null ? 'Semua cabang' : scope.join(', ') || '(tidak ada cabang)' }
  };
}

/* ---------- Periode ---------- */

function periodRange_(p) {
  p = p || {};
  var today = today_();
  if (p.period === 'harian') return { from: p.from || today, to: p.from || today };
  if (p.period === 'mingguan') {
    var end = p.to || today;
    return { from: addDays_(end, -6), to: end };
  }
  if (p.period === 'bulanan') {
    var ym = p.month || today.slice(0, 7);
    var parts = ym.split('-').map(Number);
    var last = new Date(Date.UTC(parts[0], parts[1], 0)).getUTCDate();
    return { from: ym + '-01', to: ym + '-' + ('0' + last).slice(-2) };
  }
  if (p.from && !isValidDate_(p.from)) throw appError_('VALIDATION', 'Tanggal awal tidak valid.');
  if (p.to && !isValidDate_(p.to)) throw appError_('VALIDATION', 'Tanggal akhir tidak valid.');
  return { from: p.from || '', to: p.to || '' };
}

/* ---------- Laporan ---------- */

var REPORT_TYPES_ = ['KOMPLAIN', 'BAK', 'IMPROVEMENT', 'DOK_LEGAL', 'EKSEKUTIF'];

function buildReport_(user, p) {
  requirePerm_(user, 'LAPORAN', 'view');
  p = p || {};
  if (REPORT_TYPES_.indexOf(p.type) < 0) throw appError_('VALIDATION', 'Jenis laporan tidak dikenal.');
  if (p.cabang && !inScope_(user, p.cabang)) {
    throw appError_('FORBIDDEN', 'Anda tidak berhak melihat laporan cabang ' + String(p.cabang).toUpperCase() + '.');
  }
  var range = periodRange_(p);
  if (p.type === 'EKSEKUTIF') return executiveReport_(user, range, p);
  var mod = moduleDef_(p.type);
  var res = listRecords_(user, p.type, { cabang: p.cabang, status: p.status, jenis: p.jenis, from: range.from, to: range.to });
  var cols = Object.keys(mod.fields);
  return {
    title: 'Laporan ' + mod.label,
    columns: cols.map(function (c) { return { key: c, label: mod.fields[c].label }; }),
    rows: res.rows.map(function (r) { return cols.map(function (c) { return r[c]; }); }),
    meta: {
      jenis: p.type, cabang: p.cabang || 'Semua (sesuai hak akses)', periode: (range.from || '…') + ' s/d ' + (range.to || '…'),
      jumlah: res.rows.length, diambil_pada: res.meta.diambil_pada, sumber: res.meta.sumber + ' (tab ' + mod.tab + ')',
      dibuat_oleh: user.email
    }
  };
}

function inRange_(v, range) {
  v = String(v || '');
  if (range.from && v < range.from) return false;
  if (range.to && (!v || v > range.to)) return false;
  return true;
}

function executiveReport_(user, range, p) {
  requirePerm_(user, 'LAPORAN', 'executive');
  var today = today_();
  var scope = branchScope_(user);
  var cabang = cabangRows_().filter(function (c) { return scope === null || scope.indexOf(c.kode_cabang) >= 0; });
  if (p.cabang) cabang = cabang.filter(function (c) { return c.kode_cabang === String(p.cabang).toUpperCase(); });
  var k = scopedRows_(user, 'KOMPLAIN').filter(function (r) { return inRange_(r.tanggal_lapor, range); });
  var b = scopedRows_(user, 'BAK').filter(function (r) { return inRange_(r.tanggal_kejadian, range); });
  var im = scopedRows_(user, 'IMPROVEMENT').filter(function (r) { return inRange_(r.tanggal_pengajuan, range); });

  function completeness(rows, modName) {
    if (!rows.length) return '';
    var req = Object.keys(MODULES[modName].fields).filter(function (f) { return MODULES[modName].fields[f].required; });
    var full = rows.filter(function (r) { return req.every(function (f) { return r[f] !== '' && r[f] !== null && r[f] !== undefined; }); }).length;
    return Math.round(full / rows.length * 100);
  }

  var cols = ['Kode', 'Cabang', 'Komplain', 'Klaim', 'Nilai Klaim (Rp)', 'Open/Proses', 'Lewat Target', 'BAK', 'Kerugian BAK (Rp)',
    'Improvement Diajukan/Ditinjau', 'Improvement Disetujui/Diterapkan', 'Kelengkapan Data (%)', 'Data Cabang Lengkap'];
  var rows = cabang.map(function (c) {
    var kc = k.filter(function (r) { return r.kode_cabang === c.kode_cabang; });
    var bc = b.filter(function (r) { return r.kode_cabang === c.kode_cabang; });
    var ic = im.filter(function (r) { return r.kode_cabang === c.kode_cabang; });
    var all = [completeness(kc, 'KOMPLAIN'), completeness(bc, 'BAK'), completeness(ic, 'IMPROVEMENT')].filter(function (x) { return x !== ''; });
    var masterOk = ['nama_cabang', 'wilayah', 'alamat', 'kota', 'status'].every(function (f) { return c[f]; });
    return [
      c.kode_cabang, c.nama_cabang,
      kc.filter(function (r) { return r.kategori === 'Komplain'; }).length,
      kc.filter(function (r) { return r.kategori === 'Klaim'; }).length,
      kc.reduce(function (s, r) { return s + (Number(r.nilai_klaim) || 0); }, 0),
      kc.filter(function (r) { return r.status === 'Open' || r.status === 'Proses'; }).length,
      kc.filter(function (r) { return isOverdue_(r, today); }).length,
      bc.length,
      bc.reduce(function (s, r) { return s + (Number(r.estimasi_kerugian) || 0); }, 0),
      ic.filter(function (r) { return r.status === 'Diajukan' || r.status === 'Ditinjau'; }).length,
      ic.filter(function (r) { return r.status === 'Disetujui' || r.status === 'Diterapkan'; }).length,
      all.length ? Math.round(all.reduce(function (s, x) { return s + x; }, 0) / all.length) : 'Tidak ada data',
      masterOk ? 'Ya' : 'Belum'
    ];
  });
  var nonBranchImp = im.filter(function (r) { return !r.kode_cabang; });
  var overdueList = k.filter(function (r) { return isOverdue_(r, today); }).map(function (r) {
    return [r.no_registrasi, r.kode_cabang, r.kategori, r.target_selesai, r.status, r.pic_email];
  });
  return {
    title: 'Laporan Eksekutif My AEI',
    columns: cols.map(function (c) { return { key: c, label: c }; }),
    rows: rows,
    extra: {
      lewat_target: { columns: ['No. Registrasi', 'Cabang', 'Kategori', 'Target', 'Status', 'PIC'], rows: overdueList },
      improvement_non_cabang: countBy_(nonBranchImp, 'status'),
      tren: lastMonths_(6).map(function (ym) {
        return [ym, k.filter(function (r) { return String(r.tanggal_lapor).slice(0, 7) === ym; }).length,
          b.filter(function (r) { return String(r.tanggal_kejadian).slice(0, 7) === ym; }).length];
      })
    },
    meta: {
      jenis: 'EKSEKUTIF', cabang: p.cabang || (scope === null ? 'Semua cabang' : scope.join(', ')),
      periode: (range.from || '…') + ' s/d ' + (range.to || '…'), jumlah: rows.length, diambil_pada: nowStr_(),
      sumber: masterSs_().getUrl() + ' (tab KOMPLAIN, BAK, IMPROVEMENT, MASTER_CABANG)', dibuat_oleh: user.email
    }
  };
}

/* ---------- Export ---------- */

function csvEscape_(v) {
  var s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // cegah formula injection saat dibuka di Excel
  return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function reportMatrix_(rep) {
  var m = rep.meta;
  var out = [
    [rep.title],
    ['Periode', m.periode], ['Cabang', m.cabang], ['Jumlah baris', m.jumlah],
    ['Diambil pada', m.diambil_pada + ' WIB'], ['Sumber', m.sumber], ['Dibuat oleh', m.dibuat_oleh],
    [],
    rep.columns.map(function (c) { return c.label; })
  ];
  rep.rows.forEach(function (r) { out.push(r); });
  if (rep.extra && rep.extra.lewat_target) {
    out.push([]); out.push(['Item lewat target']);
    out.push(rep.extra.lewat_target.columns);
    rep.extra.lewat_target.rows.forEach(function (r) { out.push(r); });
  }
  return out;
}

function exportReport_(user, p, format) {
  requirePerm_(user, 'LAPORAN', 'export');
  if (p && p.type === 'EKSEKUTIF') requirePerm_(user, 'LAPORAN', 'executive');
  if (['csv', 'xlsx', 'pdf'].indexOf(format) < 0) throw appError_('VALIDATION', 'Format export harus csv, xlsx, atau pdf.');
  if (user.role === 'ROO' && format === 'pdf') throw appError_('FORBIDDEN', 'Export ROO terbatas pada CSV dan Excel.');
  var rep = buildReport_(user, p);
  var mat = reportMatrix_(rep);
  var base = 'MyAEI_' + rep.meta.jenis + '_' + Utilities.formatDate(now_(), APP.TZ, 'yyyyMMdd_HHmm');
  var result;
  if (format === 'csv') {
    var csv = '﻿' + mat.map(function (r) { return r.map(csvEscape_).join(','); }).join('\r\n');
    result = { filename: base + '.csv', mime: 'text/csv', base64: Utilities.base64Encode(csv, Utilities.Charset.UTF_8) };
  } else {
    result = exportViaSheet_(mat, base, format);
  }
  activity_(user.email, 'EXPORT', { jenis: rep.meta.jenis, format: format, baris: rep.meta.jumlah });
  audit_(user, 'LAPORAN', rep.meta.jenis, '', 'EXPORT ' + format.toUpperCase(), null, rep.meta);
  return result;
}

/** XLSX/PDF: tulis ke spreadsheet sementara milik akun skrip, export lewat Google, lalu hapus file sementara. */
function exportViaSheet_(mat, base, format) {
  var width = mat.reduce(function (w, r) { return Math.max(w, r.length); }, 1);
  var data = mat.map(function (r) { var c = r.slice(); while (c.length < width) c.push(''); return c.map(safeCell_); });
  var tmp = SpreadsheetApp.create('TMP_EXPORT_' + base);
  try {
    var sh = tmp.getSheets()[0];
    sh.setName('Laporan');
    sh.getRange(1, 1, data.length, width).setValues(data);
    sh.getRange(1, 1).setFontWeight('bold').setFontSize(14);
    SpreadsheetApp.flush();
    var url = 'https://docs.google.com/spreadsheets/d/' + tmp.getId() + '/export?format=' + format +
      (format === 'pdf' ? '&portrait=false&size=A4&fitw=true&gridlines=true&printtitle=false&sheetnames=false' : '');
    var resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) throw appError_('EXPORT', 'Export ' + format.toUpperCase() + ' gagal (HTTP ' + resp.getResponseCode() + ').');
    return {
      filename: base + '.' + format,
      mime: format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      base64: Utilities.base64Encode(resp.getBlob().getBytes())
    };
  } finally {
    DriveApp.getFileById(tmp.getId()).setTrashed(true);
  }
}
