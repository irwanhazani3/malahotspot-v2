// Helper absen_hadir — modul murni supaya bisa diuji tanpa PocketBase.
// Semua tanggal dihitung dalam WITA (UTC+8), mengikuti helper sheets/qr.

const WITA_OFFSET_MS = 8 * 3600 * 1000;
const DEFAULT_BATAS_SIANG = '12:00';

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

// Field `pengaturan.nilai` bertipe JSON. Di JSVM, record.get('nilai')
// mengembalikan pembungkus json.RawMessage (stringnya masih "\"12:00\"").
// Buka dulu nilai aslinya sebelum dipakai.
function nilaiPengaturan(v, defVal) {
  if (v === null || v === undefined || v === '') return defVal;
  if (typeof v === 'object') {
    if (typeof v.value === 'function') {
      try { v = v.value(); } catch (e) { v = ''; }
    } else if (v.nilai !== undefined) v = v.nilai;
    else if (v.value !== undefined) v = v.value;
    else if (typeof v.string === 'function') {
      try { v = v.string(); } catch (e) { v = ''; }
    }
  }
  let s = String(v).trim();
  if (s.length >= 2 && s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') {
    try { s = String(JSON.parse(s)); } catch (e) { s = s.slice(1, -1); }
  }
  return s === '' ? defVal : s;
}

// Batas Pagi/Siang WITA diambil dari pengaturan admin.
function batasSiang(app) {
  try {
    if (!app || typeof app.findFirstRecordByFilter !== 'function') return DEFAULT_BATAS_SIANG;
    const r = app.findFirstRecordByFilter('pengaturan', 'kunci = "jam_batas_siang"');
    if (!r) return DEFAULT_BATAS_SIANG;
    const v = typeof r.get === 'function' ? r.get('nilai') : recordValue(r, 'nilai');
    const s = nilaiPengaturan(v, DEFAULT_BATAS_SIANG);
    return /^\d{2}:\d{2}$/.test(s) ? s : DEFAULT_BATAS_SIANG;
  } catch (e) {
    return DEFAULT_BATAS_SIANG;
  }
}

// Pagi bila jam WITA sebelum batas, selebihnya Siang.
function sesiOfTime(hhmm, batas) {
  const b = /^\d{2}:\d{2}$/.test(String(batas || '')) ? String(batas) : DEFAULT_BATAS_SIANG;
  const t = /^\d{2}:\d{2}$/.test(String(hhmm || '')) ? String(hhmm) : '';
  return t && t < b ? 'Pagi' : 'Siang';
}

function sesiOf(rec, batas) {
  let t = witaTimeValue(recordValue(rec, 'jam_masuk'));
  if (!t) t = witaTimeValue(recordValue(rec, 'tanggal'));
  return sesiOfTime(t, batas);
}

// Cari absen aktif lain untuk teknisi + hari WITA + sesi yang sama.
// Filter memakai jendela 3 hari lalu dicocokkan lagi di JS agar kedua
// representasi tanggal (UTC tengah malam / timestamp penuh) tetap terdeteksi.
function findDuplicate(app, rec, excludeId, batas) {
  const teknisi = String(recordValue(rec, 'teknisi') || '').replace(/"/g, '');
  const day = absenDayOf(rec);
  if (!teknisi || !day) return null;
  const b = batas || batasSiang(app);
  const sesi = sesiOf(rec, b);
  const from = shiftDay(day, -1);
  const to = shiftDay(day, 1);
  if (!from || !to) return null;
  const filter = `teknisi = "${teknisi}" && tanggal >= "${from} 00:00:00" && tanggal <= "${to} 23:59:59" && diarsipkan = false`;
  const found = app.findRecordsByFilter('absen_hadir', filter, '', 500, 0) || [];
  return found.find(r => r.id !== excludeId && !isArchived(r) && absenDayOf(r) === day && sesiOf(r, b) === sesi) || null;
}

function validateAbsenUnique(app, rec, excludeId, batas) {
  if (isArchived(rec)) return null;
  const b = batas || batasSiang(app);
  const duplicate = findDuplicate(app, rec, excludeId, b);
  if (!duplicate) return null;
  const day = absenDayOf(rec);
  const message = `Absen ${sesiOf(rec, b)} untuk teknisi ini pada tanggal ${day} sudah ada. Ubah absen yang tersedia daripada menambah yang baru.`;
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
    || witaTimeValue(recordValue(old, 'jam_masuk')) !== witaTimeValue(recordValue(rec, 'jam_masuk'))
    || isArchived(old) !== isArchived(rec);
}

module.exports = {
  witaParts,
  witaDateValue,
  witaTimeValue,
  shiftDay,
  nilaiPengaturan,
  batasSiang,
  sesiOfTime,
  sesiOf,
  collectionNameOf,
  absenDayOf,
  isArchived,
  findDuplicate,
  validateAbsenUnique,
  needsDuplicateCheck
};
