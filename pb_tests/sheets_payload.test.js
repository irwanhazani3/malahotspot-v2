// Test payload Sheets: semua baris membawa id dan modul kosong tidak dikirim.
// Run: node pb_tests/sheets_payload.test.js
const assert = require('assert');
const sheets = require('../pb_hooks/lib/sheets.js');

function rec(id, data) {
  return {
    id,
    getString(k) {
      return data[k] === null || data[k] === undefined ? '' : String(data[k]);
    },
    getFloat(k) {
      return Number(data[k] || 0);
    },
    getBool(k) {
      return !!data[k];
    }
  };
}

const sekarang = new Date(Date.now() + 8 * 3600 * 1000);
const bulan = String(sekarang.getUTCMonth() + 1).padStart(2, '0');
const tahun = sekarang.getUTCFullYear();
const tanggalAbsen = `${tahun}-${bulan}-05`;

const data = {
  users: [rec('u1', { nama: 'Admin', role: 'admin', aktif: true }), rec('u2', { nama: 'Teknisi Budi', role: 'teknisi', aktif: true })],
  pelanggan: [rec('p1', {
    nama: 'Budi', nowa: '0812', sn_perangkat: 'SN1', koneksi: 'Koneksi',
    vlan: '10', teknisi: 'u1', keterangan_lokasi: 'Lokasi', link_maps: 'https://maps'
  })],
  layanan_gangguan: [rec('g1', { pelanggan: 'p1', keluhan: 'Internet putus', status: 'Baru', ditugaskan_ke: 'u1' })],
  absen_hadir: [rec('a1', { teknisi: 'u2', tanggal: tanggalAbsen, jam_masuk: tanggalAbsen + ' 08:12:00', keterangan: 'Hadir', metode: 'Tugas', alasan: '', dicatat_oleh: 'u1' })],
  perbaikan: [rec('r1', { pelanggan: 'p1', gangguan: 'g1', tanggal: '2026-11-18', teknisi: 'u1', tindakan: 'Perbaikan', status: 'Selesai' })],
  inventaris_perangkat: [rec('d1', { nama: 'Router', tipe: 'ZTE', sn_serial: 'SN2', kondisi: 'Baik', lokasi_pemegang: 'Gudang', keterangan: '' })],
  inventaris_non_perangkat: [rec('b1', { nama_barang: 'Kabel', satuan: 'meter', stok: 10, stok_minimum: 2, keterangan: '' })],
  pemasangan: [rec('m1', { pelanggan: 'p1', tanggal: '2026-11-18', status: 'Selesai', ditugaskan_ke: 'u1' })],
  mutasi_inventaris: [rec('t1', { barang: 'b1', jenis: 'Pengadaan', jumlah: 5, stok_sebelum: 5, stok_sesudah: 10, tanggal: '2026-11-18', referensi_modul: '', referensi_id: '', keterangan: '', dicatat_oleh: 'u1' })]
};

function appMock(source) {
  return {
    findRecordsByFilter(name) {
      return source[name] || [];
    },
    findRecordById(name, id) {
      return (source[name] || []).find(r => r.id === id);
    }
  };
}

(function () {
  const origLog = console.log;
  console.log = () => {};

  const expectedIds = {
    pelanggan: 'p1', layanan_gangguan: 'g1', absen_hadir: 'a1', perbaikan: 'r1',
    inventaris_perangkat: 'd1', inventaris_non_perangkat: 'b1', pemasangan: 'm1',
    mutasi_inventaris: 't1', rekap_absen: 'u2'
  };
  const app = appMock(data);
  const modules = sheets.collectModules(app);
  assert.strictEqual(modules.length, 9);
  for (const m of modules) {
    assert.strictEqual(m.headers[m.headers.length - 1], 'id', m.nama + ' harus punya kolom id');
    assert.strictEqual(m.rows.length, 1, m.nama + ' harus punya 1 baris');
    assert.strictEqual(m.rows[0][m.rows[0].length - 1], expectedIds[m.koleksi], m.nama + ' id salah');
  }

  const rekap = modules.find(m => m.koleksi === 'rekap_absen');
  assert.strictEqual(rekap.nama, 'Rekap Absen');
  assert.strictEqual(rekap.headers[0], 'nama');
  assert.strictEqual(rekap.headers[rekap.headers.length - 2], 'Tgl 31');
  assert.strictEqual(rekap.rows[0][rekap.headers.indexOf('Tgl 05')], 'Pagi 08:12');
  assert.strictEqual(rekap.rows[0][rekap.headers.indexOf('Tgl 06')], '');

  const appDuaSesi = appMock(Object.assign({}, data, {
    absen_hadir: [
      data.absen_hadir[0],
      rec('a2', { teknisi: 'u2', tanggal: tanggalAbsen, jam_masuk: tanggalAbsen + ' 13:05:00', keterangan: 'Hadir', metode: 'QR', alasan: '', dicatat_oleh: 'u1' })
    ]
  }));
  const rekapDua = sheets.rekapAbsenModule(appDuaSesi);
  assert.strictEqual(rekapDua.rows[0][rekapDua.headers.indexOf('Tgl 05')], 'Pagi 08:12 | Siang 13:05');

  // Koneksi Sheets dari menu Pengaturan mengalahkan environment.
  const configApp = Object.assign(appMock(data), {
    findFirstRecordByFilter(col, filter) {
      assert.strictEqual(col, 'pengaturan_rahasia');
      const key = /kunci = "([^"]+)"/.exec(filter || '');
      const nilai = !key ? '' : key[1] === 'sheets_webhook_url'
        ? 'https://script.google.com/macros/s/abc/exec' : 'token-dari-ui';
      return nilai ? { getString(k) { return k === 'nilai' ? nilai : ''; } } : null;
    }
  });
  const cfg = sheets.sheetsConfig(configApp);
  assert.strictEqual(cfg.url, 'https://script.google.com/macros/s/abc/exec');
  assert.strictEqual(cfg.token, 'token-dari-ui');

  let captured = null;
  let calls = 0;
  global.$http = {
    send(req) {
      calls++;
      captured = JSON.parse(req.body);
      return { statusCode: 200, body: JSON.stringify({ ok: true, version: 2, updated: 1, appended: 0, retained: true }) };
    }
  };

  const result = sheets.send(app, 'https://example.test/exec', 'tok');
  assert.strictEqual(result.skipped, false);
  assert.strictEqual(calls, 1);
  assert.strictEqual(captured.retention, true);
  assert.strictEqual(captured.modules.length, 9);
  assert.strictEqual(captured.modules[0].headers[captured.modules[0].headers.length - 1], 'id');
  assert.strictEqual(captured.modules[0].rows[0][captured.modules[0].rows[0].length - 1], 'p1');

  const emptyApp = appMock({});
  const empty = sheets.send(emptyApp, 'https://example.test/exec', 'tok');
  assert.strictEqual(empty.skipped, true);
  assert.strictEqual(empty.modules.length, 0);
  assert.strictEqual(empty.skippedEmpty, 9);
  assert.strictEqual(calls, 1, 'modul kosong tidak boleh memanggil webhook');

  console.log = origLog;
  console.log('sheets_payload.test.js OK');
})();
