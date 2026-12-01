// Helper sinkron Google Sheets — di-require DI DALAM callback hook.
// Data dikirim sebagai upsert (dengan kolom id); modul kosong tidak dikirim
// agar baris lama di spreadsheet tidak terhapus.
// PocketBase JSVM tidak membagikan variabel top-level antar handler.

function pad2(n) {
  return String(n).padStart(2, '0');
}

// Nilai tanggal PocketBase bisa berupa timestamp UTC ber-Z, tanggal
// date-only, atau jam dinding WITA tanpa zona (selesai_pada). String tanpa
// penanda zona dianggap WITA agar tidak bergeser satu hari.
function witaParts(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
  }
  const s = String(v).trim();
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/.exec(s);
  if (m) {
    return {
      date: `${m[1]}-${m[2]}-${m[3]}`,
      time: `${m[4] || '00'}:${m[5] || '00'}`,
      year: Number(m[1]),
      month: m[2],
      day: m[3],
      hour: m[4] || '00',
      minute: m[5] || '00'
    };
  }
  const d = v instanceof Date ? v : new Date(s);
  if (isNaN(d.getTime())) return null;
  const w = new Date(d.getTime() + 8 * 3600 * 1000);
  return {
    date: `${w.getUTCFullYear()}-${pad2(w.getUTCMonth() + 1)}-${pad2(w.getUTCDate())}`,
    time: `${pad2(w.getUTCHours())}:${pad2(w.getUTCMinutes())}`,
    year: w.getUTCFullYear(),
    month: pad2(w.getUTCMonth() + 1),
    day: pad2(w.getUTCDate()),
    hour: pad2(w.getUTCHours()),
    minute: pad2(w.getUTCMinutes())
  };
}

function witaString(v) {
  const p = witaParts(v);
  if (!p) return v === null || v === undefined ? '' : String(v);
  const hasTime = v instanceof Date || typeof v === 'number' || /[ T]\d{2}:\d{2}/.test(String(v));
  return hasTime ? `${p.date} ${p.time}` : p.date;
}

// Absen memakai tanggal date-only dan jam HH:MM (WITA) agar kolom Sheets
// tidak mengulang tanggal di jam_masuk. Nama header sengaja tidak diubah:
// Apps Script v2 mencocokkan kolom lama berdasarkan header.
function witaDateOnly(v) {
  const p = witaParts(v);
  if (p) return p.date;
  return v === null || v === undefined ? '' : String(v).slice(0, 10);
}

function witaTimeOnly(v) {
  const p = witaParts(v);
  if (p) return p.time;
  return v === null || v === undefined ? '' : String(v);
}

// Bulan operasional WITA (YYYY-MM) untuk memisahkan rekap per bulan.
function witaMonthOf(v) {
  const p = witaParts(v);
  return p ? `${p.year}-${p.month}` : '';
}

function currentMonthWita() {
  return witaMonthOf(new Date().toISOString());
}

function isMonth(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!m) return false;
  const bulan = Number(m[2]);
  return bulan >= 1 && bulan <= 12;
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
function settingValueOf(app, kunci, defVal) {
  try {
    if (!app || typeof app.findFirstRecordByFilter !== 'function') return defVal;
    const r = app.findFirstRecordByFilter('pengaturan', `kunci = "${kunci}"`);
    if (!r) return defVal;
    const v = typeof r.get === 'function' ? r.get('nilai') : r.getString('nilai');
    return nilaiPengaturan(v, defVal);
  } catch (e) { return defVal; }
}

function batasSiangOf(app) {
  const s = settingValueOf(app, 'jam_batas_siang', '12:00');
  return /^\d{2}:\d{2}$/.test(s) ? s : '12:00';
}

function jamLemburOf(app) {
  const s = settingValueOf(app, 'jam_mulai_lembur', '17:00');
  return /^\d{2}:\d{2}$/.test(s) ? s : '17:00';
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
// Sheet dipisah per bulan (`Rekap Absen YYYY-MM`) agar bulan lama tidak
// tertimpa saat bulan berganti.
function fetchAll(app, name, filter) {
  try {
    return app.findRecordsByFilter(name, filter || 'diarsipkan = false', '', 5000, 0);
  } catch (e) {
    console.log('[sheets] skip', name, String(e));
    return [];
  }
}

function moduleFromRecords(app, name, headers, mapFn, recs) {
  const rows = [];
  for (const r of recs || []) {
    const row = mapFn(r);
    // ID dipakai Apps Script untuk mencocokkan baris (upsert), sehingga
    // data yang sudah ada di spreadsheet tidak perlu dihapus.
    row.push(r.id);
    rows.push(row);
  }
  return { koleksi: name, nama: name, headers: headers.concat(['id']), rows };
}

function sesiOfRecord(r, batas) {
  const ket = r.getString('keterangan') || '';
  if (ket === 'Izin' || ket === 'Sakit') return ket;
  return sesiAbsen(r, batas);
}

function rekapAbsenModule(app, ym, opts) {
  const bulan = isMonth(ym) ? ym : currentMonthWita();
  const lastDay = new Date(Date.UTC(Number(bulan.slice(0, 4)), Number(bulan.slice(5, 7)), 0)).getUTCDate();
  const headers = ['nama'];
  // Awalan "Tgl" mencegah Sheets mengubah "01" menjadi angka 1.
  for (let d = 1; d <= 31; d++) headers.push('Tgl ' + pad2(d));
  headers.push('id');

  const batas = (opts && opts.batas) || batasSiangOf(app);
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

  const absen = opts && opts.absen ? opts.absen : fetchAll(app, 'absen_hadir', 'diarsipkan = false');
  for (const r of absen) {
    if (witaMonthOf(r.getString('tanggal')) !== bulan) continue;
    const uid = r.getString('teknisi');
    if (!uid) continue;
    const day = String(witaDateOnly(r.getString('tanggal'))).slice(8, 10);
    if (!/^\d{2}$/.test(day) || Number(day) > lastDay) continue;
    if (!people[uid]) people[uid] = { nama: nameOf(app, 'users', uid), days: {}, id: uid };
    const status = r.getString('keterangan') || r.getString('metode') || 'Hadir';
    const jam = witaTimeOnly(r.getString('jam_masuk'));
    const sesi = sesiOfRecord(r, batas);
    const cell = status === 'Hadir' || sesi === status
      ? `${sesi}${jam ? ' ' + jam : ''}`
      : `${sesi} ${status}${jam ? ' ' + jam : ''}`;
    const old = people[uid].days[day];
    people[uid].days[day] = old && old !== cell ? `${old} | ${cell}` : cell;
  }

  const rows = Object.keys(people).sort((a, b) =>
    String(people[a].nama).localeCompare(String(people[b].nama)))
    .map(uid => {
      const p = people[uid];
      const row = [p.nama];
      for (let d = 1; d <= 31; d++) {
        const key = pad2(d);
        row.push(d <= lastDay ? (p.days[key] || '') : '');
      }
      row.push(p.id);
      return row;
    });

  return {
    koleksi: 'rekap_absen_' + bulan.replace('-', '_'),
    nama: 'Rekap Absen ' + bulan,
    headers,
    rows
  };
}

// ---- Rekap bulanan operasional (satu sheet per bulan) ----
// Header panjang dengan kategori agar semua data bulan itu berada di satu
// tab, sementara bulan lain tetap terpisah di tab masing-masing.
const REKAP_BULANAN_HEADERS = [
  'Kategori', 'Tanggal', 'Modul', 'Nama/Pelanggan', 'Petugas', 'Status',
  'Info', 'Jumlah', 'Satuan', 'Stok', 'Stok Minimum'
];

function floatOf(r, key) {
  try {
    if (typeof r.getFloat === 'function') return Number(r.getFloat(key) || 0);
    const v = Number(r.getString(key));
    return isNaN(v) ? 0 : v;
  } catch (e) { return 0; }
}

function petugasTugas(app, r, field) {
  const utama = nameOf(app, 'users', r.getString(field || 'ditugaskan_ke'));
  const pend = nameOf(app, 'users', r.getString('teknisi_pendamping'));
  return pend && pend !== utama ? `${utama} + ${pend}` : utama;
}

function infoOfRecord(r) {
  return r.getString('keluhan') || r.getString('tindakan') || r.getString('keterangan') || '';
}

function completionOf(r) {
  const s = r.getString('selesai_pada');
  if (s) return s;
  return r.getString('status') === 'Selesai' ? r.getString('diubah_pada') : '';
}

function isLemburValue(v, jamLembur) {
  const p = witaParts(v);
  return !!p && p.time >= jamLembur;
}

function satuanOf(app, id) {
  try {
    const r = app.findRecordById('inventaris_non_perangkat', id);
    return r ? r.getString('satuan') : '';
  } catch (e) { return ''; }
}

function addMonth(set, v) {
  const m = witaMonthOf(v);
  if (m) set[m] = true;
}

function collectMonths(data, nowYm) {
  const set = {};
  set[nowYm] = true;
  for (const r of data.absen_hadir || []) addMonth(set, r.getString('tanggal'));
  for (const r of data.mutasi_inventaris || []) addMonth(set, r.getString('tanggal'));
  for (const r of data.pelanggan || []) addMonth(set, r.getString('dibuat_pada'));
  for (const r of data.inventaris_perangkat || []) addMonth(set, r.getString('dibuat_pada'));
  const taskDefs = [
    ['layanan_gangguan', 'dibuat_pada'],
    ['pemasangan', 'tanggal'],
    ['perbaikan', 'tanggal']
  ];
  for (const def of taskDefs) {
    for (const r of data[def[0]] || []) {
      addMonth(set, r.getString(def[1]));
      if (r.getString('status') === 'Selesai') addMonth(set, completionOf(r));
    }
  }
  return Object.keys(set).sort().reverse();
}

function buildRekapBulanan(app, data, ym, nowYm, opts) {
  const jamLembur = opts.jamLembur || '17:00';
  const batas = opts.batas || '12:00';
  const rows = [];

  // --- Absensi: ringkasan per teknisi ---
  const absenRecs = (data.absen_hadir || []).filter(r => witaMonthOf(r.getString('tanggal')) === ym);
  const people = {};
  for (const r of absenRecs) {
    const uid = r.getString('teknisi');
    if (!uid) continue;
    if (!people[uid]) people[uid] = { id: uid, nama: nameOf(app, 'users', uid), pagi: 0, siang: 0, izin: 0, sakit: 0, hadir: 0, total: 0 };
    const p = people[uid];
    const sesi = sesiOfRecord(r, batas);
    if (sesi === 'Pagi') { p.pagi++; p.hadir++; }
    else if (sesi === 'Siang') { p.siang++; p.hadir++; }
    else if (sesi === 'Izin') p.izin++;
    else if (sesi === 'Sakit') p.sakit++;
    else p.hadir++;
    p.total++;
  }
  const absenSummary = Object.keys(people).map(k => people[k])
    .sort((a, b) => String(a.nama).localeCompare(String(b.nama)));
  let totalHadir = 0;
  let totalIzinSakit = 0;
  for (const p of absenSummary) {
    totalHadir += p.hadir;
    totalIzinSakit += p.izin + p.sakit;
    rows.push([
      'Absen Teknisi', ym, 'Absen', p.nama, '', 'Rekap',
      `Pagi ${p.pagi} · Siang ${p.siang} · Hadir ${p.hadir} · Izin ${p.izin} · Sakit ${p.sakit}`,
      p.total, '', '', '', 'absen:' + p.id
    ]);
  }

  // --- Tugas masuk bulan ini ---
  const taskDefs = [
    ['layanan_gangguan', 'Gangguan', 'dibuat_pada', 'ditugaskan_ke'],
    ['pemasangan', 'Pemasangan', 'tanggal', 'ditugaskan_ke'],
    ['perbaikan', 'Perbaikan', 'tanggal', 'teknisi']
  ];
  const selesai = [];
  const seenSelesai = {};
  let lemburCount = 0;
  for (const def of taskDefs) {
    const nama = def[0];
    const label = def[1];
    const dateField = def[2];
    const personField = def[3];
    for (const r of data[nama] || []) {
      const tanggal = r.getString(dateField);
      if (witaMonthOf(tanggal) === ym) {
        rows.push([
          'Tugas', witaString(tanggal), label,
          nameOf(app, 'pelanggan', r.getString('pelanggan')),
          petugasTugas(app, r, personField), r.getString('status'), infoOfRecord(r),
          '', '', '', '', `tugas:${nama}:${r.id}`
        ]);
      }

      if (r.getString('status') !== 'Selesai') continue;
      const kapan = completionOf(r) || tanggal;
      if (witaMonthOf(kapan) !== ym) continue;
      const key = `${nama}:${r.id}`;
      if (seenSelesai[key]) continue;
      seenSelesai[key] = true;
      selesai.push({ r, nama, label, personField, kapan });
      rows.push([
        'Tugas Selesai', witaString(kapan), label,
        nameOf(app, 'pelanggan', r.getString('pelanggan')),
        petugasTugas(app, r, personField), 'Selesai', infoOfRecord(r),
        '', '', '', '', `selesai:${nama}:${r.id}`
      ]);
    }
  }

  // --- Lembur: tugas selesai pada/atau setelah jam mulai lembur ---
  for (const s of selesai) {
    if (!isLemburValue(s.kapan, jamLembur)) continue;
    lemburCount++;
    rows.push([
      'Lembur', witaString(s.kapan), s.label,
      nameOf(app, 'pelanggan', s.r.getString('pelanggan')),
      petugasTugas(app, s.r, s.personField), 'Lembur', infoOfRecord(s.r),
      '', '', '', '', `lembur:${s.nama}:${s.r.id}`
    ]);
  }

  // --- Pelanggan baru ---
  let pelangganBaruCount = 0;
  for (const r of data.pelanggan || []) {
    const dibuat = r.getString('dibuat_pada');
    if (witaMonthOf(dibuat) !== ym) continue;
    pelangganBaruCount++;
    const info = [r.getString('nowa'), r.getString('keterangan_lokasi')].filter(Boolean).join(' · ');
    rows.push([
      'Pelanggan Baru', witaString(dibuat), 'Pelanggan', r.getString('nama'), '', 'Baru',
      info, '', '', '', '', 'pelanggan:' + r.id
    ]);
  }

  // --- Mutasi stok ---
  let mutasiCount = 0;
  for (const r of data.mutasi_inventaris || []) {
    const tanggal = r.getString('tanggal');
    if (witaMonthOf(tanggal) !== ym) continue;
    mutasiCount++;
    const jenis = r.getString('jenis');
    const arah = jenis === 'Penyesuaian' && r.getString('arah_penyesuaian')
      ? ` (${r.getString('arah_penyesuaian')})` : '';
    const barangId = r.getString('barang');
    rows.push([
      'Mutasi Stok', witaString(tanggal), 'Mutasi',
      nameOf(app, 'inventaris_non_perangkat', barangId, 'nama_barang'),
      nameOf(app, 'users', r.getString('dicatat_oleh')), jenis + arah,
      r.getString('keterangan'), floatOf(r, 'jumlah'), satuanOf(app, barangId),
      '', '', 'mutasi:' + r.id
    ]);
  }

  // --- Perangkat baru ---
  let perangkatBaruCount = 0;
  for (const r of data.inventaris_perangkat || []) {
    const dibuat = r.getString('dibuat_pada');
    if (witaMonthOf(dibuat) !== ym) continue;
    perangkatBaruCount++;
    const info = [r.getString('tipe'), r.getString('sn_serial')].filter(Boolean).join(' · ');
    rows.push([
      'Perangkat Baru', witaString(dibuat), 'Inventaris', r.getString('nama'),
      r.getString('lokasi_pemegang'), r.getString('kondisi'), info,
      '', '', '', '', 'perangkat:' + r.id
    ]);
  }

  // --- Snapshot kondisi perangkat & stok kritis hanya untuk bulan berjalan.
  // Bulan historis tetap menyimpan nilai terakhir saat bulan itu masih aktif.
  let stokKritisCount = 0;
  if (ym === nowYm) {
    const kondisi = {};
    let totalPerangkat = 0;
    for (const r of data.inventaris_perangkat || []) {
      const k = r.getString('kondisi') || 'Tanpa kondisi';
      kondisi[k] = (kondisi[k] || 0) + 1;
      totalPerangkat++;
    }
    if (totalPerangkat > 0) {
      const urutan = ['Baik', 'Terpasang', 'Rusak', 'Nonaktif', 'Cabutan']
        .concat(Object.keys(kondisi).filter(k => !['Baik', 'Terpasang', 'Rusak', 'Nonaktif', 'Cabutan'].includes(k)));
      for (const k of urutan) {
        const jumlah = kondisi[k] || 0;
        rows.push([
          'Kondisi Perangkat', ym, 'Inventaris', '', '', k,
          `${jumlah} unit`, jumlah, '', '', '', 'kondisi:' + k
        ]);
      }
    }

    for (const r of data.inventaris_non_perangkat || []) {
      const minimum = floatOf(r, 'stok_minimum');
      const stok = floatOf(r, 'stok');
      const kritis = minimum > 0 && stok <= minimum;
      if (kritis) stokKritisCount++;
      const kurang = Math.max(0, minimum - stok);
      rows.push([
        kritis ? 'Stok Kritis' : 'Stok Aman', ym, 'Inventaris',
        r.getString('nama_barang'), '',
        kritis ? (kurang > 0 ? 'Kurang ' + kurang : 'Pada batas') : 'Aman',
        r.getString('keterangan'), '', r.getString('satuan'), stok, minimum, 'stok:' + r.id
      ]);
    }
  }

  // Ringkasan KPI diletakkan di atas hanya jika bulan itu punya data.
  if (rows.length) {
    const kpi = [
      ['Absen', absenRecs.length, `${totalHadir} hadir · ${totalIzinSakit} izin/sakit`],
      ['Tugas Masuk', rows.filter(x => x[0] === 'Tugas').length, 'Gangguan, pemasangan, perbaikan'],
      ['Tugas Selesai', selesai.length, `${lemburCount} dikerjakan pada jam lembur`],
      ['Lembur', lemburCount, `Mulai ${jamLembur} WITA`],
      ['Pelanggan Baru', pelangganBaruCount, 'Terdaftar bulan ini'],
      ['Mutasi Stok', mutasiCount, 'Pengadaan / pemakaian / penyesuaian'],
      ['Perangkat Baru', perangkatBaruCount, 'Masuk inventaris bulan ini'],
      ['Stok Kritis', stokKritisCount, 'Stok ≤ stok minimum saat ini']
    ];
    const kpiRows = kpi.map(k => [
      'Ringkasan', ym, k[0], '', '', '', k[2], k[1], '', '', '', 'kpi:' + k[0].toLowerCase().replace(/\s+/g, '_')
    ]);
    rows.unshift.apply(rows, kpiRows);
  }

  return {
    koleksi: 'rekap_' + ym.replace('-', '_'),
    nama: 'Rekap ' + ym,
    headers: REKAP_BULANAN_HEADERS.concat(['id']),
    rows
  };
}

function collectModule(app, name, headers, mapFn) {
  return moduleFromRecords(app, name, headers, mapFn, fetchAll(app, name, 'diarsipkan = false'));
}

function collectModules(app) {
  const defs = [
    ['pelanggan',
      ['nama', 'nowa', 'sn_perangkat', 'koneksi', 'vlan', 'teknisi', 'keterangan_lokasi', 'link_maps'],
      r => [r.getString('nama'), r.getString('nowa'), r.getString('sn_perangkat'), r.getString('koneksi'), r.getString('vlan'), nameOf(app, 'users', r.getString('teknisi')), r.getString('keterangan_lokasi'), r.getString('link_maps')]],
    ['layanan_gangguan',
      ['pelanggan', 'keluhan', 'status', 'ditugaskan_ke', 'teknisi_pendamping'],
      r => [nameOf(app, 'pelanggan', r.getString('pelanggan')), r.getString('keluhan'), r.getString('status'), nameOf(app, 'users', r.getString('ditugaskan_ke')), nameOf(app, 'users', r.getString('teknisi_pendamping'))]],
    ['absen_hadir',
      ['teknisi', 'tanggal', 'jam_masuk', 'keterangan', 'metode', 'alasan', 'dicatat_oleh'],
      r => [nameOf(app, 'users', r.getString('teknisi')), witaDateOnly(r.getString('tanggal')), witaTimeOnly(r.getString('jam_masuk')), r.getString('keterangan'), r.getString('metode'), r.getString('alasan'), nameOf(app, 'users', r.getString('dicatat_oleh'))]],
    ['perbaikan',
      ['pelanggan', 'gangguan', 'tanggal', 'teknisi', 'teknisi_pendamping', 'tindakan', 'status'],
      r => [nameOf(app, 'pelanggan', r.getString('pelanggan')), r.getString('gangguan'), witaString(r.getString('tanggal')), nameOf(app, 'users', r.getString('teknisi')), nameOf(app, 'users', r.getString('teknisi_pendamping')), r.getString('tindakan'), r.getString('status')]],
    ['inventaris_perangkat',
      ['nama', 'tipe', 'sn_serial', 'kondisi', 'lokasi_pemegang', 'keterangan'],
      r => [r.getString('nama'), r.getString('tipe'), r.getString('sn_serial'), r.getString('kondisi'), r.getString('lokasi_pemegang'), r.getString('keterangan')]],
    ['inventaris_non_perangkat',
      ['nama_barang', 'satuan', 'stok', 'stok_minimum', 'keterangan'],
      r => [r.getString('nama_barang'), r.getString('satuan'), r.getFloat('stok'), r.getFloat('stok_minimum'), r.getString('keterangan')]],
    ['pemasangan',
      ['pelanggan', 'tanggal', 'status', 'ditugaskan_ke', 'teknisi_pendamping'],
      r => [nameOf(app, 'pelanggan', r.getString('pelanggan')), witaString(r.getString('tanggal')), r.getString('status'), nameOf(app, 'users', r.getString('ditugaskan_ke')), nameOf(app, 'users', r.getString('teknisi_pendamping'))]],
    ['mutasi_inventaris',
      ['barang', 'jenis', 'jumlah', 'stok_sebelum', 'stok_sesudah', 'tanggal', 'referensi_modul', 'referensi_id', 'keterangan', 'dicatat_oleh'],
      r => [nameOf(app, 'inventaris_non_perangkat', r.getString('barang'), 'nama_barang'), r.getString('jenis'), r.getFloat('jumlah'), r.getFloat('stok_sebelum'), r.getFloat('stok_sesudah'), witaString(r.getString('tanggal')), r.getString('referensi_modul'), r.getString('referensi_id'), r.getString('keterangan'), nameOf(app, 'users', r.getString('dicatat_oleh'))]]
  ];

  const data = {};
  const modules = [];
  for (const def of defs) {
    data[def[0]] = fetchAll(app, def[0], 'diarsipkan = false');
    modules.push(moduleFromRecords(app, def[0], def[1], def[2], data[def[0]]));
  }

  const nowYm = currentMonthWita();
  const batas = batasSiangOf(app);
  const jamLembur = jamLemburOf(app);
  const months = collectMonths(data, nowYm);

  for (const ym of months) {
    modules.push(buildRekapBulanan(app, data, ym, nowYm, { batas, jamLembur }));
  }
  for (const ym of months) {
    const punyaAbsen = (data.absen_hadir || []).some(r => witaMonthOf(r.getString('tanggal')) === ym);
    if (punyaAbsen || ym === nowYm) {
      modules.push(rekapAbsenModule(app, ym, { absen: data.absen_hadir, batas }));
    }
  }
  return modules;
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
  witaMonthOf,
  currentMonthWita,
  isMonth,
  nilaiPengaturan,
  sheetsConfig,
  nameOf,
  collectModule,
  rekapAbsenModule,
  collectMonths,
  buildRekapBulanan,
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
