// Helper sinkron Google Sheets — di-require DI DALAM callback hook.
// Data dikirim sebagai upsert (dengan kolom id); modul kosong tidak dikirim
// agar baris lama di spreadsheet tidak terhapus.
// PocketBase JSVM tidak membagikan variabel top-level antar handler.

function witaString(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return String(v);
  const w = new Date(d.getTime() + 8 * 3600 * 1000);
  const pad = n => String(n).padStart(2, '0');
  const hasTime = String(v).includes(':') || String(v).includes('T');
  if (!hasTime) return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())}`;
  return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())} ${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`;
}

// Absen memakai tanggal date-only dan jam HH:MM (WITA) agar kolom Sheets
// tidak mengulang tanggal di jam_masuk. Nama header sengaja tidak diubah:
// Apps Script v2 mencocokkan kolom lama berdasarkan header.
function witaDateOnly(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return String(v).slice(0, 10);
  const w = new Date(d.getTime() + 8 * 3600 * 1000);
  const pad = n => String(n).padStart(2, '0');
  return `${w.getUTCFullYear()}-${pad(w.getUTCMonth() + 1)}-${pad(w.getUTCDate())}`;
}

function witaTimeOnly(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return String(v);
  const w = new Date(d.getTime() + 8 * 3600 * 1000);
  const pad = n => String(n).padStart(2, '0');
  return `${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}`;
}

function nameOf(app, collection, id, field) {
  if (!id) return '';
  try {
    const r = app.findRecordById(collection, id);
    return r.getString(field || 'nama') || r.getString('nama_barang') || r.getString('email') || r.getString('keluhan') || String(id);
  } catch (e) {
    return String(id);
  }
}

function collectModule(app, name, headers, mapFn) {
  const rows = [];
  try {
    const recs = app.findRecordsByFilter(name, 'diarsipkan = false', '', 5000, 0);
    for (const r of recs) {
      const row = mapFn(r);
      // ID dipakai Apps Script untuk mencocokkan baris (upsert), sehingga
      // data yang sudah ada di spreadsheet tidak perlu dihapus.
      row.push(r.id);
      rows.push(row);
    }
  } catch (e) {
    console.log('[sheets] skip', name, String(e));
  }
  return { koleksi: name, nama: name, headers: headers.concat(['id']), rows };
}

// Field `pengaturan.nilai` bertipe JSON; di JSVM nilainya pembungkus
// json.RawMessage, jadi harus dibuka dulu (lihat juga lib/absen.js).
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

// Sesi absen mengikuti pengaturan `jam_batas_siang` (WITA).
function batasSiangOf(app) {
  try {
    if (!app || typeof app.findFirstRecordByFilter !== 'function') return '12:00';
    const r = app.findFirstRecordByFilter('pengaturan', 'kunci = "jam_batas_siang"');
    if (!r) return '12:00';
    const v = typeof r.get === 'function' ? r.get('nilai') : r.getString('nilai');
    const s = nilaiPengaturan(v, '12:00');
    return /^\d{2}:\d{2}$/.test(s) ? s : '12:00';
  } catch (e) { return '12:00'; }
}

// Koneksi Sheets: nilai di menu Pengaturan admin mengalahkan environment.
function secretValue(app, kunci) {
  try {
    const r = app.findFirstRecordByFilter('pengaturan_rahasia', `kunci = "${kunci}"`);
    if (!r) return '';
    const v = typeof r.getString === 'function' ? r.getString('nilai') : r.get('nilai');
    return String(nilaiPengaturan(v, ''));
  } catch (e) { return ''; }
}

function envValue(kunci) {
  try {
    if (typeof $os !== 'undefined' && $os && typeof $os.getenv === 'function') {
      return String($os.getenv(kunci) || '');
    }
  } catch (e) {}
  return '';
}

function sheetsConfig(app) {
  return {
    url: secretValue(app, 'sheets_webhook_url') || envValue('SHEETS_WEBHOOK_URL'),
    token: secretValue(app, 'sheets_webhook_token') || envValue('SHEETS_WEBHOOK_TOKEN')
  };
}

function sesiAbsen(r, batas) {
  let t = witaTimeOnly(r.getString('jam_masuk'));
  if (!t) t = witaTimeOnly(r.getString('tanggal'));
  return t && t < batas ? 'Pagi' : 'Siang';
}

// Rekap absen: nama teknisi di baris, tanggal (01..31) di kolom.
// Kolom memakai nomor hari yang stabil agar sheet tidak menumpuk kolom
// tanggal lama setiap bulan; hari di luar bulan berjalan dikosongkan.
function rekapAbsenModule(app) {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const pad = n => String(n).padStart(2, '0');
  const monthStart = `${year}-${pad(month)}-01 00:00:00`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthEnd = `${year}-${pad(month)}-${pad(lastDay)} 23:59:59`;
  const headers = ['nama'];
  // Awalan "Tgl" mencegah Sheets mengubah "01" menjadi angka 1.
  for (let d = 1; d <= 31; d++) headers.push('Tgl ' + pad(d));
  headers.push('id');

  const batas = batasSiangOf(app);
  const people = {};
  try {
    const users = app.findRecordsByFilter('users', '', '', 5000, 0);
    for (const u of users) {
      if (u.getString('role') !== 'teknisi' || u.getBool('aktif') === false) continue;
      const nama = u.getString('nama') || u.getString('email') || u.id;
      people[u.id] = { nama, days: {}, id: u.id };
    }
  } catch (e) {
    console.log('[sheets] skip rekap absen users', String(e));
  }

  try {
    const absen = app.findRecordsByFilter('absen_hadir',
      `diarsipkan = false && tanggal >= "${monthStart}" && tanggal <= "${monthEnd}"`, '', 5000, 0);
    for (const r of absen) {
      const uid = r.getString('teknisi');
      if (!uid) continue;
      const day = String(witaDateOnly(r.getString('tanggal'))).slice(8, 10);
      if (!/^\d{2}$/.test(day) || Number(day) > lastDay) continue;
      if (!people[uid]) people[uid] = { nama: nameOf(app, 'users', uid), days: {}, id: uid };
      const status = r.getString('keterangan') || r.getString('metode') || 'Hadir';
      const jam = witaTimeOnly(r.getString('jam_masuk'));
      const sesi = sesiAbsen(r, batas);
      const cell = status === 'Hadir'
        ? (jam ? `${sesi} ${jam}` : sesi)
        : `${sesi} ${status}${jam ? ' ' + jam : ''}`;
      const old = people[uid].days[day];
      people[uid].days[day] = old && old !== cell ? `${old} | ${cell}` : cell;
    }
  } catch (e) {
    console.log('[sheets] skip rekap absen', String(e));
  }

  const rows = Object.keys(people).sort((a, b) =>
    String(people[a].nama).localeCompare(String(people[b].nama)))
    .map(uid => {
      const p = people[uid];
      const row = [p.nama];
      for (let d = 1; d <= 31; d++) {
        const key = pad(d);
        row.push(d <= lastDay ? (p.days[key] || '') : '');
      }
      row.push(p.id);
      return row;
    });

  return { koleksi: 'rekap_absen', nama: 'Rekap Absen', headers, rows };
}

function collectModules(app) {
  return [
    collectModule(app, 'pelanggan',
      ['nama', 'nowa', 'sn_perangkat', 'koneksi', 'vlan', 'teknisi', 'keterangan_lokasi', 'link_maps'],
      r => [r.getString('nama'), r.getString('nowa'), r.getString('sn_perangkat'), r.getString('koneksi'), r.getString('vlan'), nameOf(app, 'users', r.getString('teknisi')), r.getString('keterangan_lokasi'), r.getString('link_maps')]),
    collectModule(app, 'layanan_gangguan',
      ['pelanggan', 'keluhan', 'status', 'ditugaskan_ke', 'teknisi_pendamping'],
      r => [nameOf(app, 'pelanggan', r.getString('pelanggan')), r.getString('keluhan'), r.getString('status'), nameOf(app, 'users', r.getString('ditugaskan_ke')), nameOf(app, 'users', r.getString('teknisi_pendamping'))]),
    collectModule(app, 'absen_hadir',
      ['teknisi', 'tanggal', 'jam_masuk', 'keterangan', 'metode', 'alasan', 'dicatat_oleh'],
      r => [nameOf(app, 'users', r.getString('teknisi')), witaDateOnly(r.getString('tanggal')), witaTimeOnly(r.getString('jam_masuk')), r.getString('keterangan'), r.getString('metode'), r.getString('alasan'), nameOf(app, 'users', r.getString('dicatat_oleh'))]),
    rekapAbsenModule(app),
    collectModule(app, 'perbaikan',
      ['pelanggan', 'gangguan', 'tanggal', 'teknisi', 'teknisi_pendamping', 'tindakan', 'status'],
      r => [nameOf(app, 'pelanggan', r.getString('pelanggan')), r.getString('gangguan'), witaString(r.getString('tanggal')), nameOf(app, 'users', r.getString('teknisi')), nameOf(app, 'users', r.getString('teknisi_pendamping')), r.getString('tindakan'), r.getString('status')]),
    collectModule(app, 'inventaris_perangkat',
      ['nama', 'tipe', 'sn_serial', 'kondisi', 'lokasi_pemegang', 'keterangan'],
      r => [r.getString('nama'), r.getString('tipe'), r.getString('sn_serial'), r.getString('kondisi'), r.getString('lokasi_pemegang'), r.getString('keterangan')]),
    collectModule(app, 'inventaris_non_perangkat',
      ['nama_barang', 'satuan', 'stok', 'stok_minimum', 'keterangan'],
      r => [r.getString('nama_barang'), r.getString('satuan'), r.getFloat('stok'), r.getFloat('stok_minimum'), r.getString('keterangan')]),
    collectModule(app, 'pemasangan',
      ['pelanggan', 'tanggal', 'status', 'ditugaskan_ke', 'teknisi_pendamping'],
      r => [nameOf(app, 'pelanggan', r.getString('pelanggan')), witaString(r.getString('tanggal')), r.getString('status'), nameOf(app, 'users', r.getString('ditugaskan_ke')), nameOf(app, 'users', r.getString('teknisi_pendamping'))]),
    collectModule(app, 'mutasi_inventaris',
      ['barang', 'jenis', 'jumlah', 'stok_sebelum', 'stok_sesudah', 'tanggal', 'referensi_modul', 'referensi_id', 'keterangan', 'dicatat_oleh'],
      r => [nameOf(app, 'inventaris_non_perangkat', r.getString('barang'), 'nama_barang'), r.getString('jenis'), r.getFloat('jumlah'), r.getFloat('stok_sebelum'), r.getFloat('stok_sesudah'), witaString(r.getString('tanggal')), r.getString('referensi_modul'), r.getString('referensi_id'), r.getString('keterangan'), nameOf(app, 'users', r.getString('dicatat_oleh'))]),
  ];
}

// PocketBase JSVM mengembalikan res.body sebagai []byte (array angka),
// bukan string, sehingga perlu di-decode sebelum dipotong/dibaca.
function decodeBytes(raw) {
  if (typeof raw === 'string') return raw;
  if (!raw || typeof raw.length !== 'number') return String(raw || '');
  const bytes = [];
  for (let i = 0; i < raw.length; i++) bytes.push(raw[i] & 255);

  // Decode UTF-8 minimal (cukup untuk pesan error/JSON dari webhook).
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if (b >= 0xc0 && b < 0xe0 && i + 1 < bytes.length) {
      out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[++i] & 0x3f));
    } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f));
    } else if (b >= 0xf0 && b < 0xf8 && i + 3 < bytes.length) {
      let cp = ((b & 0x07) << 18) | ((bytes[++i] & 0x3f) << 12) | ((bytes[++i] & 0x3f) << 6) | (bytes[++i] & 0x3f);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
    } else {
      out += '\ufffd';
    }
  }
  return out;
}

function bodySnippet(res, max) {
  try {
    let s = decodeBytes(res && res.body ? res.body : '');
    s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return s.slice(0, max || 300);
  } catch (e) {
    return '';
  }
}

// res.json bisa null walau body berisi JSON (content-type tidak standar),
// jadi fallback ke body yang sudah di-decode.
function responseJson(res) {
  try {
    if (res && res.json) return res.json;
    const text = decodeBytes(res && res.body ? res.body : '').trim();
    return text ? JSON.parse(text) : null;
  } catch (e) {
    return null;
  }
}

// Tulis/update baris koleksi `pengaturan` (field `nilai` bertipe JSON).
// Dipakai bersama oleh waktu sinkron terakhir dan status error.
function setSetting(app, key, value) {
  try {
    const kunci = String(key).replace(/"/g, '');
    let r;
    try {
      r = app.findFirstRecordByFilter('pengaturan', 'kunci = "' + kunci + '"');
    } catch (_) {
      r = null;
    }
    if (!r) {
      r = new Record(app.findCollectionByNameOrId('pengaturan'));
      r.set('kunci', kunci);
    }
    r.set('nilai', value);
    app.save(r);
    return r;
  } catch (e) {
    console.log('[sheets] gagal simpan pengaturan', key, String(e));
    return null;
  }
}

function saveLastSync(app, value) {
  return setSetting(app, 'sheets_last_sync', value);
}

// Simpan kegagalan sinkron terakhir sebagai objek JSON: { message, at }.
// UI Pengaturan menampilkannya sebagai peringatan (+ waktu WITA).
function saveSyncError(app, message, at) {
  const clean = String(message || 'Gagal sinkron ke Google Sheets').replace(/\s+/g, ' ').trim().slice(0, 500);
  return setSetting(app, 'sheets_last_error', { message: clean, at: Number(at) || Date.now() });
}

// Sinkron berhasil → hapus peringatan lama (tidak menulis ulang bila kosong).
function clearSyncError(app) {
  try {
    const r = app.findFirstRecordByFilter('pengaturan', 'kunci = "sheets_last_error"');
    const v = r.get('nilai');
    if (v === '' || v === null || v === undefined) return r;
  } catch (_) {}
  return setSetting(app, 'sheets_last_error', '');
}

function postWebhook(url, token, body) {
  return $http.send({
    url,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + token
    },
    body,
    timeout: 45
  });
}

function send(app, url, token) {
  const allModules = collectModules(app);
  // Jangan kirim modul kosong. Selain mengurangi beban, ini mencegah
  // Apps Script versi lama menghapus tab yang sudah tidak punya data di web.
  const modules = allModules.filter(m => (m.rows || []).length > 0);
  const skippedEmpty = allModules.length - modules.length;
  let totalRows = 0;
  for (const m of modules) totalRows += (m.rows || []).length;
  console.log('[sheets] kirim', modules.length, 'modul,', totalRows, 'baris,', skippedEmpty, 'modul kosong dilewati');

  if (!modules.length) {
    console.log('[sheets] tidak ada data; Sheets tidak diubah');
    return { skipped: true, modules, allModules, skippedEmpty, res: null };
  }

  const body = JSON.stringify({ token, modules, retention: true });
  let res;
  try {
    res = postWebhook(url, token, body);
  } catch (e) {
    // Jaringan ke Google kadang gagal sesaat (TLS handshake timeout).
    // Kirim ulang sekali; operasi tulis Sheets bersifat idempoten.
    console.log('[sheets] percobaan pertama gagal, ulangi:', String(e));
    res = postWebhook(url, token, body);
  }
  return { skipped: false, res, modules, allModules, skippedEmpty };
}

module.exports = {
  witaString,
  witaDateOnly,
  witaTimeOnly,
  nilaiPengaturan,
  sheetsConfig,
  nameOf,
  collectModule,
  rekapAbsenModule,
  collectModules,
  decodeBytes,
  bodySnippet,
  responseJson,
  setSetting,
  saveLastSync,
  saveSyncError,
  clearSyncError,
  send
};
