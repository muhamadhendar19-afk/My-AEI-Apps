/**
 * Sinkronisasi & monitoring sumber data.
 * Sumber = 10 tab master (strukturnya dibandingkan dengan data mapping) + setiap baris aktif di REGISTRY_SHEETS
 * (strukturnya dibandingkan dengan header saat sync pertama berhasil / saat Admin menerima struktur baru).
 * Status: Terhubung / Gagal / Akses ditolak / Struktur berubah / Belum pernah sync.
 */
var SYNC_STATUS_ = {
  OK: 'Terhubung', FAIL: 'Gagal', DENIED: 'Akses ditolak', STRUCT: 'Struktur berubah', NEVER: 'Belum pernah sync'
};

function sha256Hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}

function spreadsheetIdFromUrl_(url) {
  var m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(String(url || ''));
  return m ? m[1] : null;
}

function listSources_() {
  var master = masterSs_();
  var out = Object.keys(MASTER_SCHEMA).map(function (tab) {
    return {
      source_id: 'MASTER:' + tab, nama_sumber: 'Master – ' + tab, jenis_sumber: 'Master', modul: tab, kode_cabang: '',
      spreadsheet_url: master.getUrl(), spreadsheet_id: master.getId(), nama_tab: tab, baris_header: 1, expected: MASTER_SCHEMA[tab]
    };
  });
  var reg;
  try {
    reg = readTable_(master, 'REGISTRY_SHEETS').rows;
  } catch (e) {
    return out; // struktur REGISTRY_SHEETS rusak → tercatat lewat sumber MASTER:REGISTRY_SHEETS
  }
  reg.forEach(function (r) {
    if (!(r.aktif === true || String(r.aktif).toUpperCase() === 'TRUE')) return;
    out.push({
      source_id: String(r.source_id), nama_sumber: r.nama_sumber, jenis_sumber: r.jenis_sumber, modul: r.modul,
      kode_cabang: String(r.kode_cabang || '').toUpperCase(), spreadsheet_url: r.spreadsheet_url,
      spreadsheet_id: spreadsheetIdFromUrl_(r.spreadsheet_url), nama_tab: r.nama_tab,
      baris_header: Number(r.baris_header) || 1, expected: null
    });
  });
  return out;
}

function syncStatusMap_() {
  var map = {};
  readTable_(systemSs_(), 'SYNC_STATUS').rows.forEach(function (r) { map[r.source_id] = r; });
  return map;
}

function classifyError_(e) {
  var m = String(e && e.message || e);
  if (/permission|access denied|tidak memiliki izin|izin akses|not have access|forbidden/i.test(m)) return SYNC_STATUS_.DENIED;
  return SYNC_STATUS_.FAIL;
}

/**
 * Periksa satu sumber. mode: 'sync' (penuh) | 'connection' (uji akses saja) | 'accept' (terima struktur baru).
 */
function checkSource_(src, prev, mode) {
  var res = {
    source_id: src.source_id, nama_sumber: src.nama_sumber, status: SYNC_STATUS_.FAIL,
    waktu_sync_terakhir: nowStr_(), jumlah_baris: prev ? prev.jumlah_baris : '',
    hash_header: prev ? prev.hash_header : '', pesan_terakhir: ''
  };
  try {
    if (!src.spreadsheet_id) throw new Error('Link spreadsheet tidak valid: ' + src.spreadsheet_url);
    var ss = SpreadsheetApp.openById(src.spreadsheet_id);
    var sh = ss.getSheetByName(src.nama_tab);
    if (!sh) {
      res.status = SYNC_STATUS_.STRUCT;
      res.pesan_terakhir = 'Tab "' + src.nama_tab + '" tidak ditemukan (mungkin diganti nama/dihapus).';
      return res;
    }
    if (mode === 'connection') {
      res.status = prev && prev.status === SYNC_STATUS_.STRUCT ? SYNC_STATUS_.STRUCT : SYNC_STATUS_.OK;
      res.waktu_sync_terakhir = prev ? prev.waktu_sync_terakhir : '';
      res.pesan_terakhir = 'Koneksi OK – spreadsheet & tab dapat diakses (' + nowStr_() + ').';
      if (!prev || !prev.waktu_sync_terakhir) res.status = SYNC_STATUS_.NEVER;
      return res;
    }
    var headers = readHeaders_(sh, src.baris_header);
    if (!headers.length) {
      res.status = SYNC_STATUS_.STRUCT;
      res.pesan_terakhir = 'Baris header (baris ' + src.baris_header + ') kosong.';
      return res;
    }
    var hash = sha256Hex_(headers.join('|'));
    if (src.expected && !headersEqual_(headers, src.expected)) {
      res.status = SYNC_STATUS_.STRUCT;
      res.pesan_terakhir = 'Header berbeda dari data mapping. Diharapkan: ' + src.expected.join(', ') +
        ' | Ditemukan: ' + headers.join(', ');
      return res;
    }
    if (!src.expected && res.hash_header && res.hash_header !== hash && mode !== 'accept') {
      res.status = SYNC_STATUS_.STRUCT;
      res.pesan_terakhir = 'Header berubah sejak sync terakhir. Header sekarang: ' + headers.join(', ') +
        '. Periksa sumber, lalu Admin dapat menekan "Terima Struktur Baru".';
      return res;
    }
    res.hash_header = hash;
    var dataRows = 0;
    var last = sh.getLastRow();
    if (last > src.baris_header) {
      var vals = sh.getRange(src.baris_header + 1, 1, last - src.baris_header, headers.length).getValues();
      vals.forEach(function (r) { if (r.some(function (c) { return c !== '' && c !== null; })) dataRows++; });
    }
    res.jumlah_baris = dataRows;
    res.status = SYNC_STATUS_.OK;
    res.pesan_terakhir = 'OK – ' + dataRows + ' baris data, ' + headers.length + ' kolom.';
  } catch (e) {
    res.status = classifyError_(e);
    res.pesan_terakhir = String(e.message || e).slice(0, 500);
  }
  return res;
}

function saveSyncStatus_(res) {
  var ss = systemSs_();
  var t = readTable_(ss, 'SYNC_STATUS');
  var existing = t.rows.filter(function (r) { return r.source_id === res.source_id; })[0];
  if (existing) updateObj_(ss, 'SYNC_STATUS', existing._row, res);
  else appendObj_(ss, 'SYNC_STATUS', res);
  if (res.status !== SYNC_STATUS_.OK && res.status !== SYNC_STATUS_.NEVER) {
    logError_(res.source_id, res.status, res.pesan_terakhir);
  }
}

/** Jalankan sync untuk semua sumber atau satu sumber. Dipanggil trigger terjadwal / tombol manual. */
function runSync_(user, sourceId, mode) {
  mode = mode || 'sync';
  return withLock_(function () {
    var sources = listSources_();
    if (sourceId) {
      sources = sources.filter(function (s) { return s.source_id === sourceId; });
      if (!sources.length) throw appError_('NOT_FOUND', 'Sumber ' + sourceId + ' tidak ditemukan / tidak aktif.');
    }
    var prevMap = syncStatusMap_();
    var results = sources.map(function (src) {
      var res = checkSource_(src, prevMap[src.source_id], mode);
      saveSyncStatus_(res);
      return stripInternal_(res);
    });
    var summary = {};
    results.forEach(function (r) { summary[r.status] = (summary[r.status] || 0) + 1; });
    var label = { sync: sourceId ? 'RETRY_SYNC' : 'SYNC', connection: 'REFRESH_KONEKSI', accept: 'TERIMA_STRUKTUR' }[mode];
    activity_(user ? user.email : 'system (terjadwal)', label, { sumber: sourceId || 'SEMUA', hasil: summary });
    if (user && mode === 'accept') audit_(user, 'SYNC_STATUS', sourceId, '', 'TERIMA_STRUKTUR_BARU', null, results[0]);
    return results;
  });
}

/** Handler trigger waktu (dipasang oleh setup()/installTriggers_). */
function scheduledSync() {
  try {
    runSync_(null, null, 'sync');
  } catch (e) {
    logError_('SYSTEM', 'Sync terjadwal gagal', e.message);
  }
}

function monitoringData_(user) {
  requirePerm_(user, 'MONITORING', 'view');
  var map = syncStatusMap_();
  var sources = listSources_().map(function (s) {
    var st = map[s.source_id];
    return {
      source_id: s.source_id, nama_sumber: s.nama_sumber, jenis_sumber: s.jenis_sumber, nama_tab: s.nama_tab,
      kode_cabang: s.kode_cabang, spreadsheet_url: s.spreadsheet_url,
      status: st ? st.status : SYNC_STATUS_.NEVER, waktu_sync_terakhir: st ? st.waktu_sync_terakhir : '',
      jumlah_baris: st ? st.jumlah_baris : '', pesan_terakhir: st ? st.pesan_terakhir : ''
    };
  });
  return {
    sources: sources,
    errors: listLog_('ERROR_LOG', null, 300),
    activity: listLog_('ACTIVITY_LOG', null, 300),
    settings: getSettings_(),
    canManage: can_(user, 'MONITORING', 'update')
  };
}

/** Pratinjau data sumber terdaftar (mis. laporan harian cabang) – dibaca langsung, sesuai cakupan cabang. */
function previewSource_(user, sourceId, limit) {
  requirePerm_(user, 'LAPORAN', 'view');
  var src = listSources_().filter(function (s) { return s.source_id === sourceId && s.jenis_sumber !== 'Master'; })[0];
  if (!src) throw appError_('NOT_FOUND', 'Sumber tidak ditemukan.');
  var scope = branchScope_(user);
  if (scope !== null && (!src.kode_cabang || scope.indexOf(src.kode_cabang) < 0)) {
    throw appError_('FORBIDDEN', 'Sumber ini di luar cakupan cabang Anda.');
  }
  var ss = SpreadsheetApp.openById(src.spreadsheet_id);
  var sh = ss.getSheetByName(src.nama_tab);
  if (!sh) throw appError_('STRUCTURE', 'Tab sumber tidak ditemukan.');
  var headers = readHeaders_(sh, src.baris_header);
  var last = sh.getLastRow();
  var n = Math.min(Math.max(0, last - src.baris_header), limit || 200);
  var rows = n ? sh.getRange(src.baris_header + 1, 1, n, headers.length).getDisplayValues() : [];
  activity_(user.email, 'LIHAT_SUMBER', sourceId);
  return {
    headers: headers, rows: rows,
    meta: { diambil_pada: nowStr_(), sumber: src.spreadsheet_url, tab: src.nama_tab, ditampilkan: n, total: Math.max(0, last - src.baris_header) }
  };
}
