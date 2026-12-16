'use strict';
/**
 * Uji UI end-to-end (Chromium + Playwright) terhadap frontend & backend asli.
 * Jalankan: npm run test:ui   (butuh Playwright + Chromium terpasang)
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { start } = require('./e2e-server');

const PORT = 8799;
const URL = 'http://localhost:' + PORT + '/';
const SHOTS = path.join(__dirname, '..', 'docs', 'screenshots');
let srv, env, browser;

test.before(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  ({ server: srv, env } = await start(PORT, (e) => {
    const k = (over) => Object.assign({ tanggal_lapor: '2026-12-10', kode_cabang: 'KRJ', nama_nasabah: 'Nasabah Uji', kategori: 'Komplain', uraian: 'Data uji otomatis', pic_email: 'bm.krj@example.com' }, over);
    e.ok(e.api(e.accounts.bm.token, 'create', { module: 'KOMPLAIN', data: k({ kategori: 'Klaim', nilai_klaim: 1250000 }) }));
    e.ok(e.api(e.accounts.bm.token, 'create', { module: 'KOMPLAIN', data: k({ tanggal_lapor: '2026-12-01' }) }));
    e.ok(e.api(e.accounts.coo.token, 'create', { module: 'BULETIN', data: { kategori: 'Pengumuman', judul: 'Contoh pengumuman uji', isi: 'Isi uji', status: 'Terbit', disematkan: 'TRUE' } }));
  }));
  browser = await chromium.launch();
});
test.after(async () => { await browser.close(); srv.close(); });

async function login(page, acc) {
  await page.goto(URL);
  await page.fill('#login-form input[name=email]', acc.email);
  await page.fill('#login-form input[name=password]', acc.password);
  await page.click('#login-form button[type=submit]');
  await page.waitForSelector('#app:not(.hidden) h1.page');
}

test('UI-01 halaman login sesuai spesifikasi (HP)', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto(URL);
  await page.waitForSelector('#login-page:not(.hidden)');
  assert.equal(await page.textContent('.login-card h1'), 'Welcome to My AEI');
  const bg = await page.$eval('.login-page', (el) => getComputedStyle(el).backgroundColor);
  assert.equal(bg, 'rgb(16, 43, 78)');
  const btn = await page.$eval('.login-card .btn', (el) => getComputedStyle(el).backgroundColor);
  assert.equal(btn, 'rgb(217, 188, 120)');
  const header = await page.$eval('#login-page .topbar', (el) => getComputedStyle(el).backgroundColor);
  assert.equal(header, 'rgb(255, 255, 255)');
  await page.screenshot({ path: path.join(SHOTS, '01-login-hp.png'), fullPage: true });
  await page.close();
});

test('UI-02 login salah menampilkan pesan; login COO membuka dashboard', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await page.goto(URL);
  await page.fill('#login-form input[name=email]', 'coo@example.com');
  await page.fill('#login-form input[name=password]', 'salahsalah1');
  await page.click('#login-form button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#login-error').textContent.length > 0);
  assert.equal(await page.textContent('#login-error'), 'Email atau password salah.');
  await login(page, env.accounts.coo);
  assert.equal(await page.textContent('h1.page'), 'Dashboard');
  await page.screenshot({ path: path.join(SHOTS, '02-dashboard-coo-hp.png'), fullPage: true });
  await page.click('#menu-btn');
  await page.waitForSelector('#drawer.open');
  const nav = await page.$$eval('#nav a .nl', (as) => as.map((a) => a.textContent));
  assert.ok(nav.includes('Audit Log') && !nav.includes('Administrasi'));
  await page.screenshot({ path: path.join(SHOTS, '03-menu-coo-hp.png') });
  await page.close();
});

test('UI-03 menu BM hanya berisi modul yang diizinkan', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login(page, env.accounts.bm);
  const nav = await page.$$eval('#nav a .nl', (as) => as.map((a) => a.textContent));
  assert.deepEqual(nav, ['Dashboard', 'Dokumen Legal', 'Komplain & Klaim', 'Registrasi BAK', 'Improvement', 'Papan Buletin', 'Laporan & Export', 'Ganti Password', 'Logout']);
  await page.close();
});

test('UI-04 BM input komplain lewat form; error validasi tampil per field; data tersimpan dengan nomor otomatis', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await login(page, env.accounts.bm);
  await page.evaluate(() => { location.hash = ''; });
  await page.click('#menu-btn');
  await page.click('[data-nav=KOMPLAIN]');
  await page.waitForSelector('#btn-add');
  await page.waitForSelector('.list-item');
  await page.screenshot({ path: path.join(SHOTS, '04-komplain-list-hp.png'), fullPage: true });
  await page.click('#btn-add');
  await page.waitForSelector('#rec-form');
  await page.selectOption('#rec-form select[name=kategori]', 'Klaim');
  await page.fill('#rec-form input[name=nama_nasabah]', 'Ibu Sari (uji)');
  await page.fill('#rec-form textarea[name=uraian]', 'Uji input dari UI');
  await page.selectOption('#rec-form select[name=pic_email]', 'bm.krj@example.com');
  await page.click('#rec-form button[type=submit]');
  await page.waitForFunction(() => document.querySelector('[data-err=nilai_klaim]').textContent.length > 0);
  await page.screenshot({ path: path.join(SHOTS, '05-form-validasi-hp.png'), fullPage: true });
  await page.fill('#rec-form input[name=nilai_klaim]', '750000');
  await page.click('#rec-form button[type=submit]');
  await page.waitForSelector('#rec-form', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('#toast').textContent.indexOf('KMP/202612/003') >= 0);
  await page.close();
});

test('UI-05 Admin: monitoring sync, administrasi, dan matriks hak akses tampil (desktop)', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await login(page, env.accounts.admin);
  await page.evaluate(() => { document.querySelector('[data-nav=monitoring]').click(); });
  await page.waitForSelector('text=Riwayat error');
  const statuses = await page.$$eval('table.t .badge', (b) => b.map((x) => x.textContent));
  assert.ok(statuses.filter((s) => s === 'Terhubung').length >= 10);
  await page.screenshot({ path: path.join(SHOTS, '06-monitoring-admin.png'), fullPage: false });
  await page.evaluate(() => { document.querySelector('[data-nav=admin]').click(); });
  await page.waitForSelector('[data-tab=matrix]');
  await page.click('[data-tab=matrix]');
  await page.waitForSelector('.matrix');
  await page.screenshot({ path: path.join(SHOTS, '07-matriks-akses.png'), fullPage: false });
  await page.close();
});

test('UI-06 laporan eksekutif tampil dengan waktu & sumber data', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await login(page, env.accounts.coo);
  await page.evaluate(() => { document.querySelector('[data-nav=laporan]').click(); });
  await page.waitForSelector('#rp');
  await page.selectOption('#rp select[name=period]', 'custom');
  await page.click('#rp button[type=submit]');
  await page.waitForSelector('#rp-out .card');
  const meta = await page.textContent('#rp-out .meta');
  assert.match(meta, /diambil .* WIB · sumber: https:\/\/docs\.google\.com/);
  await page.screenshot({ path: path.join(SHOTS, '08-laporan-eksekutif.png'), fullPage: false });
  await page.close();
});
