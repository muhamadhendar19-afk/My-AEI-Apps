/**
 * Membangun spreadsheet master tiruan dengan struktur PERSIS seperti "Master Database My AEI"
 * (10 tab, header, REF_LIST, SETTINGS, MASTER_CABANG sesuai isi spreadsheet asli per 16 Des 2026).
 * Data user/transaksi di bawah adalah DATA UJI untuk pengujian otomatis saja – tidak pernah ditulis ke spreadsheet asli.
 */
'use strict';
const { createWorld } = require('./gas-mock');

const REF_LIST = [
  ['JENIS_DOK', ['PP', 'SKD', 'SOP', 'IK', 'SE']],
  ['STATUS_DOK', ['Draft', 'Berlaku', 'Revisi', 'Dicabut']],
  ['STATUS_KOMPLAIN', ['Open', 'Proses', 'Selesai', 'Ditolak']],
  ['KATEGORI_KOMPLAIN', ['Komplain', 'Klaim']],
  ['APPROVAL_STATUS', ['Menunggu', 'Disetujui', 'Ditolak']],
  ['STATUS_BAK', ['Baru', 'Investigasi', 'Selesai']],
  ['STATUS_IMP', ['Diajukan', 'Ditinjau', 'Disetujui', 'Diterapkan', 'Ditolak']],
  ['KATEGORI_BULETIN', ['Pengumuman', 'Info', 'Kebijakan', 'Prestasi', 'Acara']],
  ['STATUS_BULETIN', ['Draft', 'Terbit', 'Arsip']],
  ['ROLE', ['ADMIN', 'COO', 'ROM', 'ROO', 'BM']],
  ['JENIS_BAK', ['Internal', 'Eksternal']],
  ['AREA_IMP', ['Cabang', 'Dept', 'AEI']]
];

const CABANG = [['HQ', 'Kantor Pusat'], ['KRJ', 'Kramat Jati'], ['MGD', 'Margonda Depok'], ['GNB', 'Gunung Batu Bogor'],
  ['PSLM', 'Pasar Lama Tangerang'], ['CLD', 'Ciledug'], ['CGR', 'Ceger']];

const SETTINGS = [['sync_interval_menit', 30], ['backup_jam', '01:00'], ['backup_retensi_hari', 30], ['sesi_idle_menit', 30], ['target_default_komplain_hari', 7]];

function buildMaster(world) {
  const { ctx } = world;
  const ss = world.addSpreadsheet('Master Database My AEI', '12lAHTS93z1-z4Xw8CLZhE1Bm5B7gFzhfgbAZFhU66qE');
  ss.sheets = [];
  Object.keys(ctx.MASTER_SCHEMA).forEach((tab) => {
    const sh = ss.insertSheet(tab);
    sh.getRange(1, 1, 1, ctx.MASTER_SCHEMA[tab].length).setValues([ctx.MASTER_SCHEMA[tab]]);
  });
  const ref = ss.getSheetByName('REF_LIST');
  REF_LIST.forEach(([list, vals]) => vals.forEach((v, i) => ref.appendRow([list, v, i + 1, true])));
  const set = ss.getSheetByName('SETTINGS');
  SETTINGS.forEach(([k, v]) => set.appendRow([k, v, 'nilai awal usulan']));
  const cab = ss.getSheetByName('MASTER_CABANG');
  CABANG.forEach(([k, n]) => cab.appendRow([k, n, '', '', '', '', '', '']));
  return ss;
}

/** Dunia uji lengkap: master + setup() + akun uji per role (password sudah diganti). */
function bootWorld(opts = {}) {
  const world = createWorld();
  const master = buildMaster(world);
  world.setEffectiveUser('owner@example.com');
  world.ctx.setup();
  const adminPw = /Password sementara: (\S+)/.exec(world.logs.join('\n'))[1];
  // google.script.run menserialisasi respons (JSON) – ditiru di sini.
  const api = (token, action, payload) => { world.newExecution(); return JSON.parse(JSON.stringify(world.ctx.api({ token, action, payload }))); };
  const ok = (r) => { if (!r.ok) throw new Error('API gagal: ' + r.code + ' ' + r.error); return r.data; };
  const login = (email, pw) => ok(api(null, 'login', { email, password: pw }));

  const adminTmp = login('owner@example.com', adminPw);
  ok(api(adminTmp.token, 'changePassword', { oldPassword: adminPw, newPassword: 'AdminKuat2026' }));
  const admin = login('owner@example.com', 'AdminKuat2026');

  const accounts = {};
  if (opts.withUsers !== false) {
    // Wilayah uji untuk ROM (hanya di dunia uji).
    ok(api(admin.token, 'saveCabang', { data: { kode_cabang: 'KRJ', nama_cabang: 'Kramat Jati', wilayah: 'Jakarta', status: 'Aktif' } }));
    ok(api(admin.token, 'saveCabang', { data: { kode_cabang: 'CGR', nama_cabang: 'Ceger', wilayah: 'Jakarta', status: 'Aktif' } }));
    ok(api(admin.token, 'saveCabang', { data: { kode_cabang: 'MGD', nama_cabang: 'Margonda Depok', wilayah: 'Depok', status: 'Aktif' } }));
    const defs = [
      ['coo', 'Uji COO', 'coo@example.com', 'COO', '', ''],
      ['rom', 'Uji ROM Jakarta', 'rom@example.com', 'ROM', 'Jakarta', ''],
      ['roo', 'Uji ROO', 'roo@example.com', 'ROO', '', 'KRJ,CGR'],
      ['bm', 'Uji BM KRJ', 'bm.krj@example.com', 'BM', '', 'KRJ'],
      ['bm2', 'Uji BM MGD', 'bm.mgd@example.com', 'BM', '', 'MGD']
    ];
    defs.forEach(([key, nama, email, role, wilayah, kode]) => {
      const r = ok(api(admin.token, 'saveUser', { data: { nama, email, role, wilayah, kode_cabang: kode, status: 'Aktif' } }));
      const t = login(email, r.tempPassword);
      ok(api(t.token, 'changePassword', { oldPassword: r.tempPassword, newPassword: 'Rahasia' + key.length + 'Xy9Zq' }));
      accounts[key] = { email, password: 'Rahasia' + key.length + 'Xy9Zq', token: login(email, 'Rahasia' + key.length + 'Xy9Zq').token };
    });
  }
  accounts.admin = { email: 'owner@example.com', password: 'AdminKuat2026', token: admin.token };
  /** Login ulang semua akun (dipakai setelah waktu uji dimajukan melewati batas sesi). */
  const reloginAll = () => Object.keys(accounts).forEach((k) => { accounts[k].token = login(accounts[k].email, accounts[k].password).token; });
  return { world, master, api, ok, login, accounts, reloginAll, adminTempPassword: adminPw };
}

module.exports = { buildMaster, bootWorld, REF_LIST, CABANG };
