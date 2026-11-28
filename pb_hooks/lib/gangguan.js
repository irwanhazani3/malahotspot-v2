// Helper alur gangguan -> perbaikan. Modul murni agar bisa diuji.
// Berlaku saat teknisi mengambil tugas atau admin menugaskan teknisi.

function witaToday() {
  const w = new Date(Date.now() + 8 * 3600 * 1000);
  const p = n => String(n).padStart(2, '0');
  return `${w.getUTCFullYear()}-${p(w.getUTCMonth() + 1)}-${p(w.getUTCDate())}`;
}

function val(rec, field) {
  if (!rec) return '';
  if (typeof rec.getString === 'function') return rec.getString(field) || '';
  return rec[field] === null || rec[field] === undefined ? '' : String(rec[field]);
}

// Data Perbaikan yang dibuat otomatis dari Gangguan yang diambil.
function perbaikanData(g, teknisi) {
  const keluhan = val(g, 'keluhan');
  return {
    gangguan: g.id || val(g, 'id'),
    pelanggan: val(g, 'pelanggan'),
    tanggal: witaToday(),
    teknisi: teknisi || val(g, 'ditugaskan_ke'),
    teknisi_pendamping: val(g, 'teknisi_pendamping'),
    tindakan: keluhan ? `Tindak lanjut gangguan: ${keluhan}` : 'Tindak lanjut gangguan',
    status: 'Diproses'
  };
}

// Penugasan berubah dari kosong ke teknisi = gangguan mulai dikerjakan.
function shouldAutoCreate(oldRec, newRec) {
  if (!newRec) return false;
  const before = val(oldRec, 'ditugaskan_ke');
  const after = val(newRec, 'ditugaskan_ke');
  if (!after || before) return false;
  if (typeof newRec.getBool === 'function' && newRec.getBool('diarsipkan')) return false;
  return true;
}

function findActivePerbaikan(app, gangguanId) {
  const gid = String(gangguanId || '').replace(/"/g, '');
  if (!gid) return null;
  const found = app.findRecordsByFilter('perbaikan',
    `gangguan = "${gid}" && diarsipkan = false`, '', 5, 0) || [];
  return found[0] || null;
}

module.exports = { witaToday, val, perbaikanData, shouldAutoCreate, findActivePerbaikan };
