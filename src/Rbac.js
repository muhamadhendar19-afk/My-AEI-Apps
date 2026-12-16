/**
 * Matriks hak akses: role × modul × aksi. Diterapkan di SERVER pada setiap panggilan API.
 * Aksi: view, create, update, delete (soft delete), approve, export.
 * "export: 'limited'" = hanya laporan operasional & hanya cabang dalam cakupan (bukan laporan eksekutif).
 */
var ROLES = { ADMIN: 'Admin Sistem', COO: 'COO', ROM: 'ROM', ROO: 'ROO', BM: 'Branch Manager' };

var MATRIX = {
  ADMIN: {
    DASHBOARD: ['view'], KOMPLAIN: ['view', 'create', 'update', 'delete', 'export'],
    BAK: ['view', 'create', 'update', 'delete', 'export'], IMPROVEMENT: ['view', 'create', 'update', 'delete', 'export'],
    DOK_LEGAL: ['view', 'create', 'update', 'delete', 'export'], BULETIN: ['view', 'create', 'update', 'delete'],
    MONITORING: ['view', 'update'], LAPORAN: ['view', 'export', 'executive'], AUDIT: ['view'], ADMIN: ['view', 'update']
  },
  COO: {
    DASHBOARD: ['view'], KOMPLAIN: ['view', 'create', 'update', 'delete', 'approve', 'export'],
    BAK: ['view', 'create', 'update', 'delete', 'export'],
    IMPROVEMENT: ['view', 'create', 'update', 'delete', 'approve', 'export'],
    DOK_LEGAL: ['view', 'create', 'update', 'delete', 'export'], BULETIN: ['view', 'create', 'update', 'delete'],
    MONITORING: ['view'], LAPORAN: ['view', 'export', 'executive'], AUDIT: ['view']
  },
  ROM: {
    DASHBOARD: ['view'], KOMPLAIN: ['view', 'create', 'update', 'delete', 'approve', 'export'],
    BAK: ['view', 'create', 'update', 'delete', 'export'],
    IMPROVEMENT: ['view', 'create', 'update', 'delete', 'approve', 'export'],
    DOK_LEGAL: ['view', 'export'], BULETIN: ['view'], MONITORING: ['view'], LAPORAN: ['view', 'export', 'executive']
  },
  ROO: {
    DASHBOARD: ['view'], KOMPLAIN: ['view', 'create', 'update', 'export'], BAK: ['view', 'create', 'update', 'export'],
    IMPROVEMENT: ['view', 'create', 'update', 'export'], DOK_LEGAL: ['view'], BULETIN: ['view'],
    LAPORAN: ['view', 'export']
  },
  BM: {
    DASHBOARD: ['view'], KOMPLAIN: ['view', 'create', 'update'], BAK: ['view', 'create', 'update'],
    IMPROVEMENT: ['view', 'create', 'update'], DOK_LEGAL: ['view'], BULETIN: ['view'], LAPORAN: ['view']
  }
};

function can_(user, module, action) {
  var r = MATRIX[user.role];
  return !!(r && r[module] && r[module].indexOf(action) >= 0);
}

function requirePerm_(user, module, action) {
  if (!can_(user, module, action)) {
    throw appError_('FORBIDDEN', 'Anda (' + user.role + ') tidak memiliki hak "' + action + '" pada modul ' + module + '.');
  }
}

/** Daftar kode cabang yang boleh diakses user. null = semua cabang. */
function branchScope_(user) {
  if (user.role === 'ADMIN' || user.role === 'COO') return null;
  if (user.role === 'ROM') {
    if (!user.wilayah) return [];
    var t = readTable_(masterSs_(), 'MASTER_CABANG');
    return t.rows.filter(function (c) { return String(c.wilayah).trim() === user.wilayah; })
      .map(function (c) { return String(c.kode_cabang).toUpperCase(); });
  }
  if (user.role === 'BM') return user.kode_cabang.slice(0, 1);
  return user.kode_cabang.slice();
}

function inScope_(user, kodeCabang, scope) {
  if (scope === undefined) scope = branchScope_(user);
  if (scope === null) return true;
  return scope.indexOf(String(kodeCabang || '').toUpperCase()) >= 0;
}

/** Hak lihat satu baris modul registrasi (Komplain/BAK/Improvement). */
function canSeeRecord_(user, mod, rec, scope) {
  if (scope === null) return true;
  var kc = rec[mod.branchField];
  if (kc) return inScope_(user, kc, scope);
  // Baris tanpa cabang (mis. Improvement area Dept/AEI): ROM + pembuat.
  return user.role === 'ROM' || rec.dibuat_oleh === user.email;
}

/** Matriks dalam bentuk tabel untuk ditampilkan di aplikasi/dokumentasi. */
function permissionMatrix_() {
  var actions = ['view', 'create', 'update', 'delete', 'approve', 'export', 'executive'];
  var modules = ['DASHBOARD', 'DOK_LEGAL', 'KOMPLAIN', 'BAK', 'IMPROVEMENT', 'BULETIN', 'MONITORING', 'LAPORAN', 'AUDIT', 'ADMIN'];
  return { roles: Object.keys(ROLES), modules: modules, actions: actions, matrix: MATRIX };
}
