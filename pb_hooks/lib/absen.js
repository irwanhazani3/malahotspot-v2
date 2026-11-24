// Helper absen_hadir — modul murni supaya bisa diuji tanpa PocketBase.
// Semua tanggal dihitung dalam WITA (UTC+8), mengikuti helper sheets/qr.

const WITA_OFFSET_MS = 8 * 3600 * 1000;

function witaParts(v) {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  const w = new Date(d.getTime() + WITA_OFFSET_MS);
  const p = n => String(n).padStart(2, '0');
  return {
    date: `${w.getUTCFullYear()}-${p(w.getUTCMonth() + 1)}-${p(w.getUTCDate())}`,
    time: `${p(w.getUTCHours())}:${p(w.getUTCMinutes())}`,
    year: w.getUTCFullYear(),
    month: p(w.getUTCMonth() + 1),
    day: p(w.getUTCDate()),
    hour: p(w.getUTCHours()),
    minute: p(w.getUTCMinutes())
  };
}

function witaDateValue(v) {
  const p = witaParts(v);
  return p ? p.date : '';
}

function witaTimeValue(v) {
  const p = witaParts(v);
  return p ? p.time : '';
}

// Pergeseran tanggal dilakukan dalam UTC agar tidak terpengaruh TZ proses.
function shiftDay(day, delta) {
  const d = new Date(String(day) + 'T00:00:00Z');
  if (isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

// Dipakai di dalam callback: JSVM tidak membagikan fungsi top-level hook.
function collectionNameOf(e) {
  if (e.collection && e.collection.name) return e.collection.name;
  if (e.record && e.record.collection && e.record.collection().name) return e.record.collection().name;
  return '';
}

function recordValue(rec, field) {
  if (!rec) return '';
  if (typeof rec.getString === 'function') return rec.getString(field) || '';
  return rec[field] === null || rec[field] === undefined ? '' : String(rec[field]);
}

function isArchived(rec) {
  if (!rec) return false;
  if (typeof rec.getBool === 'function') return !!rec.getBool('diarsipkan');
  return !!rec.diarsipkan;
}

// `tanggal` disimpan PocketBase sebagai UTC tengah malam, tetapi bisa pula
// berupa timestamp penuh. Fallback ke waktu dibuat bila tanggal kosong.
function absenDayOf(rec, fallback) {
  const day = witaDateValue(recordValue(rec, 'tanggal'));
  if (day) return day;
  return witaDateValue(recordValue(rec, 'dibuat_pada')) || witaDateValue(fallback) || '';
}

// Cari absen aktif lain untuk teknisi + hari WITA yang sama.
// Filter memakai jendela 3 hari lalu dicocokkan lagi di JS agar kedua
// representasi tanggal (UTC tengah malam / timestamp penuh) tetap terdeteksi.
function findDuplicate(app, rec, excludeId) {
  const teknisi = String(recordValue(rec, 'teknisi') || '').replace(/"/g, '');
  const day = absenDayOf(rec);
  if (!teknisi || !day) return null;
  const from = shiftDay(day, -1);
  const to = shiftDay(day, 1);
  if (!from || !to) return null;
  const filter = `teknisi = "${teknisi}" && tanggal >= "${from} 00:00:00" && tanggal <= "${to} 23:59:59" && diarsipkan = false`;
  const found = app.findRecordsByFilter('absen_hadir', filter, '', 500, 0) || [];
  return found.find(r => r.id !== excludeId && !isArchived(r) && absenDayOf(r) === day) || null;
}

function validateAbsenUnique(app, rec, excludeId) {
  if (isArchived(rec)) return null;
  const duplicate = findDuplicate(app, rec, excludeId);
  if (!duplicate) return null;
  const day = absenDayOf(rec);
  const message = `Absen untuk teknisi ini pada tanggal ${day} sudah ada. Ubah absen yang tersedia daripada menambah yang baru.`;
  if (typeof BadRequestError === 'function') throw new BadRequestError(message);
  const err = new Error(message);
  err.status = 400;
  throw err;
}

// Update yang hanya mengubah catatan (alasan, dll.) tidak perlu divalidasi
// ulang — ini juga membiarkan baris duplikat lama tetap bisa diedit.
function needsDuplicateCheck(rec) {
  if (!rec || typeof rec.original !== 'function') return true;
  const old = rec.original();
  if (!old) return true;
  return recordValue(old, 'teknisi') !== recordValue(rec, 'teknisi')
    || absenDayOf(old) !== absenDayOf(rec)
    || isArchived(old) !== isArchived(rec);
}

module.exports = {
  witaParts,
  witaDateValue,
  witaTimeValue,
  shiftDay,
  collectionNameOf,
  absenDayOf,
  isArchived,
  findDuplicate,
  validateAbsenUnique,
  needsDuplicateCheck
};
