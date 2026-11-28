// Tugas berpasangan: teknisi utama + satu teknisi pendamping.
// Run: node pb_tests/task_partner.test.js
const assert = require('assert');

global.BadRequestError = class BadRequestError extends Error {};

const tp = require('../pb_hooks/lib/task_partner.js');
const gangguan = require('../pb_hooks/lib/gangguan.js');
const sheets = require('../pb_hooks/lib/sheets.js');
const authAccess = require('../pb_hooks/lib/auth_access.js');

function rec(id, data, col) {
  const d = Object.assign({}, data || {});
  let original = null;
  return {
    id,
    getString(k) { return d[k] === null || d[k] === undefined ? '' : String(d[k]); },
    getBool(k) { return !!d[k]; },
    getFloat(k) { return Number(d[k] || 0); },
    collection() { return { name: col || 'layanan_gangguan' }; },
    original() { return original; },
    setOriginal(r) { original = r; return this; }
  };
}

(function () {
  assert.strictEqual(tp.primaryField('perbaikan'), 'teknisi');
  assert.strictEqual(tp.primaryField('pemasangan'), 'ditugaskan_ke');
  assert.strictEqual(tp.partnerField(), 'teknisi_pendamping');

  const task = rec('r1', { teknisi: 'u1', teknisi_pendamping: 'u2' }, 'perbaikan');
  assert.deepStrictEqual(tp.personIds(task, 'perbaikan'), ['u1', 'u2']);
  assert.strictEqual(tp.isParticipant(task, 'perbaikan', 'u2'), true);
  assert.strictEqual(tp.isParticipant(task, 'perbaikan', 'u3'), false);
  // Duplikat id tidak dihitung dua kali.
  assert.deepStrictEqual(tp.personIds(rec('r2', { teknisi: 'u1', teknisi_pendamping: 'u1' }, 'perbaikan'), 'perbaikan'), ['u1']);
  assert.deepStrictEqual(tp.personIds(rec('g1', { ditugaskan_ke: 'u4' }), 'layanan_gangguan'), ['u4']);

  // Validasi partner: teknisi aktif, bukan admin, bukan utama.
  const users = [
    rec('u1', { role: 'teknisi', aktif: true }),
    rec('u2', { role: 'teknisi', aktif: true }),
    rec('u3', { role: 'admin', aktif: true }),
    rec('u4', { role: 'teknisi', aktif: false })
  ];
  const app = {
    findRecordById(name, id) { return (name === 'users' ? users : []).find(u => u.id === id) || null; }
  };
  tp.validatePartner(app, task, 'perbaikan'); // u2 valid
  assert.throws(() => tp.validatePartner(app, rec('x', { teknisi: 'u1', teknisi_pendamping: 'u1' }, 'perbaikan'), 'perbaikan'), /sama dengan teknisi utama/);
  assert.throws(() => tp.validatePartner(app, rec('x', { teknisi: 'u1', teknisi_pendamping: 'u3' }, 'perbaikan'), 'perbaikan'), /berrole teknisi/);
  assert.throws(() => tp.validatePartner(app, rec('x', { teknisi: 'u1', teknisi_pendamping: 'u4' }, 'perbaikan'), 'perbaikan'), /nonaktif/);
  assert.throws(() => tp.validatePartner(app, rec('x', { teknisi: 'u1', teknisi_pendamping: 'unknown' }, 'perbaikan'), 'perbaikan'), /tidak valid/);
  tp.validatePartner(app, rec('x', { teknisi: 'u1', teknisi_pendamping: '' }, 'perbaikan'), 'perbaikan'); // opsional

  // Filter mencakup kedua peran.
  const f = tp.taskFilter('perbaikan', 'u2');
  assert(f.includes('teknisi = "u2"') && f.includes('teknisi_pendamping = "u2"') && f.includes('diarsipkan = false'));

  // Absen otomatis untuk keduanya; admin yang memproses juga memicu.
  const authTeknisi = { id: 'u1', getString: k => k === 'role' ? 'teknisi' : '' };
  const authAdmin = { id: 'a1', getString: k => k === 'role' ? 'admin' : '' };
  const authLain = { id: 'u9', getString: k => k === 'role' ? 'teknisi' : '' };
  assert.deepStrictEqual(tp.absenTargets(task, 'perbaikan', authTeknisi), ['u1', 'u2']);
  assert.deepStrictEqual(tp.absenTargets(task, 'perbaikan', authAdmin), ['u1', 'u2']);
  assert.deepStrictEqual(tp.absenTargets(task, 'perbaikan', authLain), []);
  // after-update-success tidak punya auth => tetap absen untuk utama + partner.
  assert.deepStrictEqual(tp.absenTargets(task, 'perbaikan', null), ['u1', 'u2']);

  // Perbaikan otomatis dari gangguan mewarisi partner.
  const g = rec('g1', { pelanggan: 'p1', keluhan: 'Putus', ditugaskan_ke: 'u1', teknisi_pendamping: 'u2' });
  assert.strictEqual(gangguan.perbaikanData(g, 'u1').teknisi_pendamping, 'u2');

  // Sheets menyertakan kolom partner pada tiga modul tugas.
  const source = {
    users: [rec('u1', { nama: 'Andi' }), rec('u2', { nama: 'Budi' })],
    pelanggan: [rec('p1', { nama: 'Pelanggan' })],
    layanan_gangguan: [rec('g1', { pelanggan: 'p1', keluhan: 'Putus', status: 'Baru', ditugaskan_ke: 'u1', teknisi_pendamping: 'u2' })],
    perbaikan: [rec('r1', { pelanggan: 'p1', gangguan: 'g1', tanggal: '2026-11-18', teknisi: 'u1', teknisi_pendamping: 'u2', tindakan: 'Perbaikan', status: 'Selesai' })],
    pemasangan: [rec('m1', { pelanggan: 'p1', tanggal: '2026-11-18', status: 'Selesai', ditugaskan_ke: 'u1', teknisi_pendamping: 'u2' })]
  };
  const mock = {
    findRecordsByFilter(name) { return source[name] || []; },
    findRecordById(name, id) { return (source[name] || []).find(r => r.id === id) || null; }
  };
  const origLog = console.log;
  console.log = () => {};
  const mods = sheets.collectModules(mock);
  console.log = origLog;
  for (const nama of ['layanan_gangguan', 'perbaikan', 'pemasangan']) {
    const m = mods.find(x => x.nama === nama);
    const idx = m.headers.indexOf('teknisi_pendamping');
    assert(idx !== -1, nama + ' harus punya kolom teknisi_pendamping');
    assert.strictEqual(m.rows[0][idx], 'Budi', nama + ' nilai partner salah');
  }

  // Hak akses: superuser tidak punya field aktif dan tetap dianggap admin.
  const su = { id: 's1', getString: k => '', getBool: () => false, collection: () => ({ name: '_superusers' }) };
  const userAdmin = { id: 'a1', getString: k => k === 'role' ? 'admin' : '', getBool: k => k === 'aktif' ? false : false, collection: () => ({ name: 'users' }) };
  const userNonaktif = { id: 'u9', getString: () => '', getBool: k => k === 'aktif' ? false : false, collection: () => ({ name: 'users' }) };
  assert.strictEqual(authAccess.authNonaktif(su), false);
  assert.strictEqual(authAccess.isAdminAuth(su), true);
  assert.strictEqual(authAccess.authNonaktif(userAdmin), true);
  assert.strictEqual(authAccess.authNonaktif(userNonaktif), true);
  assert.strictEqual(authAccess.isAdminAuth(userNonaktif), false);

  console.log('task_partner.test.js OK');
})();
