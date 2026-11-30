// Logika absen_hadir: tanggal WITA, duplikat per hari, format ekspor Sheets.
// Run: node pb_tests/absen_logic.test.js
const assert = require('assert');

global.BadRequestError = class BadRequestError extends Error {
  constructor(message) { super(message); this.name = 'BadRequestError'; }
};

const absen = require('../pb_hooks/lib/absen.js');

function rec(id, data, original) {
  const d = data || {};
  return {
    id,
    getString(k) { return d[k] === null || d[k] === undefined ? '' : String(d[k]); },
    getBool(k) { return !!d[k]; },
    original() { return original || rec(id, {}); }
  };
}

(function () {
  // --- konversi WITA ---
  assert.deepStrictEqual(
    [absen.witaDateValue('2026-11-19 00:00:00.000Z'), absen.witaTimeValue('2026-11-19 00:00:00.000Z')],
    ['2026-11-19', '08:00'],
    'tanggal date-only PocketBase dibaca sebagai 08:00 WITA'
  );
  assert.strictEqual(absen.witaDateValue('2026-11-18T16:00:00.000Z'), '2026-11-19');
  assert.strictEqual(absen.witaTimeValue('2026-11-19T05:18:33.912Z'), '13:18');
  assert.strictEqual(absen.witaTimeValue(''), '');
  assert.strictEqual(absen.witaParts('bukan-tanggal'), null);
  assert.strictEqual(absen.shiftDay('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(absen.shiftDay('2026-03-01', -1), '2026-02-28');

  const incoming = rec('baru', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z' });
  assert.strictEqual(absen.absenDayOf(incoming), '2026-11-19');
  assert.strictEqual(absen.absenDayOf(rec('x', { dibuat_pada: '2026-11-18T17:00:00Z' })), '2026-11-19');

  // --- deteksi duplikat ---
  const entries = [
    rec('a2', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z' }),
    rec('a3', { teknisi: 'u1', tanggal: '2026-11-20 00:00:00.000Z' }),
    rec('a4', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', diarsipkan: true }),
    rec('a5', { teknisi: 'u2', tanggal: '2026-11-19 00:00:00.000Z' }),
    // timestamp UTC di hari sebelumnya tetap hari yang sama di WITA
    rec('a6', { teknisi: 'u1', tanggal: '2026-11-18T20:00:00.000Z' }),
    // sesi Siang tidak boleh menimpa sesi Pagi
    rec('a7', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', jam_masuk: '2026-11-19T05:00:00.000Z' })
  ];
  let lastFilter = '';
  const app = {
    findRecordsByFilter(col, filter) {
      assert.strictEqual(col, 'absen_hadir');
      lastFilter = filter;
      const uid = /teknisi = "([^"]+)"/.exec(filter)[1];
      return entries.filter(r => r.getString('teknisi') === uid);
    }
  };
  const dup = absen.findDuplicate(app, incoming, '');
  assert.strictEqual(dup.id, 'a2');
  assert(lastFilter.includes('2026-11-18 00:00:00') && lastFilter.includes('2026-11-20 23:59:59'),
    'filter memakai jendela 3 hari');
  assert(lastFilter.includes('diarsipkan = false'), 'arsip tidak ikut');

  // Hanya calon lain (bukan a2) yang dihitung sebagai duplikat.
  const a6First = Object.assign({}, app, {
    findRecordsByFilter(col, filter) { return app.findRecordsByFilter(col, filter).filter(r => r.id !== 'a2'); }
  });
  assert.strictEqual(absen.findDuplicate(a6First, incoming, '').id, 'a6');
  assert.strictEqual(absen.findDuplicate(a6First, incoming, 'a6'), null, 'excludeId mengizinkan update diri sendiri');
  assert.strictEqual(absen.findDuplicate(app, rec('b', { teknisi: 'u3', tanggal: '2026-11-19' }), ''), null);

  // --- dua sesi per hari (Pagi/Siang) ---
  assert.strictEqual(absen.sesiOfTime('08:12', '12:00'), 'Pagi');
  assert.strictEqual(absen.sesiOfTime('12:00', '12:00'), 'Siang');
  assert.strictEqual(absen.sesiOfTime('12:30', '13:00'), 'Pagi');
  assert.strictEqual(absen.batasSiang(app), '12:00', 'tanpa pengaturan pakai default 12:00');
  const appBatas = Object.assign({}, app, {
    findFirstRecordByFilter(col, filter) {
      assert.strictEqual(col, 'pengaturan');
      return { get(k) { return k === 'nilai' ? '13:00' : ''; } };
    }
  });
  assert.strictEqual(absen.batasSiang(appBatas), '13:00');
  // JSVM membaca field JSON sebagai pembungkus json.RawMessage.
  const appBatasJson = Object.assign({}, app, {
    findFirstRecordByFilter() {
      return { get() { return { value() { return '"13:00"'; } }; } };
    }
  });
  assert.strictEqual(absen.batasSiang(appBatasJson), '13:00',
    'nilai JSON dari JSVM harus dibuka dulu');
  const pagi = rec('pagi', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', jam_masuk: '2026-11-19T01:00:00.000Z' });
  const siang = rec('siang', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', jam_masuk: '2026-11-19T05:30:00.000Z' });
  assert.strictEqual(absen.sesiOf(pagi, '12:00'), 'Pagi');
  assert.strictEqual(absen.sesiOf(siang, '12:00'), 'Siang');
  const appSesi = Object.assign({}, app, {
    findRecordsByFilter(col, filter) { return [pagi, siang]; }
  });
  const pagiBaru = rec('pagi-baru', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', jam_masuk: '2026-11-19T02:00:00.000Z' });
  const siangBaru = rec('siang-baru', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', jam_masuk: '2026-11-19T06:00:00.000Z' });
  assert.strictEqual(absen.findDuplicate(appSesi, pagiBaru, ''), pagi);
  assert.strictEqual(absen.findDuplicate(appSesi, siangBaru, ''), siang);
  assert.strictEqual(absen.findDuplicate(appSesi, pagiBaru, 'pagi'), null, 'update absen Pagi yang sama diperbolehkan');
  const appOnlySiang = Object.assign({}, app, {
    findRecordsByFilter() { return [siang]; }
  });
  const appOnlyPagi = Object.assign({}, app, {
    findRecordsByFilter() { return [pagi]; }
  });
  assert.strictEqual(absen.findDuplicate(appOnlySiang, pagiBaru, ''), null,
    'Pagi baru tidak bentrok dengan Siang');
  assert.strictEqual(absen.findDuplicate(appOnlyPagi, siangBaru, ''), null,
    'Siang baru tidak bentrok dengan Pagi');

  // --- validasi ---
  assert.throws(() => absen.validateAbsenUnique(app, incoming, ''), err => {
    assert(err instanceof BadRequestError);
    assert(err.message.includes('2026-11-19') && /sudah ada/.test(err.message));
    return true;
  });
  assert.strictEqual(absen.validateAbsenUnique(a6First, incoming, 'a6'), null,
    'update pada absen yang sama tidak ditolak');
  assert.strictEqual(absen.validateAbsenUnique(app, rec('arsip', {
    teknisi: 'u1', tanggal: '2026-11-19', diarsipkan: true
  }), ''), null, 'absen terarsip tidak divalidasi');

  // --- update hanya perlu dicek bila teknisi/hari/status arsip berubah ---
  const same = rec('a2', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', alasan: 'ubah' },
    rec('a2', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z' }));
  assert.strictEqual(absen.needsDuplicateCheck(same), false);
  assert.strictEqual(absen.needsDuplicateCheck(rec('b', { teknisi: 'u2' }, same)), true);
  assert.strictEqual(absen.needsDuplicateCheck(rec('b', { teknisi: 'u1', tanggal: '2026-11-20' }, same)), true);
  assert.strictEqual(absen.needsDuplicateCheck(incoming), true);

  // --- ekspor Sheets: header lama tetap, nilai tanggal/jam dirapikan ---
  const sheets = require('../pb_hooks/lib/sheets.js');
  assert.strictEqual(sheets.witaDateOnly('2026-11-19 00:00:00.000Z'), '2026-11-19');
  assert.strictEqual(sheets.witaTimeOnly('2026-11-19T05:18:33.912Z'), '13:18');

  const users = [rec('u1', { nama: 'irwan' })];
  const absenRec = rec('s516', {
    teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', jam_masuk: '2026-11-19T05:18:33.912Z',
    keterangan: 'Hadir', metode: 'QR', alasan: '', dicatat_oleh: 'u1'
  });
  const sheetApp = {
    findRecordsByFilter(name) { return name === 'absen_hadir' ? [absenRec] : []; },
    findRecordById(name, id) { return (name === 'users' ? users : []).find(r => r.id === id); }
  };
  const mod = sheets.collectModule(sheetApp, 'absen_hadir',
    ['teknisi', 'tanggal', 'jam_masuk', 'keterangan', 'metode', 'alasan', 'dicatat_oleh'],
    r => [sheets.nameOf(sheetApp, 'users', r.getString('teknisi')),
      sheets.witaDateOnly(r.getString('tanggal')), sheets.witaTimeOnly(r.getString('jam_masuk')),
      r.getString('keterangan'), r.getString('metode'), r.getString('alasan'),
      sheets.nameOf(sheetApp, 'users', r.getString('dicatat_oleh'))]
  );
  assert.deepStrictEqual(mod.headers,
    ['teknisi', 'tanggal', 'jam_masuk', 'keterangan', 'metode', 'alasan', 'dicatat_oleh', 'id']);
  assert.deepStrictEqual(mod.rows[0], ['irwan', '2026-11-19', '13:18', 'Hadir', 'QR', '', 'irwan', 's516']);

  const all = sheets.collectModules(sheetApp);
  const exported = all.find(m => m.koleksi === 'absen_hadir');
  assert.deepStrictEqual(exported.headers, mod.headers);
  assert.deepStrictEqual(exported.rows[0], mod.rows[0]);

  // --- wiring hook: create/update memblokir duplikat, modul lain lewat ---
  const handlers = {};
  global.__hooks = require('path').join(__dirname, '../pb_hooks');
  global.onRecordCreateRequest = fn => { handlers.create = fn; };
  global.onRecordUpdateRequest = fn => { handlers.update = fn; };
  require('../pb_hooks/absen_unique.pb.js');
  assert.strictEqual(typeof handlers.create, 'function');
  assert.strictEqual(typeof handlers.update, 'function');

  const makeEvent = (record, collection) => {
    let nexts = 0;
    return {
      app,
      record,
      collection,
      next() { nexts++; },
      nextCount() { return nexts; }
    };
  };
  const other = makeEvent(rec('x', {}), { name: 'pelanggan' });
  handlers.create(other);
  assert.strictEqual(other.nextCount(), 1, 'modul lain tidak diblokir');

  const createEvt = makeEvent(incoming, { name: 'absen_hadir' });
  assert.throws(() => handlers.create(createEvt), err => err instanceof BadRequestError);
  assert.strictEqual(createEvt.nextCount(), 0, 'duplikat tidak boleh lanjut');

  const safeIncoming = rec('baru2', { teknisi: 'u3', tanggal: '2026-11-19' });
  const safeEvt = makeEvent(safeIncoming, { name: 'absen_hadir' });
  handlers.create(safeEvt);
  assert.strictEqual(safeEvt.nextCount(), 1);

  const edited = rec('a2', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z', alasan: 'xxx' },
    rec('a2', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z' }));
  const editEvt = makeEvent(edited, { name: 'absen_hadir' });
  handlers.update(editEvt);
  assert.strictEqual(editEvt.nextCount(), 1, 'edit alasan tidak diblokir');
  const moved = rec('a2', { teknisi: 'u1', tanggal: '2026-11-19 00:00:00.000Z' },
    rec('a2', { teknisi: 'u1', tanggal: '2026-11-18' }));
  assert.throws(() => handlers.update(makeEvent(moved, { name: 'absen_hadir' })),
    err => err instanceof BadRequestError);

  console.log('absen_logic.test.js OK');
})();
