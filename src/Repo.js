/**
 * Akses tabel spreadsheet berbasis header.
 * - Header diverifikasi terhadap skema sebelum membaca/menulis.
 * - Teks yang bisa dianggap rumus/angka diberi prefix ' (cegah formula injection & hilangnya angka 0 di depan).
 */
function masterSs_() {
  if (!masterSs_._ss) masterSs_._ss = SpreadsheetApp.openById(requireProp_(PROP.MASTER_ID));
  return masterSs_._ss;
}

function systemSs_() {
  if (!systemSs_._ss) systemSs_._ss = SpreadsheetApp.openById(requireProp_(PROP.SYSTEM_ID));
  return systemSs_._ss;
}

function schemaFor_(ss, tab) {
  var isSystem = prop_(PROP.SYSTEM_ID) && ss.getId() === prop_(PROP.SYSTEM_ID);
  return (isSystem ? SYSTEM_SCHEMA : MASTER_SCHEMA)[tab];
}

function getSheet_(ss, tab) {
  var sh = ss.getSheetByName(tab);
  if (!sh) throw appError_('STRUCTURE', 'Tab "' + tab + '" tidak ditemukan di spreadsheet. Struktur berubah – hubungi Admin.');
  return sh;
}

function headersEqual_(a, b) {
  if (a.length !== b.length) return false;
  for (var i = 0; i < a.length; i++) if (String(a[i]).trim() !== b[i]) return false;
  return true;
}

/** Baca header aktual (sel kosong di kanan diabaikan). */
function readHeaders_(sh, headerRow) {
  var lastCol = sh.getLastColumn();
  if (lastCol < 1) return [];
  var h = sh.getRange(headerRow || 1, 1, 1, lastCol).getValues()[0].map(function (x) { return String(x).trim(); });
  while (h.length && h[h.length - 1] === '') h.pop();
  return h;
}

function assertStructure_(ss, tab) {
  var sh = getSheet_(ss, tab);
  var expected = schemaFor_(ss, tab);
  var actual = readHeaders_(sh, 1);
  if (expected && !headersEqual_(actual, expected)) {
    throw appError_('STRUCTURE', 'Struktur tab "' + tab + '" berubah (header tidak sesuai data mapping). ' +
      'Data tidak dibaca agar tidak salah tampil. Hubungi Admin.', { expected: expected, actual: actual });
  }
  return { sheet: sh, headers: actual };
}

function normalizeCell_(header, v) {
  if (isDate_(v)) {
    // Nilai jam saja (mis. "08:30") disimpan Sheets sebagai tanggal 1899-12-30.
    if (header === 'jam_kejadian' || Utilities.formatDate(v, APP.TZ, 'yyyy') === '1899') return Utilities.formatDate(v, APP.TZ, 'HH:mm');
    if (/_pada$|^waktu|^terkunci_sampai$/.test(header)) return fmtDateTime_(v);
    return fmtDate_(v);
  }
  return v;
}

/** Membaca seluruh tabel: { headers, rows: [{_row: nomorBarisSheet, kolom: nilai}] } */
function readTable_(ss, tab) {
  var st = assertStructure_(ss, tab);
  var sh = st.sheet, headers = st.headers;
  var last = sh.getLastRow();
  var rows = [];
  if (last >= 2) {
    var values = sh.getRange(2, 1, last - 1, headers.length).getValues();
    for (var i = 0; i < values.length; i++) {
      var row = values[i];
      var empty = true;
      for (var j = 0; j < row.length; j++) if (row[j] !== '' && row[j] !== null) { empty = false; break; }
      if (empty) continue;
      var o = { _row: i + 2 };
      headers.forEach(function (h, j) { o[h] = normalizeCell_(h, row[j]); });
      rows.push(o);
    }
  }
  return { sheet: sh, headers: headers, rows: rows };
}

function safeCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean' || typeof v === 'number') return v;
  var s = String(v);
  if (/^[=+\-@]/.test(s) || /^0\d+$/.test(s) || /^\+?\d{8,}$/.test(s)) return "'" + s;
  return s;
}

function toRowArray_(headers, obj) {
  return headers.map(function (h) { return safeCell_(obj[h]); });
}

function appendObj_(ss, tab, obj) {
  var st = assertStructure_(ss, tab);
  st.sheet.appendRow(toRowArray_(st.headers, obj));
  return st.sheet.getLastRow();
}

function updateObj_(ss, tab, rowNum, obj) {
  var st = assertStructure_(ss, tab);
  st.sheet.getRange(rowNum, 1, 1, st.headers.length).setValues([toRowArray_(st.headers, obj)]);
}

/** Bersihkan objek internal sebelum dikirim ke browser. */
function stripInternal_(o) {
  var c = {};
  Object.keys(o).forEach(function (k) { if (k.charAt(0) !== '_') c[k] = o[k]; });
  return c;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw appError_('BUSY', 'Sistem sedang sibuk memproses data lain. Coba lagi beberapa detik lagi.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
