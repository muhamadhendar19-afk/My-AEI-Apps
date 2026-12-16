/**
 * Tiruan (mock) layanan Google Apps Script untuk pengujian otomatis di Node.js.
 * Kode src/*.js dijalankan apa adanya di dalam vm context dengan layanan tiruan ini.
 * Meniru perilaku penting Google Sheets: teks tanggal/jam/angka/TRUE-FALSE otomatis dikonversi,
 * dan awalan apostrof (') menyimpan nilai sebagai teks.
 */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TZ_OFFSET_MS = 7 * 3600 * 1000; // Asia/Jakarta (tanpa DST)

function toSigned(buf) { return Array.from(buf).map((b) => (b > 127 ? b - 256 : b)); }
function toBuf(x) { return typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x.map((b) => (b + 256) % 256)); }

function parseLikeSheets(v) {
  if (typeof v !== 'string') return v;
  if (v.startsWith("'")) return v.slice(1);
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v))) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]) - TZ_OFFSET_MS);
  if ((m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(v))) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - TZ_OFFSET_MS);
  if ((m = /^(\d{2}):(\d{2})$/.exec(v))) return new Date(Date.UTC(1899, 11, 30, +m[1], +m[2]) - TZ_OFFSET_MS);
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v === 'TRUE') return true;
  if (v === 'FALSE') return false;
  return v;
}

function formatDate(d, tz, fmt) {
  const x = new Date(d.getTime() + TZ_OFFSET_MS);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return fmt.replace('yyyy', x.getUTCFullYear()).replace('MM', p(x.getUTCMonth() + 1)).replace('dd', p(x.getUTCDate()))
    .replace('HH', p(x.getUTCHours())).replace('mm', p(x.getUTCMinutes())).replace('ss', p(x.getUTCSeconds()));
}

class MockRange {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) {
        const v = (this.sheet.data[this.r - 1 + i] || [])[this.c - 1 + j];
        row.push(v === undefined ? '' : v instanceof Date ? new Date(v.getTime()) : v);
      }
      out.push(row);
    }
    return out;
  }
  getDisplayValues() { return this.getValues().map((r) => r.map((v) => (v instanceof Date ? formatDate(v, '', 'yyyy-MM-dd') : String(v)))); }
  setValues(vals) {
    if (vals.length !== this.nr || vals.some((r) => r.length !== this.nc)) throw new Error('The number of rows/columns in the data does not match the range.');
    vals.forEach((row, i) => row.forEach((v, j) => this.sheet.set(this.r + i, this.c + j, parseLikeSheets(v))));
    return this;
  }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.set(this.r + i, this.c + j, ''); return this; }
  setFontWeight() { return this; } setFontSize() { return this; } setFontColor() { return this; } setBackground() { return this; }
}

class MockSheet {
  constructor(name) { this.name = name; this.data = []; }
  set(r, c, v) { while (this.data.length < r) this.data.push([]); const row = this.data[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getLastRow() { for (let i = this.data.length; i > 0; i--) if (this.data[i - 1].some((v) => v !== '' && v !== null && v !== undefined)) return i; return 0; }
  getLastColumn() { let m = 0; this.data.forEach((r) => { for (let j = r.length; j > 0; j--) if (r[j - 1] !== '' && r[j - 1] !== undefined) { m = Math.max(m, j); break; } }); return m; }
  getRange(r, c, nr = 1, nc = 1) { if (r < 1 || c < 1 || nr < 1 || nc < 1) throw new Error('Range invalid'); return new MockRange(this, r, c, nr, nc); }
  appendRow(arr) { const r = this.getLastRow() + 1; arr.forEach((v, j) => this.set(r, j + 1, parseLikeSheets(v))); return this; }
  setFrozenRows() { return this; }
  clone() { const s = new MockSheet(this.name); s.data = this.data.map((r) => r.map((v) => (v instanceof Date ? new Date(v.getTime()) : v))); return s; }
}

function createWorld() {
  const files = new Map(); // id -> {kind, name, ss?, trashed, parents}
  let seq = 0;
  const newId = (p) => p + '_' + (++seq).toString().padStart(4, '0') + 'xxxxxxxxxxxxxxxxxxxx';
  const clock = { now: Date.UTC(2026, 11, 16, 3, 0, 0) }; // 2026-12-16 10:00 WIB
  const logs = [];
  const fetchLog = [];

  class MockSpreadsheet {
    constructor(id, name) { this.id = id; this.name = name; this.sheets = [new MockSheet('Sheet1')]; this.denied = false; }
    getId() { return this.id; }
    getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; }
    getName() { return this.name; }
    getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
    getSheets() { return this.sheets.slice(); }
    insertSheet(n) { const s = new MockSheet(n); this.sheets.push(s); return s; }
    setSpreadsheetTimeZone() {}
  }

  function addSpreadsheet(name, id) {
    id = id || newId('ss');
    const ss = new MockSpreadsheet(id, name);
    files.set(id, { kind: 'ss', name, ss, trashed: false, parents: [] });
    return ss;
  }

  function fileObj(id) {
    const f = files.get(id);
    if (!f) throw new Error('No item with the given ID could be found, or you do not have permission to access it.');
    return {
      getId: () => id,
      getName: () => f.name,
      setTrashed: (b) => { f.trashed = !!b; },
      isTrashed: () => f.trashed,
      getParents: () => { const ps = f.parents.slice(); return { hasNext: () => ps.length > 0, next: () => folderObj(ps.shift()) }; },
      moveTo: (folder) => { f.parents = [folder.getId()]; },
      makeCopy: (name, folder) => {
        if (f.kind !== 'ss') throw new Error('copy not supported');
        const nid = newId('ss');
        const c = new MockSpreadsheet(nid, name);
        c.sheets = f.ss.sheets.map((s) => s.clone());
        files.set(nid, { kind: 'ss', name, ss: c, trashed: false, parents: folder ? [folder.getId()] : [] });
        return fileObj(nid);
      }
    };
  }
  function folderObj(id) {
    const f = files.get(id);
    if (!f || f.kind !== 'folder') throw new Error('Folder not found');
    return { getId: () => id, getName: () => f.name };
  }

  const props = new Map();
  const cache = new Map();
  const triggers = [];
  let effectiveUser = 'owner@example.com';

  const globals = {
    console,
    Logger: { log: (m) => logs.push(String(m)) },
    SpreadsheetApp: {
      openById: (id) => {
        const f = files.get(id);
        if (!f || f.kind !== 'ss' || f.trashed) throw new Error('Requested entity was not found.');
        if (f.ss.denied) throw new Error('You do not have permission to access the requested document.');
        return f.ss;
      },
      create: (name) => addSpreadsheet(name),
      flush: () => {}
    },
    DriveApp: {
      getFileById: fileObj,
      getFolderById: folderObj,
      createFolder: (name) => { const id = newId('fd'); files.set(id, { kind: 'folder', name, trashed: false, parents: [] }); return folderObj(id); }
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (props.has(k) ? props.get(k) : null), setProperty: (k, v) => { props.set(k, String(v)); } }) },
    CacheService: {
      getScriptCache: () => ({
        put: (k, v, ttl) => cache.set(k, { v, exp: clock.now + (ttl || 600) * 1000 }),
        get: (k) => { const e = cache.get(k); if (!e || e.exp <= clock.now) return null; return e.v; },
        remove: (k) => cache.delete(k)
      })
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => effectiveUser }) },
    ScriptApp: {
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => { const i = triggers.indexOf(t); if (i >= 0) triggers.splice(i, 1); },
      newTrigger: (handler) => {
        const spec = { handler };
        const b = {
          timeBased: () => b,
          everyMinutes: (n) => { if ([1, 5, 10, 15, 30].indexOf(n) < 0) throw new Error('everyMinutes invalid: ' + n); spec.everyMinutes = n; return b; },
          everyHours: (n) => { if ([1, 2, 4, 6, 8, 12].indexOf(n) < 0) throw new Error('everyHours invalid: ' + n); spec.everyHours = n; return b; },
          everyDays: (n) => { spec.everyDays = n; return b; },
          atHour: (h) => { spec.atHour = h; return b; },
          inTimezone: (tz) => { spec.tz = tz; return b; },
          create: () => { const t = { getHandlerFunction: () => handler, spec }; triggers.push(t); return t; }
        };
        return b;
      },
      getOAuthToken: () => 'mock-oauth-token'
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        fetchLog.push({ url, opts });
        const m = /\/d\/([^/]+)\/export\?format=(\w+)/.exec(url);
        const body = Buffer.from('MOCK-' + (m ? m[2].toUpperCase() : 'X') + '-EXPORT');
        return { getResponseCode: () => 200, getBlob: () => ({ getBytes: () => toSigned(body) }) };
      }
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      formatDate,
      getUuid: () => crypto.randomUUID(),
      newBlob: (s) => ({ getBytes: () => toSigned(Buffer.from(String(s), 'utf8')), getDataAsString: () => String(s) }),
      base64Encode: (x) => toBuf(x).toString('base64'),
      base64Decode: (s) => toSigned(Buffer.from(s, 'base64')),
      computeHmacSha256Signature: (value, key) => toSigned(crypto.createHmac('sha256', toBuf(key)).update(toBuf(value)).digest()),
      computeDigest: (alg, s) => toSigned(crypto.createHash(alg).update(toBuf(s)).digest())
    },
    HtmlService: {
      XFrameOptionsMode: { DEFAULT: 'DEFAULT', ALLOWALL: 'ALLOWALL' },
      createHtmlOutputFromFile: (name) => ({ getContent: () => fs.readFileSync(path.join(__dirname, '..', 'src', name + '.html'), 'utf8') })
    }
  };

  const ctx = vm.createContext(globals);
  const srcDir = path.join(__dirname, '..', 'src');
  fs.readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort().forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(srcDir, f), 'utf8'), ctx, { filename: f });
  });
  // Waktu dikendalikan oleh pengujian.
  vm.runInContext('now_ = function () { return new Date(__clock.now); };', Object.assign(ctx, { __clock: clock }));

  return {
    ctx, files, clock, logs, props, cache, triggers, fetchLog, addSpreadsheet,
    setEffectiveUser: (e) => { effectiveUser = e; },
    /** Mulai "eksekusi" baru (Apps Script: variabel global direset tiap request). */
    newExecution: () => { vm.runInContext('getSettings_._cache = null; masterSs_._ss = null; systemSs_._ss = null;', ctx); },
    advance: (ms) => { clock.now += ms; }
  };
}

module.exports = { createWorld, parseLikeSheets, formatDate };
