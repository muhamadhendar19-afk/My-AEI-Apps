'use strict';
/**
 * Pengujian otomatis My AEI – menjalankan kode src/*.js asli terhadap layanan Google tiruan.
 * Jalankan: npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { bootWorld, buildMaster } = require('./fixtures');
const { createWorld } = require('./gas-mock');

function komplain(over) {
  return Object.assign({ tanggal_lapor: '2026-12-15', kode_cabang: 'KRJ', nama_nasabah: 'Nasabah Uji', kategori: 'Komplain', uraian: 'Uraian uji', pic_email: 'bm.krj@example.com' }, over || {});
}
const err = (r) => { assert.equal(r.ok, false, 'seharusnya gagal tetapi berhasil: ' + JSON.stringify(r.data)); return r; };

/* ================= 1. LOGIN & SESI ================= */
test.describe('1. Login & sesi', () => {
  test('TC-01 setup membuat System DB, folder backup, admin awal, dan trigger', () => {
    const { world } = bootWorld({ withUsers: false });
    const c = world.ctx;
    assert.ok(world.props.get('SYSTEM_SPREADSHEET_ID'));
    assert.ok(world.props.get('BACKUP_FOLDER_ID'));
    assert.ok(world.props.get('PASSWORD_PEPPER'));
    const users = c.readTable_(c.masterSs_(), 'USERS').rows;
    assert.equal(users.length, 1);
    assert.equal(users[0].role, 'ADMIN');
    const handlers = world.triggers.map((t) => t.getHandlerFunction()).sort();
    assert.deepEqual(handlers, ['scheduledBackup', 'scheduledSync']);
  });

  test('TC-02 password disimpan sebagai hash PBKDF2 (bukan teks asli) dan cocok dengan PBKDF2 standar', () => {
    const { world, accounts } = bootWorld();
    const c = world.ctx;
    world.newExecution();
    const auth = c.readTable_(c.systemSs_(), 'AUTH').rows.find((a) => a.email === 'coo@example.com');
    assert.ok(auth.password_hash && auth.password_hash !== accounts.coo.password);
    const sysText = JSON.stringify(c.readTable_(c.systemSs_(), 'AUTH').rows);
    assert.ok(!sysText.includes(accounts.coo.password), 'password asli tidak boleh tersimpan');
    const expect = crypto.pbkdf2Sync(Buffer.from(accounts.coo.password + world.props.get('PASSWORD_PEPPER')), Buffer.from(auth.salt, 'base64'), Number(auth.iterasi), 32, 'sha256').toString('base64');
    assert.equal(auth.password_hash, expect);
  });

  test('TC-03 login benar berhasil; password salah ditolak dengan pesan umum', () => {
    const { api, accounts } = bootWorld();
    assert.equal(api(null, 'login', { email: 'coo@example.com', password: accounts.coo.password }).ok, true);
    const r = err(api(null, 'login', { email: 'coo@example.com', password: 'salah12345' }));
    assert.equal(r.error, 'Email atau password salah.');
    const r2 = err(api(null, 'login', { email: 'tidakada@example.com', password: 'apaSaja123' }));
    assert.equal(r2.error, 'Email atau password salah.');
  });

  test('TC-04 akun terkunci setelah 5x gagal, lalu terbuka setelah 15 menit', () => {
    const { api, accounts, world } = bootWorld();
    for (let i = 0; i < 5; i++) err(api(null, 'login', { email: 'roo@example.com', password: 'salah' + i + 'abcdef' }));
    const locked = err(api(null, 'login', { email: 'roo@example.com', password: accounts.roo.password }));
    assert.match(locked.error, /terkunci/);
    world.advance(16 * 60000);
    assert.equal(api(null, 'login', { email: 'roo@example.com', password: accounts.roo.password }).ok, true);
  });

  test('TC-05 akun Nonaktif tidak bisa login dan sesi yang ada langsung ditolak', () => {
    const { api, ok, accounts } = bootWorld();
    const u = ok(api(accounts.admin.token, 'adminData', {})).users.find((x) => x.email === 'bm.krj@example.com');
    ok(api(accounts.admin.token, 'saveUser', { data: Object.assign({}, u, { status: 'Nonaktif' }) }));
    assert.match(err(api(null, 'login', { email: 'bm.krj@example.com', password: accounts.bm.password })).error, /tidak aktif/);
    assert.equal(err(api(accounts.bm.token, 'dashboard', {})).code, 'SESSION');
  });

  test('TC-06 logout otomatis setelah tidak aktif melebihi sesi_idle_menit (30 menit)', () => {
    const { api, accounts, world } = bootWorld();
    world.advance(29 * 60000);
    assert.equal(api(accounts.coo.token, 'dashboard', {}).ok, true, 'masih aktif sebelum 30 menit');
    world.advance(31 * 60000);
    assert.equal(err(api(accounts.coo.token, 'dashboard', {})).code, 'SESSION');
  });

  test('TC-07 password sementara wajib diganti sebelum memakai fitur lain', () => {
    const { api, ok, accounts } = bootWorld();
    const r = ok(api(accounts.admin.token, 'saveUser', { data: { nama: 'Baru', email: 'baru@example.com', role: 'BM', kode_cabang: 'GNB', status: 'Aktif' } }));
    const s = ok(api(null, 'login', { email: 'baru@example.com', password: r.tempPassword }));
    assert.equal(s.mustChangePassword, true);
    assert.equal(err(api(s.token, 'dashboard', {})).code, 'MUST_CHANGE_PASSWORD');
    assert.equal(api(s.token, 'bootstrap', {}).ok, true);
    assert.match(err(api(s.token, 'changePassword', { oldPassword: r.tempPassword, newPassword: 'pendek1' })).error, /minimal 10/);
    ok(api(s.token, 'changePassword', { oldPassword: r.tempPassword, newPassword: 'Rahasia2026Zx' }));
    assert.equal(api(s.token, 'dashboard', {}).ok, true);
  });

  test('TC-08 token palsu / tanpa token ditolak; logout membatalkan sesi', () => {
    const { api, accounts } = bootWorld();
    assert.equal(err(api('a'.repeat(64), 'dashboard', {})).code, 'SESSION');
    assert.equal(err(api(null, 'dashboard', {})).code, 'SESSION');
    assert.equal(api(accounts.coo.token, 'logout', {}).ok, true);
    assert.equal(err(api(accounts.coo.token, 'dashboard', {})).code, 'SESSION');
  });

  test('TC-09 bootstrap tidak mengirim credential/ID rahasia ke browser', () => {
    const { api, ok, accounts, world } = bootWorld();
    const b = JSON.stringify(ok(api(accounts.admin.token, 'bootstrap', {})));
    assert.ok(!b.includes(world.props.get('PASSWORD_PEPPER')));
    assert.ok(!b.includes(world.props.get('SYSTEM_SPREADSHEET_ID')));
    assert.ok(!/password_hash|salt/.test(b));
  });
});

/* ================= 2. HAK AKSES (RBAC) ================= */
test.describe('2. Hak akses tiap role (diterapkan di server)', () => {
  test('TC-10 BM hanya melihat cabangnya; BM cabang lain tidak melihat data KRJ', () => {
    const { api, ok, accounts } = bootWorld();
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    ok(api(accounts.bm2.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'MGD', pic_email: 'bm.mgd@example.com' }) }));
    const a = ok(api(accounts.bm.token, 'list', { module: 'KOMPLAIN' })).rows;
    assert.deepEqual(a.map((r) => r.kode_cabang), ['KRJ']);
    const b = ok(api(accounts.bm2.token, 'list', { module: 'KOMPLAIN' })).rows;
    assert.deepEqual(b.map((r) => r.kode_cabang), ['MGD']);
  });

  test('TC-11 BM tidak bisa input untuk cabang lain', () => {
    const { api, accounts } = bootWorld();
    const r = err(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'MGD' }) }));
    assert.equal(r.code, 'VALIDATION');
  });

  test('TC-12 BM tidak bisa menghapus, approve, export, atau membuka monitoring/audit/admin', () => {
    const { api, ok, accounts } = bootWorld();
    const k = ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(err(api(accounts.bm.token, 'remove', { module: 'KOMPLAIN', id: k.no_registrasi, reason: 'coba hapus' })).code, 'FORBIDDEN');
    assert.equal(err(api(accounts.bm.token, 'approve', { module: 'KOMPLAIN', id: k.no_registrasi, decision: 'Disetujui' })).code, 'FORBIDDEN');
    assert.equal(err(api(accounts.bm.token, 'exportReport', { params: { type: 'KOMPLAIN' }, format: 'csv' })).code, 'FORBIDDEN');
    ['monitoring', 'audit', 'adminData'].forEach((a) => assert.equal(err(api(accounts.bm.token, a, {})).code, 'FORBIDDEN', a));
  });

  test('TC-55 BM Kramat Jati: daftar, dashboard & laporan hanya KRJ; laporan cabang lain ditolak', () => {
    const { api, ok, accounts } = bootWorld();
    const mgd = ok(api(accounts.bm2.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'MGD', pic_email: 'bm.mgd@example.com' }) }));
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(ok(api(accounts.bm.token, 'list', { module: 'KOMPLAIN', filter: { cabang: 'MGD' } })).rows.length, 0);
    assert.equal(ok(api(accounts.bm.token, 'list', { module: 'KOMPLAIN', filter: { q: mgd.no_registrasi } })).rows.length, 0);
    assert.equal(err(api(accounts.bm.token, 'report', { type: 'KOMPLAIN', cabang: 'MGD', period: 'custom' })).code, 'FORBIDDEN');
    const rep = ok(api(accounts.bm.token, 'report', { type: 'KOMPLAIN', period: 'custom' }));
    assert.equal(rep.rows.length, 1);
    assert.equal(ok(api(accounts.bm.token, 'dashboard', {})).meta.cakupan, 'KRJ');
    assert.deepEqual(ok(api(accounts.bm.token, 'bootstrap', {})).cabang.map((c) => c.kode), ['KRJ']);
    // ROM tetap boleh meminta laporan cabang mana pun
    assert.equal(ok(api(accounts.rom.token, 'report', { type: 'KOMPLAIN', cabang: 'MGD', period: 'custom' })).rows.length, 1);
  });

  test('TC-13 BM hanya bisa mengubah data yang ia buat sendiri', () => {
    const { api, ok, accounts } = bootWorld();
    const byRoo = ok(api(accounts.roo.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(err(api(accounts.bm.token, 'update', { module: 'KOMPLAIN', id: byRoo.no_registrasi, data: { status: 'Proses' } })).code, 'FORBIDDEN');
    const own = ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(ok(api(accounts.bm.token, 'update', { module: 'KOMPLAIN', id: own.no_registrasi, data: { status: 'Proses' } })).status, 'Proses');
  });

  test('TC-14 ROO melihat & mengelola beberapa cabang tanggung jawabnya saja', () => {
    const { api, ok, accounts } = bootWorld();
    ok(api(accounts.roo.token, 'create', { module: 'BAK', data: { tanggal_kejadian: '2026-12-10', jam_kejadian: '09:15', kode_cabang: 'CGR', jenis_kejadian: 'Internal', kronologi: 'Kronologi uji' } }));
    assert.equal(err(api(accounts.roo.token, 'create', { module: 'BAK', data: { tanggal_kejadian: '2026-12-10', jam_kejadian: '09:15', kode_cabang: 'MGD', jenis_kejadian: 'Internal', kronologi: 'x' } })).code, 'FORBIDDEN');
    ok(api(accounts.bm2.token, 'create', { module: 'BAK', data: { tanggal_kejadian: '2026-12-10', jam_kejadian: '10:00', kode_cabang: 'MGD', jenis_kejadian: 'Eksternal', kronologi: 'Kronologi MGD' } }));
    const rows = ok(api(accounts.roo.token, 'list', { module: 'BAK' })).rows;
    assert.deepEqual(rows.map((r) => r.kode_cabang), ['CGR']);
    assert.equal(rows[0].jam_kejadian, '09:15');
  });

  test('TC-15 ROO: export terbatas (CSV/XLSX boleh, PDF & laporan eksekutif ditolak), tidak bisa hapus/approve', () => {
    const { api, ok, accounts } = bootWorld();
    assert.equal(api(accounts.roo.token, 'exportReport', { params: { type: 'KOMPLAIN' }, format: 'csv' }).ok, true);
    assert.equal(api(accounts.roo.token, 'exportReport', { params: { type: 'KOMPLAIN' }, format: 'xlsx' }).ok, true);
    assert.equal(err(api(accounts.roo.token, 'exportReport', { params: { type: 'KOMPLAIN' }, format: 'pdf' })).code, 'FORBIDDEN');
    assert.equal(err(api(accounts.roo.token, 'report', { type: 'EKSEKUTIF' })).code, 'FORBIDDEN');
    const k = ok(api(accounts.roo.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(err(api(accounts.roo.token, 'remove', { module: 'KOMPLAIN', id: k.no_registrasi, reason: 'hapus uji' })).code, 'FORBIDDEN');
    assert.equal(err(api(accounts.roo.token, 'approve', { module: 'KOMPLAIN', id: k.no_registrasi, decision: 'Disetujui' })).code, 'FORBIDDEN');
  });

  test('TC-16 ROM melihat semua cabang (KRJ, CGR, MGD), tidak dibatasi wilayah', () => {
    const { api, ok, accounts } = bootWorld();
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    ok(api(accounts.roo.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'CGR' }) }));
    ok(api(accounts.bm2.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'MGD', pic_email: 'bm.mgd@example.com' }) }));
    const rows = ok(api(accounts.rom.token, 'list', { module: 'KOMPLAIN' })).rows.map((r) => r.kode_cabang).sort();
    assert.deepEqual(rows, ['CGR', 'KRJ', 'MGD']);
  });

  test('TC-17 ROM & COO bisa approve komplain; keputusan hanya sekali', () => {
    const { api, ok, accounts } = bootWorld();
    const k = ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    const a = ok(api(accounts.rom.token, 'approve', { module: 'KOMPLAIN', id: k.no_registrasi, decision: 'Disetujui', note: 'ok' }));
    assert.equal(a.approval_status, 'Disetujui');
    assert.equal(a.disetujui_oleh, 'rom@example.com');
    assert.match(err(api(accounts.coo.token, 'approve', { module: 'KOMPLAIN', id: k.no_registrasi, decision: 'Ditolak', note: 'berubah pikiran' })).error, /sudah diputuskan/);
    // Setelah disetujui, BM tidak bisa mengubah lagi
    assert.equal(err(api(accounts.bm.token, 'update', { module: 'KOMPLAIN', id: k.no_registrasi, data: { uraian: 'ubah' } })).code, 'FORBIDDEN');
  });

  test('TC-18 ROM bisa approve komplain cabang mana pun (termasuk beda wilayah); ROO tetap dibatasi cabangnya', () => {
    const { api, ok, accounts } = bootWorld();
    const k = ok(api(accounts.bm2.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'MGD', pic_email: 'bm.mgd@example.com' }) }));
    assert.equal(ok(api(accounts.rom.token, 'approve', { module: 'KOMPLAIN', id: k.no_registrasi, decision: 'Disetujui', note: 'ok' })).approval_status, 'Disetujui');
    assert.equal(ok(api(accounts.roo.token, 'list', { module: 'KOMPLAIN' })).rows.length, 0);
  });

  test('TC-19 COO melihat semua cabang, laporan eksekutif, dan audit log; tidak bisa membuka Administrasi', () => {
    const { api, ok, accounts } = bootWorld();
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    ok(api(accounts.bm2.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'MGD', pic_email: 'bm.mgd@example.com' }) }));
    assert.equal(ok(api(accounts.coo.token, 'list', { module: 'KOMPLAIN' })).rows.length, 2);
    assert.equal(ok(api(accounts.coo.token, 'report', { type: 'EKSEKUTIF', period: 'custom' })).rows.length, 7);
    assert.ok(ok(api(accounts.coo.token, 'audit', { filter: {} })).length > 0);
    assert.equal(err(api(accounts.coo.token, 'adminData', {})).code, 'FORBIDDEN');
    assert.equal(err(api(accounts.coo.token, 'syncNow', {})).code, 'FORBIDDEN');
  });

  test('TC-20 hanya Admin yang mengelola akun, konfigurasi, dan backup', () => {
    const { api, accounts } = bootWorld();
    ['coo', 'rom', 'roo', 'bm'].forEach((k) => {
      assert.equal(err(api(accounts[k].token, 'saveUser', { data: { nama: 'X', email: 'x@example.com', role: 'ADMIN' } })).code, 'FORBIDDEN', k);
      assert.equal(err(api(accounts[k].token, 'saveSettings', { data: { sesi_idle_menit: 60 } })).code, 'FORBIDDEN', k);
      assert.equal(err(api(accounts[k].token, 'backupNow', {})).code, 'FORBIDDEN', k);
      assert.equal(err(api(accounts[k].token, 'restore', { backupId: 'x', confirm: 'x' })).code, 'FORBIDDEN', k);
    });
  });

  test('TC-21 Dokumen Legal & Buletin: hanya Admin/COO yang menulis; Draft tidak terlihat role lain', () => {
    const { api, ok, accounts } = bootWorld();
    assert.equal(err(api(accounts.rom.token, 'create', { module: 'DOK_LEGAL', data: {} })).code, 'FORBIDDEN');
    ok(api(accounts.coo.token, 'create', { module: 'DOK_LEGAL', data: { jenis_dokumen: 'SOP', nomor_dokumen: 'SOP-01', judul: 'SOP Uji', unit_penerbit: 'Ops', tanggal_terbit: '2026-12-01', status: 'Draft' } }));
    assert.equal(ok(api(accounts.bm.token, 'list', { module: 'DOK_LEGAL' })).rows.length, 0);
    assert.equal(ok(api(accounts.coo.token, 'list', { module: 'DOK_LEGAL' })).rows.length, 1);
  });
});

/* ================= 3. INPUT & VALIDASI ================= */
test.describe('3. Input data & validasi server', () => {
  test('TC-22 nomor otomatis KMP/BAK/IMP/YYYYMM/NNN berurutan dan reset tiap bulan', () => {
    const { api, ok, accounts, world, reloginAll } = bootWorld();
    assert.equal(ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() })).no_registrasi, 'KMP/202612/001');
    assert.equal(ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() })).no_registrasi, 'KMP/202612/002');
    assert.equal(ok(api(accounts.bm.token, 'create', { module: 'BAK', data: { tanggal_kejadian: '2026-12-15', jam_kejadian: '08:00', kode_cabang: 'KRJ', jenis_kejadian: 'Internal', kronologi: 'k' } })).no_bak, 'BAK/202612/001');
    assert.equal(ok(api(accounts.bm.token, 'create', { module: 'IMPROVEMENT', data: { tanggal_pengajuan: '2026-12-15', unit: 'Ops', kode_cabang: 'KRJ', area: 'Cabang', masalah: 'm', usulan: 'u', manfaat: 'f' } })).no_imp, 'IMP/202612/001');
    world.advance(20 * 86400000); // Januari 2027
    reloginAll();
    assert.equal(ok(api(accounts.coo.token, 'create', { module: 'KOMPLAIN', data: komplain({ tanggal_lapor: '2027-01-04' }) })).no_registrasi, 'KMP/202701/001');
  });

  test('TC-23 field wajib, format tanggal, dropdown, email, & URL divalidasi di server', () => {
    const { api, accounts } = bootWorld();
    const r = err(api(accounts.coo.token, 'create', { module: 'KOMPLAIN', data: { tanggal_lapor: '2026-02-30', kode_cabang: 'XXX', kategori: 'Lainnya', pic_email: 'bukan-user@example.com', nama_nasabah: '' } }));
    const f = r.details.fields;
    assert.ok(f.tanggal_lapor && f.kode_cabang && f.kategori && f.pic_email && f.nama_nasabah && f.uraian);
    const r2 = err(api(accounts.coo.token, 'create', { module: 'DOK_LEGAL', data: { jenis_dokumen: 'SOP', nomor_dokumen: 'A', judul: 'B', unit_penerbit: 'C', tanggal_terbit: '2026-12-01', url_dokumen: 'javascript:alert(1)' } }));
    assert.ok(r2.details.fields.url_dokumen);
  });

  test('TC-24 aturan Klaim/Komplain: Klaim wajib nilai > 0; Komplain tidak boleh bernilai; rupiah "1.500.000" diterima', () => {
    const { api, ok, accounts } = bootWorld();
    assert.ok(err(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ kategori: 'Klaim' }) })).details.fields.nilai_klaim);
    assert.ok(err(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ nilai_klaim: 5000 }) })).details.fields.nilai_klaim);
    assert.equal(ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ kategori: 'Klaim', nilai_klaim: '1.500.000' }) })).nilai_klaim, 1500000);
  });

  test('TC-25 tanggal masa depan ditolak; target selesai default +7 hari; Selesai wajib tindak lanjut', () => {
    const { api, ok, accounts } = bootWorld();
    assert.ok(err(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ tanggal_lapor: '2026-12-20' }) })).details.fields.tanggal_lapor);
    const k = ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(k.target_selesai, '2026-12-22');
    assert.ok(err(api(accounts.bm.token, 'update', { module: 'KOMPLAIN', id: k.no_registrasi, data: { status: 'Selesai' } })).details.fields.tindak_lanjut);
    const done = ok(api(accounts.bm.token, 'update', { module: 'KOMPLAIN', id: k.no_registrasi, data: { status: 'Selesai', tindak_lanjut: 'Sudah diganti' } }));
    assert.equal(done.tanggal_selesai, '2026-12-16');
  });

  test('TC-26 teks berbahaya (rumus) & nomor telepon dengan 0 di depan disimpan aman sebagai teks', () => {
    const { api, ok, accounts, master } = bootWorld();
    const k = ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ nama_nasabah: '=IMPORTXML("http://x")', kontak_nasabah: '081234567890' }) }));
    const row = master.getSheetByName('KOMPLAIN').data[1];
    assert.equal(row[3], '=IMPORTXML("http://x")'); // tersimpan sebagai teks (diawali ')
    assert.equal(row[4], '081234567890');
    const listed = ok(api(accounts.bm.token, 'list', { module: 'KOMPLAIN' })).rows[0];
    assert.equal(listed.kontak_nasabah, '081234567890');
    assert.equal(listed.no_registrasi, k.no_registrasi);
  });

  test('TC-27 Improvement: status awal Diajukan; alur tinjau → setuju (catatan wajib) → diterapkan', () => {
    const { api, ok, accounts } = bootWorld();
    const im = ok(api(accounts.roo.token, 'create', { module: 'IMPROVEMENT', data: { tanggal_pengajuan: '2026-12-15', unit: 'Ops', kode_cabang: 'KRJ', area: 'Cabang', masalah: 'antrian', usulan: 'nomor antrian', manfaat: 'cepat', status: 'Disetujui' } }));
    assert.equal(im.status, 'Diajukan');
    assert.match(err(api(accounts.rom.token, 'approve', { module: 'IMPROVEMENT', id: im.no_imp, decision: 'Diterapkan' })).error, /tidak diizinkan/);
    assert.match(err(api(accounts.rom.token, 'approve', { module: 'IMPROVEMENT', id: im.no_imp, decision: 'Disetujui', note: '' })).error, /Catatan/);
    ok(api(accounts.rom.token, 'approve', { module: 'IMPROVEMENT', id: im.no_imp, decision: 'Disetujui', note: 'Lanjutkan pilot' }));
    const done = ok(api(accounts.coo.token, 'approve', { module: 'IMPROVEMENT', id: im.no_imp, decision: 'Diterapkan' }));
    assert.equal(done.status, 'Diterapkan');
    assert.equal(done.tanggal_diterapkan, '2026-12-16');
    assert.equal(err(api(accounts.roo.token, 'update', { module: 'IMPROVEMENT', id: im.no_imp, data: { usulan: 'ubah' } })).code, 'VALIDATION');
  });

  test('TC-28 Improvement area Cabang wajib kode cabang; area AEI tanpa cabang boleh (COO)', () => {
    const { api, ok, accounts } = bootWorld();
    assert.ok(err(api(accounts.coo.token, 'create', { module: 'IMPROVEMENT', data: { tanggal_pengajuan: '2026-12-15', unit: 'HR', area: 'Cabang', masalah: 'm', usulan: 'u', manfaat: 'f' } })).details.fields.kode_cabang);
    assert.equal(ok(api(accounts.coo.token, 'create', { module: 'IMPROVEMENT', data: { tanggal_pengajuan: '2026-12-15', unit: 'HR', area: 'AEI', masalah: 'm', usulan: 'u', manfaat: 'f' } })).kode_cabang, '');
  });

  test('TC-29 Dokumen Legal: nomor+versi unik, riwayat revisi, versi lama otomatis jadi Revisi', () => {
    const { api, ok, accounts } = bootWorld();
    const d1 = ok(api(accounts.coo.token, 'create', { module: 'DOK_LEGAL', data: { jenis_dokumen: 'SOP', nomor_dokumen: 'SOP-OPS-01', judul: 'SOP Gadai', unit_penerbit: 'Ops', tanggal_terbit: '2026-01-10', status: 'Berlaku' } }));
    assert.equal(d1.doc_id, 'DOC-000001');
    assert.ok(err(api(accounts.coo.token, 'create', { module: 'DOK_LEGAL', data: { jenis_dokumen: 'SOP', nomor_dokumen: 'sop-ops-01', judul: 'dup', unit_penerbit: 'Ops', tanggal_terbit: '2026-02-01' } })).details.fields.nomor_dokumen);
    const d2 = ok(api(accounts.coo.token, 'create', { module: 'DOK_LEGAL', data: { jenis_dokumen: 'SOP', nomor_dokumen: 'SOP-OPS-01', versi: 2, judul: 'SOP Gadai rev', unit_penerbit: 'Ops', tanggal_terbit: '2026-12-01', status: 'Berlaku', revisi_dari_doc_id: 'DOC-000001' } }));
    const rows = ok(api(accounts.bm.token, 'list', { module: 'DOK_LEGAL' })).rows;
    assert.equal(rows.find((r) => r.doc_id === 'DOC-000001').status, 'Revisi');
    const hist = ok(api(accounts.bm.token, 'docHistory', { id: d2.doc_id }));
    assert.deepEqual(hist.map((d) => d.doc_id), ['DOC-000001', 'DOC-000002']);
  });

  test('TC-30 Buletin: target cabang, sematkan di atas, Draft/kedaluwarsa tidak tampil untuk BM', () => {
    const { api, ok, accounts } = bootWorld();
    ok(api(accounts.coo.token, 'create', { module: 'BULETIN', data: { kategori: 'Info', judul: 'Untuk MGD', isi: 'x', status: 'Terbit', target_cabang: 'MGD' } }));
    ok(api(accounts.coo.token, 'create', { module: 'BULETIN', data: { kategori: 'Pengumuman', judul: 'Semua', isi: 'x', status: 'Terbit' } }));
    ok(api(accounts.coo.token, 'create', { module: 'BULETIN', data: { kategori: 'Kebijakan', judul: 'Penting', isi: 'x', status: 'Terbit', disematkan: 'TRUE' } }));
    ok(api(accounts.coo.token, 'create', { module: 'BULETIN', data: { kategori: 'Acara', judul: 'Draft', isi: 'x', status: 'Draft' } }));
    ok(api(accounts.coo.token, 'create', { module: 'BULETIN', data: { kategori: 'Acara', judul: 'Lama', isi: 'x', status: 'Terbit', tanggal_terbit: '2026-11-01', berlaku_sampai: '2026-11-30' } }));
    assert.ok(err(api(accounts.coo.token, 'create', { module: 'BULETIN', data: { kategori: 'Info', judul: 'x', isi: 'x', status: 'Terbit', target_cabang: 'ZZZ' } })).details.fields.target_cabang);
    const titles = ok(api(accounts.bm.token, 'list', { module: 'BULETIN' })).rows.map((r) => r.judul);
    assert.deepEqual(titles, ['Penting', 'Semua']);
  });

  test('TC-31 soft delete: data ditandai dihapus (tidak hilang), alasan wajib, tidak tampil di daftar', () => {
    const { api, ok, accounts, master } = bootWorld();
    const k = ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(err(api(accounts.coo.token, 'remove', { module: 'KOMPLAIN', id: k.no_registrasi, reason: '' })).code, 'VALIDATION');
    ok(api(accounts.coo.token, 'remove', { module: 'KOMPLAIN', id: k.no_registrasi, reason: 'Duplikat input' }));
    assert.equal(ok(api(accounts.coo.token, 'list', { module: 'KOMPLAIN' })).rows.length, 0);
    assert.equal(master.getSheetByName('KOMPLAIN').getLastRow(), 2, 'baris tetap ada di sheet');
  });

  test('TC-32 setiap penulisan tercatat di audit log dengan data sebelum & sesudah', () => {
    const { api, ok, accounts } = bootWorld();
    const k = ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    ok(api(accounts.bm.token, 'update', { module: 'KOMPLAIN', id: k.no_registrasi, data: { status: 'Proses' } }));
    const logs = ok(api(accounts.coo.token, 'audit', { filter: { tab: 'KOMPLAIN' } }));
    const upd = logs.find((a) => a.aksi === 'UPDATE');
    assert.equal(upd.user, 'bm.krj@example.com');
    assert.equal(JSON.parse(upd.data_sebelum).status, 'Open');
    assert.equal(JSON.parse(upd.data_sesudah).status, 'Proses');
    assert.ok(logs.find((a) => a.aksi === 'CREATE' && a.data_sebelum === ''));
  });
});

/* ================= 4. SINKRONISASI & MONITORING ================= */
test.describe('4. Sinkronisasi & monitoring', () => {
  function addSource(env, sheetName, tabName, headerRow) {
    const ext = env.world.addSpreadsheet(sheetName);
    ext.sheets[0].setName(tabName);
    ext.sheets[0].getRange(headerRow || 1, 1, 1, 3).setValues([['Tanggal', 'Transaksi', 'Nilai']]);
    ext.sheets[0].appendRow(['2026-12-15', 'Beli', 1000000]);
    ext.sheets[0].appendRow(['2026-12-16', 'Jual', 2000000]);
    const r = env.ok(env.api(env.accounts.admin.token, 'saveRegistry', { data: { nama_sumber: sheetName, spreadsheet_url: ext.getUrl(), nama_tab: tabName, baris_header: headerRow || 1, jenis_sumber: 'Cabang', modul: 'LAINNYA', kode_cabang: 'KRJ', aktif: true } }));
    return { ext, r };
  }

  test('TC-33 semua tab master berstatus Terhubung dengan jumlah baris setelah setup', () => {
    const env = bootWorld();
    const m = env.ok(env.api(env.accounts.admin.token, 'monitoring', {}));
    const master = m.sources.filter((s) => s.jenis_sumber === 'Master');
    assert.equal(master.length, 10);
    master.forEach((s) => assert.equal(s.status, 'Terhubung', s.source_id));
    assert.equal(master.find((s) => s.source_id === 'MASTER:REF_LIST').jumlah_baris, 44);
    assert.equal(master.find((s) => s.source_id === 'MASTER:MASTER_CABANG').jumlah_baris, 7);
  });

  test('TC-34 spreadsheet baru di REGISTRY_SHEETS langsung diuji & terbaca (status, baris, data)', () => {
    const env = bootWorld();
    const { r } = addSource(env, 'AEI KRJ - Desember - Laporan Harian', 'Laporan');
    assert.equal(r.check.status, 'Terhubung');
    assert.equal(r.check.jumlah_baris, 2);
    const prev = env.ok(env.api(env.accounts.roo.token, 'previewSource', { sourceId: r.source.source_id }));
    assert.deepEqual(prev.headers, ['Tanggal', 'Transaksi', 'Nilai']);
    assert.equal(prev.rows.length, 2);
    assert.equal(err(env.api(env.accounts.bm2.token, 'previewSource', { sourceId: r.source.source_id })).code, 'FORBIDDEN');
  });

  test('TC-35 perubahan header sumber terdeteksi → "Struktur berubah" + error tercatat; Terima Struktur Baru memulihkan', () => {
    const env = bootWorld();
    const { ext, r } = addSource(env, 'Sumber Uji', 'Data');
    ext.sheets[0].getRange(1, 2, 1, 1).setValues([['Jenis Transaksi']]);
    const res = env.ok(env.api(env.accounts.admin.token, 'syncNow', { sourceId: r.source.source_id }))[0];
    assert.equal(res.status, 'Struktur berubah');
    const mon = env.ok(env.api(env.accounts.admin.token, 'monitoring', {}));
    assert.ok(mon.errors.find((e) => e.source_id === r.source.source_id && e.jenis === 'Struktur berubah' && e.status === 'Open'));
    const ok2 = env.ok(env.api(env.accounts.admin.token, 'acceptStructure', { sourceId: r.source.source_id }))[0];
    assert.equal(ok2.status, 'Terhubung');
    assert.equal(err(env.api(env.accounts.admin.token, 'acceptStructure', { sourceId: 'MASTER:KOMPLAIN' })).code, 'VALIDATION');
  });

  test('TC-36 header master diubah manual → status Struktur berubah dan aplikasi menolak membaca (tidak salah baca)', () => {
    const env = bootWorld();
    env.master.getSheetByName('KOMPLAIN').getRange(1, 4, 1, 1).setValues([['nama']]);
    const res = env.ok(env.api(env.accounts.admin.token, 'syncNow', { sourceId: 'MASTER:KOMPLAIN' }))[0];
    assert.equal(res.status, 'Struktur berubah');
    const r = err(env.api(env.accounts.coo.token, 'list', { module: 'KOMPLAIN' }));
    assert.equal(r.code, 'STRUCTURE');
  });

  test('TC-37 akses ditolak & tab hilang terdeteksi; Retry Sync & Refresh Koneksi bekerja setelah diperbaiki', () => {
    const env = bootWorld();
    const { ext, r } = addSource(env, 'Sumber Akses', 'Data');
    ext.denied = true;
    assert.equal(env.ok(env.api(env.accounts.admin.token, 'syncNow', { sourceId: r.source.source_id }))[0].status, 'Akses ditolak');
    ext.denied = false;
    ext.sheets[0].setName('Diganti');
    assert.equal(env.ok(env.api(env.accounts.admin.token, 'refreshConnection', { sourceId: r.source.source_id }))[0].status, 'Struktur berubah');
    ext.sheets[0].setName('Data');
    assert.equal(env.ok(env.api(env.accounts.admin.token, 'syncNow', { sourceId: r.source.source_id }))[0].status, 'Terhubung');
  });

  test('TC-38 error berulang digabung (jumlah_kejadian), Tandai Error Selesai mencatat catatan & nama user', () => {
    const env = bootWorld();
    const { ext, r } = addSource(env, 'Sumber Err', 'Data');
    ext.denied = true;
    env.api(env.accounts.admin.token, 'syncNow', { sourceId: r.source.source_id });
    env.api(env.accounts.admin.token, 'syncNow', { sourceId: r.source.source_id });
    let e = env.ok(env.api(env.accounts.admin.token, 'monitoring', {})).errors.filter((x) => x.source_id === r.source.source_id);
    assert.equal(e.length, 1);
    assert.equal(e[0].jumlah_kejadian, 2);
    assert.equal(err(env.api(env.accounts.admin.token, 'resolveError', { errorId: e[0].error_id, note: '' })).code, 'VALIDATION');
    env.ok(env.api(env.accounts.admin.token, 'resolveError', { errorId: e[0].error_id, note: 'Akses sudah dibagikan ulang' }));
    e = env.ok(env.api(env.accounts.admin.token, 'monitoring', {})).errors.filter((x) => x.source_id === r.source.source_id);
    assert.equal(e[0].status, 'Selesai');
    assert.equal(e[0].diselesaikan_oleh, 'owner@example.com');
    assert.equal(e[0].catatan, 'Akses sudah dibagikan ulang');
  });

  test('TC-39 sync terjadwal (trigger) berjalan & tercatat di riwayat aktivitas; interval bisa diubah', () => {
    const env = bootWorld();
    env.world.newExecution();
    env.world.ctx.scheduledSync();
    const act = env.ok(env.api(env.accounts.admin.token, 'monitoring', {})).activity;
    assert.ok(act.find((a) => a.aksi === 'SYNC' && /terjadwal/.test(a.user)));
    env.ok(env.api(env.accounts.admin.token, 'saveSettings', { data: { sync_interval_menit: 120 } }));
    const t = env.world.triggers.find((x) => x.getHandlerFunction() === 'scheduledSync');
    assert.equal(t.spec.everyHours, 2);
    assert.ok(err(env.api(env.accounts.admin.token, 'saveSettings', { data: { sync_interval_menit: 7 } })).details.fields.sync_interval_menit);
  });

  test('TC-40 riwayat aktivitas mencatat login, login gagal, dan perubahan konfigurasi', () => {
    const env = bootWorld();
    env.api(null, 'login', { email: 'coo@example.com', password: 'salahsalah1' });
    const acts = env.ok(env.api(env.accounts.admin.token, 'monitoring', {})).activity.map((a) => a.aksi);
    ['LOGIN', 'LOGIN_GAGAL', 'BUAT_AKUN', 'GANTI_PASSWORD', 'SETUP', 'SYNC'].forEach((a) => assert.ok(acts.includes(a), a));
  });
});

/* ================= 5. LAPORAN & EXPORT ================= */
test.describe('5. Laporan & export', () => {
  function seed(env) {
    const { api, ok, accounts } = env;
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ kategori: 'Klaim', nilai_klaim: 2500000, tanggal_lapor: '2026-12-01' }) }));
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ tanggal_lapor: '2026-12-02' }) }));
    ok(api(accounts.bm2.token, 'create', { module: 'KOMPLAIN', data: komplain({ kode_cabang: 'MGD', pic_email: 'bm.mgd@example.com', tanggal_lapor: '2026-11-20' }) }));
    ok(api(accounts.bm.token, 'create', { module: 'BAK', data: { tanggal_kejadian: '2026-12-05', jam_kejadian: '13:00', kode_cabang: 'KRJ', jenis_kejadian: 'Eksternal', kronologi: 'k', estimasi_kerugian: 750000 } }));
  }

  test('TC-41 filter laporan per cabang & periode bulanan/custom bekerja', () => {
    const env = bootWorld(); seed(env);
    const des = env.ok(env.api(env.accounts.coo.token, 'report', { type: 'KOMPLAIN', period: 'bulanan', month: '2026-12' }));
    assert.equal(des.rows.length, 2);
    const nov = env.ok(env.api(env.accounts.coo.token, 'report', { type: 'KOMPLAIN', period: 'custom', from: '2026-11-01', to: '2026-11-30' }));
    assert.equal(nov.rows.length, 1);
    const mgd = env.ok(env.api(env.accounts.coo.token, 'report', { type: 'KOMPLAIN', period: 'custom', cabang: 'MGD' }));
    assert.equal(mgd.rows.length, 1);
    assert.match(des.meta.sumber, /docs\.google\.com\/spreadsheets/);
    assert.ok(des.meta.diambil_pada);
  });

  test('TC-42 laporan eksekutif: ringkasan per cabang, nilai klaim, kerugian BAK, item lewat target, kelengkapan data', () => {
    const env = bootWorld(); seed(env);
    env.world.advance(10 * 86400000); // target 7 hari terlewati
    env.reloginAll();
    const r = env.ok(env.api(env.accounts.coo.token, 'report', { type: 'EKSEKUTIF', period: 'custom' }));
    const krj = r.rows.find((x) => x[0] === 'KRJ');
    assert.deepEqual(krj.slice(2, 9), [1, 1, 2500000, 2, 2, 1, 750000]);
    assert.equal(krj[11], 100);
    assert.equal(krj[12], 'Belum'); // alamat/kota KRJ belum diisi
    assert.equal(r.extra.lewat_target.rows.length, 3);
    const rom = env.ok(env.api(env.accounts.rom.token, 'report', { type: 'EKSEKUTIF', period: 'custom' }));
    assert.deepEqual(rom.rows.map((x) => x[0]).sort(), r.rows.map((x) => x[0]).sort());
    assert.equal(rom.meta.cabang, 'Semua cabang');
  });

  test('TC-43 export CSV berisi metadata (waktu & sumber) + data, aman dari formula injection', () => {
    const env = bootWorld(); seed(env);
    env.ok(env.api(env.accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain({ nama_nasabah: '=HYPERLINK("x")' }) }));
    const f = env.ok(env.api(env.accounts.coo.token, 'exportReport', { params: { type: 'KOMPLAIN', period: 'custom' }, format: 'csv' }));
    const csv = Buffer.from(f.base64, 'base64').toString('utf8');
    assert.match(f.filename, /^MyAEI_KOMPLAIN_\d{8}_\d{4}\.csv$/);
    assert.match(csv, /Diambil pada,2026-12-16 10:00:00 WIB/);
    assert.match(csv, /Sumber,https:\/\/docs\.google\.com/);
    assert.match(csv, /KMP\/202612\/001/);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  });

  test('TC-44 export XLSX & PDF memakai file sementara yang dibuang setelah export', () => {
    const env = bootWorld(); seed(env);
    ['xlsx', 'pdf'].forEach((fmt) => {
      const f = env.ok(env.api(env.accounts.coo.token, 'exportReport', { params: { type: 'EKSEKUTIF', period: 'custom' }, format: fmt }));
      assert.equal(Buffer.from(f.base64, 'base64').toString(), 'MOCK-' + fmt.toUpperCase() + '-EXPORT');
    });
    const tmp = [...env.world.files.values()].filter((x) => /^TMP_EXPORT_/.test(x.name));
    assert.equal(tmp.length, 2);
    tmp.forEach((x) => assert.equal(x.trashed, true));
    assert.ok(env.world.fetchLog.every((x) => x.opts.headers.Authorization === 'Bearer mock-oauth-token'));
  });

  test('TC-45 dashboard: kartu ringkasan, tren 6 bulan, buletin, aktivitas terbaru – sesuai cakupan role', () => {
    const env = bootWorld(); seed(env);
    const coo = env.ok(env.api(env.accounts.coo.token, 'dashboard', {}));
    assert.equal(coo.cards.komplain.total, 3);
    assert.equal(coo.cards.komplain.nilai_klaim, 2500000);
    assert.equal(coo.cards.bak.kerugian, 750000);
    assert.equal(coo.trend.length, 6);
    assert.equal(coo.trend[5].bulan, '2026-12');
    assert.ok(coo.recent.length > 0);
    const bm2 = env.ok(env.api(env.accounts.bm2.token, 'dashboard', {}));
    assert.equal(bm2.cards.komplain.total, 1);
    assert.ok(bm2.recent.every((a) => a.user === 'bm.mgd@example.com'));
  });

  test('TC-46 export tercatat di audit log & riwayat aktivitas', () => {
    const env = bootWorld();
    env.ok(env.api(env.accounts.coo.token, 'exportReport', { params: { type: 'BAK' }, format: 'csv' }));
    assert.ok(env.ok(env.api(env.accounts.coo.token, 'audit', { filter: { tab: 'LAPORAN' } })).find((a) => a.aksi === 'EXPORT CSV'));
  });
});

/* ================= 6. ERROR HANDLING ================= */
test.describe('6. Error handling', () => {
  test('TC-47 error tak terduga: pesan umum ke user, detail tercatat di riwayat error', () => {
    const env = bootWorld();
    env.world.ctx.dashboard_ = function () { throw new Error('boom internal detail'); };
    const r = err(env.api(env.accounts.coo.token, 'dashboard', {}));
    assert.equal(r.code, 'INTERNAL');
    assert.ok(!/boom/.test(r.error));
    const mon = env.ok(env.api(env.accounts.admin.token, 'monitoring', {}));
    assert.ok(mon.errors.find((e) => e.source_id === 'APP:dashboard' && /boom internal detail/.test(e.pesan)));
  });

  test('TC-48 aksi tidak dikenal & data tidak ditemukan ditangani dengan pesan jelas', () => {
    const env = bootWorld();
    assert.equal(err(env.api(env.accounts.coo.token, 'hapusSemua', {})).code, 'BAD_REQUEST');
    assert.equal(err(env.api(env.accounts.coo.token, 'update', { module: 'KOMPLAIN', id: 'KMP/202612/999', data: {} })).code, 'NOT_FOUND');
    assert.equal(err(env.api(env.accounts.coo.token, 'list', { module: 'GAJI' })).code, 'FORBIDDEN');
  });

  test('TC-49 setup menolak jalan bila struktur master tidak sesuai data mapping', () => {
    const world = createWorld();
    const ss = buildMaster(world);
    ss.getSheetByName('BAK').getRange(1, 1, 1, 1).setValues([['nomor_bak']]);
    assert.throws(() => world.ctx.setup(), /Header tab BAK tidak sesuai/);
  });

  test('TC-50 akun ROM tanpa wilayah tetap sah & tetap melihat semua cabang, tanpa peringatan', () => {
    const env = bootWorld();
    env.ok(env.api(env.accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    const u = env.ok(env.api(env.accounts.admin.token, 'adminData', {})).users.find((x) => x.email === 'rom@example.com');
    env.ok(env.api(env.accounts.admin.token, 'saveUser', { data: Object.assign({}, u, { wilayah: '' }) }));
    assert.equal(env.ok(env.api(env.accounts.rom.token, 'list', { module: 'KOMPLAIN' })).rows.length, 1);
    const boot = env.ok(env.api(env.accounts.rom.token, 'bootstrap', {}));
    assert.equal(boot.warnings.length, 0);
    assert.ok(boot.cabang.length >= 3);
  });
});

/* ================= 7. BACKUP & RESTORE ================= */
test.describe('7. Backup & restore', () => {
  test('TC-51 backup manual menyalin master & sistem ke folder backup', () => {
    const env = bootWorld();
    const b = env.ok(env.api(env.accounts.admin.token, 'backupNow', {}));
    assert.equal(b.status, 'Berhasil');
    const f = env.world.files.get(b.file_master_id);
    assert.deepEqual(f.parents, [env.world.props.get('BACKUP_FOLDER_ID')]);
    assert.ok(f.ss.getSheetByName('KOMPLAIN'));
  });

  test('TC-52 backup terjadwal + retensi: backup otomatis lebih tua dari retensi dipindah ke Trash', () => {
    const env = bootWorld();
    env.world.newExecution(); env.world.ctx.scheduledBackup();
    env.world.advance(31 * 86400000);
    env.world.newExecution(); env.world.ctx.scheduledBackup();
    env.reloginAll();
    const list = env.ok(env.api(env.accounts.admin.token, 'adminData', {})).backups;
    const auto = list.filter((b) => b.jenis === 'Otomatis');
    assert.equal(auto.length, 2);
    assert.match(auto[1].status, /Dihapus \(retensi 30 hari\)/);
    assert.equal(env.world.files.get(auto[1].file_master_id).trashed, true);
    assert.equal(auto[0].status, 'Berhasil');
  });

  test('TC-53 restore oleh Admin: konfirmasi wajib, backup pra-restore dibuat, data kembali, tercatat di audit', () => {
    const env = bootWorld();
    const { api, ok, accounts } = env;
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    const b = ok(api(accounts.admin.token, 'backupNow', {}));
    ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() }));
    assert.equal(ok(api(accounts.coo.token, 'list', { module: 'KOMPLAIN' })).rows.length, 2);
    assert.equal(err(api(accounts.admin.token, 'restore', { backupId: b.backup_id, confirm: 'ya' })).code, 'VALIDATION');
    const r = ok(api(accounts.admin.token, 'restore', { backupId: b.backup_id, confirm: b.backup_id }));
    assert.equal(r.summary.KOMPLAIN.sebelum, 2);
    assert.equal(r.summary.KOMPLAIN.sesudah, 1);
    assert.ok(r.pre_restore_backup);
    assert.equal(ok(api(accounts.coo.token, 'list', { module: 'KOMPLAIN' })).rows.length, 1);
    assert.ok(ok(api(accounts.coo.token, 'audit', { filter: {} })).find((a) => /^RESTORE dari/.test(a.aksi)));
    // nomor berikutnya tetap konsisten dengan data yang dipulihkan
    assert.equal(ok(api(accounts.bm.token, 'create', { module: 'KOMPLAIN', data: komplain() })).no_registrasi, 'KMP/202612/002');
  });

  test('TC-54 restore ditolak bila struktur backup tidak sesuai data mapping', () => {
    const env = bootWorld();
    const b = env.ok(env.api(env.accounts.admin.token, 'backupNow', {}));
    env.world.files.get(b.file_master_id).ss.getSheetByName('BAK').getRange(1, 2, 1, 1).setValues([['tgl']]);
    assert.equal(err(env.api(env.accounts.admin.token, 'restore', { backupId: b.backup_id, confirm: b.backup_id })).code, 'STRUCTURE');
  });
});
