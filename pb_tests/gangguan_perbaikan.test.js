// Alur gangguan -> diambil teknisi -> otomatis Perbaikan.
// Run: node pb_tests/gangguan_perbaikan.test.js
const assert = require('assert');
const path = require('path');

global.__hooks = path.join(__dirname, '../pb_hooks');

function rec(id, data, col) {
  const d = Object.assign({}, data || {});
  let original = null;
  return {
    id,
    getString(k) { return d[k] === null || d[k] === undefined ? '' : String(d[k]); },
    getBool(k) { return !!d[k]; },
    get(k) { return d[k]; },
    set(k, v) { d[k] = v; },
    collection() { return { name: col || 'layanan_gangguan' }; },
    original() { return original; },
    setOriginal(r) { original = r; return this; }
  };
}

const g = require('../pb_hooks/lib/gangguan.js');

(function () {
  // --- helper murni ---
  assert(/^\d{4}-\d{2}-\d{2}$/.test(g.witaToday()));
  const gangguan = rec('g1', { pelanggan: 'p1', keluhan: 'Internet putus', ditugaskan_ke: 'u1' });
  assert.deepStrictEqual(g.perbaikanData(gangguan, 'u1'), {
    gangguan: 'g1',
    pelanggan: 'p1',
    tanggal: g.witaToday(),
    teknisi: 'u1',
    teknisi_pendamping: '',
    tindakan: 'Tindak lanjut gangguan: Internet putus',
    status: 'Diproses'
  });
  assert.strictEqual(g.shouldAutoCreate(rec('x', {}), rec('y', { ditugaskan_ke: 'u1' })), true);
  assert.strictEqual(g.shouldAutoCreate(rec('x', { ditugaskan_ke: 'u2' }), rec('y', { ditugaskan_ke: 'u1' })), false);
  assert.strictEqual(g.shouldAutoCreate(rec('x', {}), rec('y', {})), false);
  assert.strictEqual(g.shouldAutoCreate(rec('x', {}), rec('y', { ditugaskan_ke: 'u1', diarsipkan: true })), false);

  const existing = rec('p1', {}, 'perbaikan');
  const app = {
    findRecordsByFilter(col, filter) {
      assert.strictEqual(col, 'perbaikan');
      assert(filter.includes('gangguan = "g1"') && filter.includes('diarsipkan = false'));
      return app._perbaikan;
    },
    findCollectionByNameOrId(name) { return { name }; },
    findRecordById(col, id) { return id === 'g1' ? app._gangguan : null; },
    save(r) {
      const name = r.collection ? r.collection().name : 'perbaikan';
      if (!r.id) r.id = (name === 'perbaikan' ? 'p' : 'g') + (++app._seq);
      if (name === 'perbaikan') app._perbaikan.push(r);
    },
    _perbaikan: [],
    _gangguan: null,
    _seq: 0
  };
  assert.strictEqual(g.findActivePerbaikan(app, 'g1'), null);
  app._perbaikan.push(existing);
  assert.strictEqual(g.findActivePerbaikan(app, 'g1').id, 'p1');

  // --- wiring hook & endpoint ---
  const handlers = {};
  global.routerAdd = (method, route, fn) => { handlers[method + ' ' + route] = fn; };
  global.onRecordAfterUpdateSuccess = fn => { handlers.afterUpdate = fn; };
  global.Record = class Record {
    constructor(col) { this._col = col || { name: 'perbaikan' }; this._d = {}; this.id = ''; }
    set(k, v) { this._d[k] = v; }
    getString(k) { return this._d[k] === null || this._d[k] === undefined ? '' : String(this._d[k]); }
    collection() { return this._col; }
  };
  require('../pb_hooks/gangguan_ambil.pb.js');
  const ambil = handlers['POST /api/gangguan/{id}/ambil'];
  assert.strictEqual(typeof ambil, 'function');
  assert.strictEqual(typeof handlers.afterUpdate, 'function');

  const auth = (role, id) => ({ getString: k => k === 'role' ? role : '', id });
  const event = (a, id) => ({
    auth: a,
    app,
    request: { pathValue: () => id || 'g1' },
    json(status, body) { return { status, body }; }
  });

  assert.strictEqual(ambil(event(null, 'g1')).status, 401);
  assert.strictEqual(ambil(event(auth('admin', 'u9'), 'g1')).status, 403);

  // Gangguan belum diambil: endpoint menugaskan & mengubah status.
  app._perbaikan = [];
  const source = rec('g1', { pelanggan: 'p1', keluhan: 'Internet putus', status: 'Baru' });
  app._gangguan = source;
  let res = ambil(event(auth('teknisi', 'u1'), 'g1'));
  assert.strictEqual(res.status, 200);
  assert.strictEqual(source.getString('ditugaskan_ke'), 'u1');
  assert.strictEqual(source.getString('status'), 'Ditindaklanjuti');

  // Hook after-update membuat Perbaikan ketika penugasan berubah.
  const savedSource = source.setOriginal(rec('g1', { status: 'Baru' }));
  let nexts = 0;
  handlers.afterUpdate({ record: savedSource, app, next() { nexts++; } });
  assert.strictEqual(nexts, 1);
  assert.strictEqual(app._perbaikan.length, 1, 'satu Perbaikan dibuat otomatis');
  const created = app._perbaikan[0];
  assert.strictEqual(created.getString('gangguan'), 'g1');
  assert.strictEqual(created.getString('teknisi'), 'u1');
  assert.strictEqual(created.getString('status'), 'Diproses');
  assert.strictEqual(created.getString('pelanggan'), 'p1');

  // Klik ulang: idempoten, tidak membuat Perbaikan kedua.
  res = ambil(event(auth('teknisi', 'u1'), 'g1'));
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.perbaikan, created.id);
  handlers.afterUpdate({ record: savedSource, app, next() {} });
  assert.strictEqual(app._perbaikan.length, 1);

  // Teknisi lain tidak boleh mengambil yang sudah dipegang.
  res = ambil(event(auth('teknisi', 'u2'), 'g1'));
  assert.strictEqual(res.status, 400);
  assert(/sudah diambil/.test(res.body.message));

  console.log('gangguan_perbaikan.test.js OK');
})();
