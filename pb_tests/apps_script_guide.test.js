// Panduan instalasi memuat kode Apps Script lengkap dan tombol salin.
// Run: node pb_tests/apps_script_guide.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const baca = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const sumber = baca('docs/apps-script-sheets.gs').replace(/\r\n/g, '\n').replace(/\n+$/, '');
const generated = baca('pb_public/js/apps-script-sheets.js');
const appJs = baca('pb_public/js/app.js');
const indexHtml = baca('pb_public/index.html');

(function () {
  const sandbox = { window: {} };
  vm.runInNewContext(generated, sandbox);
  assert.strictEqual(sandbox.window.MALAHOTSPOT_APPS_SCRIPT, sumber);
  assert(sumber.includes('SCRIPT_VERSION = 2'));
  assert(sumber.includes('function doPost(e)'));
  assert(sumber.includes('function doGet()'));

  assert(appJs.includes('window.MALAHOTSPOT_APPS_SCRIPT'));
  assert(appJs.includes('id="salinAppsScript"'));
  assert(appJs.includes("'kodeAppsScript'"));
  assert(appJs.includes('async function salinTeks'));
  assert(appJs.includes('salinApps.onclick=async()=>'));
  assert(appJs.includes('hapus isi <code>Code.gs</code>'));
  assert(appJs.includes('Tidak perlu membuka file lain'));

  assert(/\/js\/apps-script-sheets\.js\?v=\d+/.test(indexHtml));
  assert(/\/js\/rekap\.js\?v=\d+/.test(indexHtml));
  assert(/\/js\/app\.js\?v=\d+/.test(indexHtml));
  console.log('apps_script_guide.test.js OK');
})();
