/**
 * Titik masuk web app & dispatcher API.
 * Browser hanya memanggil api(req) lewat google.script.run. Tidak ada credential/ID yang dikirim ke browser
 * selain token sesi milik user itu sendiri.
 */
function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('My AEI')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function moduleMeta_() {
  var out = {};
  Object.keys(MODULES).forEach(function (k) {
    var m = MODULES[k];
    var fields = {};
    Object.keys(m.fields).forEach(function (f) {
      var s = m.fields[f];
      fields[f] = { label: s.label, type: s.type, list: s.list || null, input: !!s.input, required: !!s.required, max: s.max || null };
    });
    out[k] = { label: m.label, key: m.key, branchField: m.branchField || null, dateField: m.dateField, statusField: m.statusField, approvable: !!m.approvable, fields: fields };
  });
  return out;
}

function bootstrap_(user) {
  var scope = branchScope_(user);
  var cab = cabangRows_().filter(function (c) { return scope === null || scope.indexOf(c.kode_cabang) >= 0; });
  var perms = {};
  Object.keys(MATRIX[user.role]).forEach(function (m) { perms[m] = MATRIX[user.role][m]; });
  return {
    user: publicUser_(user), roleLabel: ROLES[user.role], perms: perms, modules: moduleMeta_(), refs: refLists_(),
    cabang: cab.map(function (c) { return { kode: c.kode_cabang, nama: c.nama_cabang, status: c.status }; }),
    users: activeUsers_().map(function (u) { return { email: u.email, nama: u.nama }; }),
    idleMinutes: idleMinutes_(), mustChangePassword: mustChangePassword_(user.email), app: { name: APP.NAME, version: APP.VERSION },
    warnings: user.role === 'ROM' && !user.wilayah ? ['Akun ROM Anda belum punya wilayah – tidak ada cabang yang bisa ditampilkan. Hubungi Admin.'] :
      (user.role === 'ROM' && scope.length === 0 ? ['Belum ada cabang dengan wilayah "' + user.wilayah + '" di MASTER_CABANG. Hubungi Admin.'] : [])
  };
}

var ALLOWED_WHEN_MUST_CHANGE_ = ['bootstrap', 'changePassword', 'logout'];

var ACTIONS_ = {
  bootstrap: function (u) { return bootstrap_(u); },
  logout: function (u) { logout_(u._token); return true; },
  changePassword: function (u, p) { return changePassword_(u, p.oldPassword, p.newPassword); },
  dashboard: function (u) { return dashboard_(u); },
  list: function (u, p) { return listRecords_(u, p.module, p.filter); },
  create: function (u, p) { return createRecord_(u, p.module, p.data); },
  update: function (u, p) { return updateRecord_(u, p.module, p.id, p.data); },
  remove: function (u, p) { return deleteRecord_(u, p.module, p.id, p.reason); },
  approve: function (u, p) { return approveRecord_(u, p.module, p.id, p.decision, p.note); },
  docHistory: function (u, p) { return docHistory_(u, p.id); },
  report: function (u, p) { return buildReport_(u, p); },
  exportReport: function (u, p) { return exportReport_(u, p.params, p.format); },
  monitoring: function (u) { return monitoringData_(u); },
  syncNow: function (u, p) { requirePerm_(u, 'MONITORING', 'update'); return runSync_(u, p.sourceId || null, 'sync'); },
  refreshConnection: function (u, p) { requirePerm_(u, 'MONITORING', 'update'); return runSync_(u, p.sourceId || null, 'connection'); },
  acceptStructure: function (u, p) {
    requirePerm_(u, 'MONITORING', 'update');
    if (!p.sourceId || /^MASTER:/.test(p.sourceId)) throw appError_('VALIDATION', 'Struktur tab master tidak bisa "diterima" – perbaiki header sesuai data mapping.');
    return runSync_(u, p.sourceId, 'accept');
  },
  resolveError: function (u, p) { requirePerm_(u, 'MONITORING', 'update'); return resolveError_(u, p.errorId, p.note); },
  previewSource: function (u, p) { return previewSource_(u, p.sourceId, 200); },
  audit: function (u, p) { return auditList_(u, p.filter); },
  adminData: function (u) { return adminData_(u); },
  saveUser: function (u, p) { return saveUser_(u, p.data); },
  resetPassword: function (u, p) { return resetUserPassword_(u, p.email); },
  saveCabang: function (u, p) { return saveCabang_(u, p.data); },
  saveRegistry: function (u, p) { return saveRegistry_(u, p.data); },
  saveSettings: function (u, p) { return saveSettings_(u, p.data); },
  backupNow: function (u) { requireAdmin_(u); return runBackup_(u, 'Manual'); },
  restore: function (u, p) { return restoreBackup_(u, p.backupId, p.confirm); }
};

/** Satu-satunya fungsi yang dipanggil browser. */
function api(req) {
  req = req || {};
  try {
    if (req.action === 'login') {
      var p0 = req.payload || {};
      return { ok: true, data: login_(p0.email, p0.password) };
    }
    var fn = ACTIONS_[req.action];
    if (!fn) throw appError_('BAD_REQUEST', 'Aksi tidak dikenal.');
    var user = authenticate_(req.token);
    if (ALLOWED_WHEN_MUST_CHANGE_.indexOf(req.action) < 0 && mustChangePassword_(user.email)) {
      throw appError_('MUST_CHANGE_PASSWORD', 'Anda wajib mengganti password sementara sebelum melanjutkan.');
    }
    return { ok: true, data: fn(user, req.payload || {}) };
  } catch (e) {
    if (!e.appCode) {
      // Error tak terduga: catat lengkap di server, tampilkan pesan umum ke user.
      logError_('APP:' + (req.action || '?'), 'Error aplikasi', (e && e.stack) || String(e));
      return { ok: false, code: 'INTERNAL', error: 'Terjadi kesalahan sistem. Kejadian sudah dicatat; hubungi Admin bila berulang.' };
    }
    if (e.appCode === 'STRUCTURE') logError_('APP:' + (req.action || '?'), 'Struktur berubah', e.message);
    return { ok: false, code: e.appCode, error: e.userMessage, details: e.details || null };
  }
}
