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

  // Bulan operasional memakai WITA; jam dinding tanpa zona tidak digeser.
  assert.strictEqual(sheets.witaMonthOf('2026-11-18'), '2026-11');
  assert.strictEqual(sheets.witaMonthOf('2026-11-30 23:59:00'), '2026-11');
  assert.strictEqual(sheets.witaMonthOf('2026-11-30T16:30:00.000Z'), '2026-12');
  assert.strictEqual(sheets.witaMonthOf('2026-12-01T05:05:00.000Z'), '2026-12');

  const expectedIds = {
    pelanggan: 'p1', layanan_gangguan: 'g1', absen_hadir: 'a1', perbaikan: 'r1',
    inventaris_perangkat: 'd1', inventaris_non_perangkat: 'b1', pemasangan: 'm1',
    mutasi_inventaris: 't1'
  };
  const app = appMock(data);
  const modules = sheets.collectModules(app);
  assert.strictEqual(modules.length, 11, '8 modul arsip + 2 rekap bulan + 1 rekap absen');

  const rawModules = modules.filter(m => !/^rekap_/.test(m.koleksi));
  assert.strictEqual(rawModules.length, 8);
  for (const m of rawModules) {
    assert.strictEqual(m.headers[m.headers.length - 1], 'id', m.nama + ' harus punya kolom id');
    assert.strictEqual(m.rows.length, 1, m.nama + ' harus punya 1 baris');
    assert.strictEqual(m.rows[0][m.rows[0].length - 1], expectedIds[m.koleksi], m.nama + ' id salah');
  }

  // Rekap operasional dipisah per bulan: November dan Desember tidak bercampur.
  const rekapDes = modules.find(m => m.koleksi === 'rekap_' + tahun + '_' + bulan);
  const rekapNov = modules.find(m => m.koleksi === 'rekap_2026_11');
  assert(rekapDes, 'harus ada sheet Rekap bulan berjalan');
  assert(rekapNov, 'harus ada sheet Rekap November 2026');
  assert.strictEqual(rekapDes.nama, `Rekap ${tahun}-${bulan}`);
  assert.strictEqual(rekapNov.nama, 'Rekap 2026-11');
  assert.strictEqual(rekapDes.headers[0], 'Kategori');
  assert.strictEqual(rekapDes.rows[0][0], 'Ringkasan');

  const kategori = (mod) => mod.rows.map(r => r[0]);
  assert(kategori(rekapDes).includes('Absen Teknisi'), 'Desember memuat absen');
  assert(!kategori(rekapDes).includes('Tugas'), 'Desember tidak memuat tugas November');
  assert(kategori(rekapNov).filter(k => k === 'Tugas').length === 2, 'November memuat 2 tugas');
  assert(!kategori(rekapNov).includes('Absen Teknisi'), 'November tidak memuat absen Desember');
  assert(kategori(rekapNov).includes('Mutasi Stok'), 'November memuat mutasi');

  const kpi = (mod, nama) => mod.rows.find(r => r[0] === 'Ringkasan' && r[2] === nama);
  assert.strictEqual(kpi(rekapDes, 'Absen')[7], 1, 'KPI absen Desember');
  assert.strictEqual(kpi(rekapNov, 'Tugas Masuk')[7], 2, 'KPI tugas November');
  assert.strictEqual(kpi(rekapNov, 'Mutasi Stok')[7], 1, 'KPI mutasi November');
  assert(!kpi(rekapDes, 'Tugas Masuk') || kpi(rekapDes, 'Tugas Masuk')[7] === 0, 'Desember tidak menghitung tugas November');

  // Snapshot stok mengirim semua barang agar status Kritis/Aman ikut berubah
  // saat stok naik, tanpa meninggalkan baris "kritis" lama.
  const stokDes = rekapDes.rows.filter(r => r[0] === 'Stok Kritis' || r[0] === 'Stok Aman');
  assert.strictEqual(stokDes.length, 1, 'semua barang aktif dikirim sebagai snapshot');
  assert.strictEqual(stokDes[0][0], 'Stok Aman');
  assert.strictEqual(stokDes[0][3], 'Kabel');
  assert.strictEqual(kpi(rekapDes, 'Stok Kritis')[7], 0);

  // ID rekap diberi awalan modul agar tidak bentrok dengan baris arsip.
  const ids = rekapNov.rows.map(r => r[r.length - 1]);
  assert(ids.includes('tugas:perbaikan:r1'));
  assert(ids.includes('tugas:pemasangan:m1'));
  assert(ids.includes('mutasi:t1'));
  assert(ids.includes('kpi:tugas_masuk'));

  const rekap = modules.find(m => m.koleksi === 'rekap_absen_' + tahun + '_' + bulan);
  assert(rekap, 'rekap absen bulan berjalan harus ada');
  assert.strictEqual(rekap.nama, `Rekap Absen ${tahun}-${bulan}`);
  assert.strictEqual(rekap.headers[0], 'nama');
  assert.strictEqual(rekap.headers[rekap.headers.length - 2], 'Tgl 31');
  assert.strictEqual(rekap.rows[0][rekap.headers.indexOf('Tgl 05')], 'Pagi 08:12');
  assert.strictEqual(rekap.rows[0][rekap.headers.indexOf('Tgl 06')], '');
  assert(!modules.find(m => m.koleksi === 'rekap_absen_2026_11'), 'bulan tanpa absen tidak membuat tab kosong');

  const appDuaSesi = appMock(Object.assign({}, data, {
    absen_hadir: [
      data.absen_hadir[0],
      rec('a2', { teknisi: 'u2', tanggal: tanggalAbsen, jam_masuk: tanggalAbsen + ' 13:05:00', keterangan: 'Hadir', metode: 'QR', alasan: '', dicatat_oleh: 'u1' })
    ]
  }));
  const rekapDua = sheets.rekapAbsenModule(appDuaSesi);
  assert.strictEqual(rekapDua.rows[0][rekapDua.headers.indexOf('Tgl 05')], 'Pagi 08:12 | Siang 13:05');

  // Tugas yang dibuat bulan lalu tetapi selesai bulan ini: tugas masuk dicatat
  // di bulan pembuatan, sedangkan selesai/lembur dicatat di bulan selesai.
  const prevDate = new Date(Date.UTC(tahun, Number(bulan) - 2, 15));
  const prevBulan = String(prevDate.getUTCMonth() + 1).padStart(2, '0');
  const prevYm = `${prevDate.getUTCFullYear()}-${prevBulan}`;
  const appLintas = appMock({
    users: data.users,
    pelanggan: data.pelanggan,
    layanan_gangguan: [rec('g2', {
      pelanggan: 'p1', keluhan: 'Putus lama', status: 'Selesai', ditugaskan_ke: 'u2',
      dibuat_pada: `${prevYm}-15 02:00:00.000Z`,
      selesai_pada: `${tahun}-${bulan}-05 18:00:00`,
      diubah_pada: `${tahun}-${bulan}-05 10:00:00.000Z`
    })]
  });
  const modsLintas = sheets.collectModules(appLintas);
  const rekapLalu = modsLintas.find(m => m.koleksi === 'rekap_' + prevYm.replace('-', '_'));
  const rekapKini = modsLintas.find(m => m.koleksi === 'rekap_' + tahun + '_' + bulan);
  const katLalu = rekapLalu.rows.map(r => r[0]);
  const katKini = rekapKini.rows.map(r => r[0]);
  assert(katLalu.includes('Tugas'), 'tugas masuk di bulan pembuatan');
  assert(!katLalu.includes('Tugas Selesai'), 'selesai tidak boleh masuk bulan pembuatan');
  assert(!katLalu.includes('Lembur'), 'lembur tidak boleh masuk bulan pembuatan');
  assert(katKini.includes('Tugas Selesai'), 'selesai masuk bulan penyelesaian');
  assert(katKini.includes('Lembur'), 'lembur masuk bulan penyelesaian');
  assert(!katKini.includes('Tugas'), 'tugas masuk tidak diulang di bulan selesai');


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
  assert.strictEqual(captured.modules.length, 11);
  assert.strictEqual(captured.modules[0].headers[captured.modules[0].headers.length - 1], 'id');
  assert.strictEqual(captured.modules[0].rows[0][captured.modules[0].rows[0].length - 1], 'p1');
  assert(captured.modules.some(m => m.nama === 'Rekap 2026-11'));
  assert(captured.modules.some(m => m.nama === `Rekap ${tahun}-${bulan}`));

  const emptyApp = appMock({});
  const empty = sheets.send(emptyApp, 'https://example.test/exec', 'tok');
  assert.strictEqual(empty.skipped, true);
  assert.strictEqual(empty.modules.length, 0);
  assert.strictEqual(empty.skippedEmpty, 10);
  assert.strictEqual(calls, 1, 'modul kosong tidak boleh memanggil webhook');

  console.log = origLog;
  console.log('sheets_payload.test.js OK');
})();
