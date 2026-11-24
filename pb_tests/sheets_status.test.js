// Test status sinkron Sheets: setSetting / saveSyncError / clearSyncError.
// Run: node pb_tests/sheets_status.test.js
const assert = require('assert');

global.__hooks = require('path').join(__dirname, '../pb_hooks');

const store = Object.create(null);
const saved = [];

global.Record = class Record {
  constructor(col) {
    this._col = col && col.name ? col.name : String(col || '');
    this._d = {};
  }
  set(k, v) { this._d[k] = v; }
  get(k) { return this._d[k]; }
  getString(k) {
    const v = this._d[k];
    return v === null || v === undefined ? '' : String(v);
  }
  collection() { return { name: this._col }; }
};

const app = {
  findCollectionByNameOrId(name) { return { name }; },
  findFirstRecordByFilter(col, filter) {
    const m = /kunci = "([^"]+)"/.exec(filter || '');
    const key = m && m[1];
    const rec = key ? store[key] : null;
    if (!rec) throw new Error('not found: ' + key);
    return rec;
  },
  save(r) {
    saved.push({ kunci: r.getString('kunci'), nilai: r.get('nilai') });
    store[r.getString('kunci')] = r;
  }
};

const sheets = require('../pb_hooks/lib/sheets.js');

(function () {
  const origLog = console.log;
  console.log = () => {};

  // setSetting: buat baru bila belum ada, lalu perbarui record yang sama.
  const first = sheets.setSetting(app, 'kunci_uji', 1);
  assert(first && first.id === undefined, 'record baru dibuat');
  assert.strictEqual(first.get('nilai'), 1);
  const firstRef = store['kunci_uji'];
  const second = sheets.setSetting(app, 'kunci_uji', 2);
  assert.strictEqual(second, firstRef, 'update harus memakai record yang ada');
  assert.strictEqual(second.get('nilai'), 2);

  // saveLastSync tetap kompatibel (angka ms).
  sheets.saveLastSync(app, 1700000000000);
  assert.strictEqual(store['sheets_last_sync'].get('nilai'), 1700000000000);

  // saveSyncError: objek { message, at }, whitespace dirapikan.
  const at = 1700000000123;
  sheets.saveSyncError(app, '  Webhook   menolak  \n (HTTP 502) ', at);
  const err = store['sheets_last_error'].get('nilai');
  assert.strictEqual(typeof err, 'object');
  assert.strictEqual(err.message, 'Webhook menolak (HTTP 502)');
  assert.strictEqual(err.at, at);
  assert.strictEqual(store['sheets_last_sync'].get('nilai'), 1700000000000, 'error tidak boleh menimpa last sync');

  // Pesan sangat panjang dipotong agar tidak memenuhi pengaturan.
  sheets.saveSyncError(app, 'x'.repeat(900), at);
  assert.strictEqual(store['sheets_last_error'].get('nilai').message.length, 500);

  // clearSyncError: kosong saat sinkron berhasil.
  sheets.clearSyncError(app);
  assert.strictEqual(store['sheets_last_error'].get('nilai'), '');

  // Kunci dengan tanda kutip tidak merusak filter.
  sheets.setSetting(app, 'kunci"aneh', 'aman');
  assert.strictEqual(store['kuncianeh'].get('nilai'), 'aman');

  console.log = origLog;
  assert(saved.length > 0);
  console.log('sheets_status.test.js OK');
})();
