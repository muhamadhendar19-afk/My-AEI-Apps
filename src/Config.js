/**
 * My AEI – konfigurasi global.
 * Nilai rahasia/ID TIDAK ditulis di kode: disimpan di Script Properties
 * (Project Settings > Script properties) dan diisi oleh setup().
 */
var APP = {
  NAME: 'My AEI',
  VERSION: '1.0.0',
  TZ: 'Asia/Jakarta',
  PBKDF2_ITERATIONS: 2000,
  MAX_LOGIN_FAIL: 5,
  LOCK_MINUTES: 15,
  SESSION_MAX_HOURS: 12,
  MIN_PASSWORD_LEN: 10
};

var PROP = {
  MASTER_ID: 'MASTER_SPREADSHEET_ID',
  SYSTEM_ID: 'SYSTEM_SPREADSHEET_ID',
  BACKUP_FOLDER_ID: 'BACKUP_FOLDER_ID',
  PEPPER: 'PASSWORD_PEPPER'
};

function prop_(key) {
  return PropertiesService.getScriptProperties().getProperty(key);
}

function setProp_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, String(value));
}

function requireProp_(key) {
  var v = prop_(key);
  if (!v) throw appError_('CONFIG', 'Konfigurasi "' + key + '" belum diisi. Jalankan setup() terlebih dahulu.');
  return v;
}

/** Waktu sekarang (dipisah agar bisa dikendalikan saat pengujian). */
function now_() {
  return new Date();
}

function fmtDate_(d) {
  return Utilities.formatDate(d, APP.TZ, 'yyyy-MM-dd');
}

function fmtDateTime_(d) {
  return Utilities.formatDate(d, APP.TZ, 'yyyy-MM-dd HH:mm:ss');
}

function today_() {
  return fmtDate_(now_());
}

function nowStr_() {
  return fmtDateTime_(now_());
}

/** Error yang pesannya aman ditampilkan ke pengguna. */
function appError_(code, message, details) {
  var e = new Error(message);
  e.appCode = code;
  e.userMessage = message;
  if (details) e.details = details;
  return e;
}

/** Nilai SETTINGS dari master, dengan default bila kosong/tidak valid. */
var SETTING_DEFAULTS = {
  sync_interval_menit: 30,
  backup_jam: '01:00',
  backup_retensi_hari: 30,
  sesi_idle_menit: 30,
  target_default_komplain_hari: 7
};

function getSettings_() {
  var cache = getSettings_._cache;
  if (cache) return cache;
  var out = {};
  Object.keys(SETTING_DEFAULTS).forEach(function (k) { out[k] = SETTING_DEFAULTS[k]; });
  var t = readTable_(masterSs_(), 'SETTINGS');
  t.rows.forEach(function (r) {
    var k = String(r.key || '').trim();
    if (!k) return;
    var v = r.value;
    if (typeof SETTING_DEFAULTS[k] === 'number') {
      var n = Number(v);
      if (!isNaN(n) && n > 0) out[k] = n;
    } else if (v !== '' && v !== null && v !== undefined) {
      out[k] = isDate_(v) ? Utilities.formatDate(v, APP.TZ, 'HH:mm') : String(v);
    }
  });
  getSettings_._cache = out;
  return out;
}

function isDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}
