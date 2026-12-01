// Test logika Rekap Bulanan (modul murni pb_public/js/rekap.js).
// Run: node pb_tests/rekap_bulanan.test.js
const assert = require('assert');
const R = require('../pb_public/js/rekap.js');

// --- Bulan & batas waktu WITA ---
assert.strictEqual(R.currentMonthWita(new Date('2026-11-30T16:30:00Z')), '2026-12');
assert.strictEqual(R.currentMonthWita(new Date('2026-11-30T15:30:00Z')), '2026-11');

const des = R.monthMeta('2026-12');
assert.strictEqual(des.label, 'Desember 2026');
assert.strictEqual(des.days, 31);
assert.strictEqual(des.first, '2026-12-01');
assert.strictEqual(des.last, '2026-12-31');
assert.strictEqual(des.startWita, '2026-12-01 00:00:00');
assert.strictEqual(des.endWita, '2026-12-31 23:59:59');
// 1 Desember 00:00 WITA = 30 November 16:00 UTC
assert.strictEqual(des.startUtc, '2026-11-30 16:00:00.000Z');
assert.strictEqual(des.endUtc, '2026-12-31 16:00:00.000Z');

assert.strictEqual(R.monthMeta('2028-02').days, 29);
assert.strictEqual(R.monthMeta('2027-02').days, 28);
assert.strictEqual(R.shiftMonth('2026-12', 1), '2027-01');
assert.strictEqual(R.shiftMonth('2026-01', -1), '2025-12');
assert.strictEqual(R.isMonth('2026-12'), true);
assert.strictEqual(R.isMonth('2026-13'), false);
assert.strictEqual(R.isMonth('2026-1'), false);

// --- Parsing nilai tanggal ---
assert.strictEqual(R.witaDate('2026-12-01 00:00:00'), '2026-12-01');
assert.strictEqual(R.witaDate('2026-12-01T05:05:00.000Z'), '2026-12-01');
assert.strictEqual(R.witaTime('2026-12-01T05:05:00.000Z'), '13:05');
// selesai_pada disimpan sebagai jam dinding WITA tanpa zona
assert.strictEqual(R.witaTime('2026-12-02 17:05:00'), '17:05');
assert.strictEqual(R.witaDate('2026-12-02 17:05:00'), '2026-12-02');

// --- Sesi absen ---
assert.strictEqual(R.sesiOf({ keterangan: 'Hadir', jam_masuk: '2026-11-30T23:30:00.000Z' }, '12:00'), 'Pagi');
assert.strictEqual(R.sesiOf({ keterangan: 'Hadir', jam_masuk: '2026-12-01T05:05:00.000Z' }, '12:00'), 'Siang');
assert.strictEqual(R.sesiOf({ keterangan: 'Izin', jam_masuk: '2026-12-01T05:05:00.000Z' }, '12:00'), 'Izin');
assert.strictEqual(R.sesiOf({ keterangan: 'Sakit' }, '12:00'), 'Sakit');

// --- Rekap absen per teknisi ---
const absen = [
  { teknisi: 'u2', keterangan: 'Hadir', tanggal: '2026-12-01 00:00:00', jam_masuk: '2026-11-30T23:30:00.000Z', expand: { teknisi: { nama: 'Budi' } } },
  { teknisi: 'u2', keterangan: 'Hadir', tanggal: '2026-12-01 00:00:00', jam_masuk: '2026-12-01T05:05:00.000Z', expand: { teknisi: { nama: 'Budi' } } },
  { teknisi: 'u2', keterangan: 'Izin', tanggal: '2026-12-02 00:00:00', jam_masuk: '2026-12-02T01:00:00.000Z', expand: { teknisi: { nama: 'Budi' } } },
  { teknisi: 'u1', keterangan: 'Sakit', tanggal: '2026-12-03 00:00:00', expand: { teknisi: { nama: 'Ani' } } }
];
const sumAbsen = R.summarizeAbsen(absen, { batasSiang: '12:00' });
assert.strictEqual(sumAbsen.length, 2);
const budi = sumAbsen.find(p => p.id === 'u2');
assert.deepStrictEqual([budi.pagi, budi.siang, budi.hadir, budi.izin, budi.sakit, budi.total], [1, 1, 2, 1, 0, 3]);
assert.ok(budi.days['01'].includes('Pagi 07:30'));
assert.ok(budi.days['01'].includes('Siang 13:05'));
assert.ok(budi.days['02'].includes('Izin'));
const ani = sumAbsen.find(p => p.id === 'u1');
assert.deepStrictEqual([ani.hadir, ani.izin, ani.sakit, ani.total], [0, 0, 1, 1]);

// --- Status & mutasi ---
assert.deepStrictEqual(R.countByStatus([{ status: 'Selesai' }, { status: 'Selesai' }, { status: 'Baru' }]), { Selesai: 2, Baru: 1 });

const mutasi = [
  { barang: 'b1', jenis: 'Pengadaan', jumlah: 5, expand: { barang: { nama_barang: 'Kabel', satuan: 'm' } } },
  { barang: 'b1', jenis: 'Pemakaian', jumlah: 2, expand: { barang: { nama_barang: 'Kabel', satuan: 'm' } } },
  { barang: 'b1', jenis: 'Penyesuaian', jumlah: 1, arah_penyesuaian: 'Kurang', expand: { barang: { nama_barang: 'Kabel', satuan: 'm' } } },
  { barang: 'b1', jenis: 'Penyesuaian', jumlah: 3, arah_penyesuaian: 'Tambah', expand: { barang: { nama_barang: 'Kabel', satuan: 'm' } } },
  { barang: 'b2', jenis: 'Pengadaan', jumlah: 1, expand: { barang: { nama_barang: 'Konektor', satuan: 'pcs' } } }
];
const sumMutasi = R.summarizeMutasi(mutasi);
assert.strictEqual(sumMutasi.length, 2);
const kabel = sumMutasi.find(b => b.id === 'b1');
assert.deepStrictEqual([kabel.masuk, kabel.keluar, kabel.penyesuaian, kabel.transaksi], [5, 2, 2, 4]);
assert.strictEqual(kabel.nama, 'Kabel');

// --- Lembur ---
assert.strictEqual(R.isLembur({ selesai_pada: '2026-12-02 17:05:00' }, '17:00'), true);
assert.strictEqual(R.isLembur({ selesai_pada: '2026-12-02 16:59:00' }, '17:00'), false);
assert.strictEqual(R.isLembur({ diubah_pada: '2026-12-02T10:00:00.000Z' }, '17:00'), true);
assert.strictEqual(R.isLembur({}, '17:00'), false);

// --- Stok kritis & kondisi perangkat ---
const kritis = R.stokKritis([
  { id: 'a', nama_barang: 'Kabel', satuan: 'm', stok: 3, stok_minimum: 5 },
  { id: 'b', nama_barang: 'Konektor', satuan: 'pcs', stok: 5, stok_minimum: 5 },
  { id: 'c', nama_barang: 'Router', satuan: 'pcs', stok: 6, stok_minimum: 5 },
  { id: 'd', nama_barang: 'Tanpa minimum', satuan: 'pcs', stok: 0 },
  { id: 'e', nama_barang: 'Minimum nol', satuan: 'pcs', stok: 0, stok_minimum: 0 }
]);
assert.deepStrictEqual(kritis.map(x => x.id), ['a', 'b']);
assert.strictEqual(kritis[0].kurang, 2);
assert.strictEqual(kritis[1].kurang, 0);

const perangkat = R.summarizePerangkat([
  { kondisi: 'Baik' }, { kondisi: 'Baik' }, { kondisi: 'Terpasang' },
  { kondisi: 'Rusak', diarsipkan: true }
]);
assert.strictEqual(perangkat.total, 3);
assert.strictEqual(perangkat.counts.Baik, 2);
assert.strictEqual(perangkat.counts.Terpasang, 1);
assert.strictEqual(perangkat.counts.Rusak, 0);

console.log('OK rekap_bulanan: semua pemeriksaan lolos');
