/**
 * Server uji UI: merender src/Index.html seperti HtmlService (include_), dan meneruskan
 * google.script.run.api(...) ke backend asli yang berjalan di atas layanan Google tiruan.
 * HANYA untuk pengujian lokal – data di sini data uji, bukan data produksi.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { bootWorld } = require('./fixtures');

function renderIndex() {
  const read = (n) => fs.readFileSync(path.join(__dirname, '..', 'src', n + '.html'), 'utf8');
  const expand = (html) => html.replace(/<\?!=\s*include_\('(\w+)'\);?\s*\?>/g, (_, n) => expand(read(n)));
  const shim = `<script>
  window.google = { script: { run: (function () {
    function R(s, f) { this.s = s; this.f = f; }
    R.prototype.withSuccessHandler = function (fn) { return new R(fn, this.f); };
    R.prototype.withFailureHandler = function (fn) { return new R(this.s, fn); };
    R.prototype.api = function (req) { var s = this.s, f = this.f;
      fetch('/api', { method: 'POST', body: JSON.stringify(req) }).then(function (r) { return r.json(); })
        .then(function (d) { s && s(d); }).catch(function (e) { f && f(e); }); };
    return new R(null, null); })() } };
  </script>`;
  return expand(read('Index')).replace('<script>', shim + '<script>');
}

function start(port, seedFn) {
  const env = bootWorld();
  if (seedFn) seedFn(env);
  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/api') {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        const r = JSON.parse(body);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(env.api(r.token, r.action, r.payload)));
      });
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(renderIndex());
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, env })));
}

module.exports = { start, renderIndex };

if (require.main === module) {
  start(Number(process.env.PORT) || 8787).then(({ env }) => {
    console.log('Server uji di http://localhost:' + (process.env.PORT || 8787));
    Object.keys(env.accounts).forEach((k) => console.log(k, env.accounts[k].email, env.accounts[k].password));
  });
}
