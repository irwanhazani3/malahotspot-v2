/* Logika Rekap Bulanan — modul murni agar bisa diuji tanpa browser.
 * Dipakai oleh app.js melalui window.RekapBulanan dan oleh pb_tests/.
 * Semua tanggal operasional memakai zona WITA (UTC+8).
 */
(function(root, factory){
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RekapBulanan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function(){
  const WITA_OFFSET_MS = 8 * 3600 * 1000;
  const NAMA_BULAN = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const KONDISI_PERANGKAT = ['Baik','Terpasang','Rusak','Nonaktif','Cabutan'];

  const pad2 = (n) => String(n).padStart(2, '0');

  function isMonth(ym){
    const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
    if (!m) return false;
    const bulan = Number(m[2]);
    return bulan >= 1 && bulan <= 12;
  }

  // Nilai tanggal PocketBase bisa berupa:
  // - timestamp UTC ber-Z ("2026-12-02T07:00:00.000Z")
  // - tanggal date-only ("2026-12-02 00:00:00")
  // - teks WITA tanpa zona ("2026-12-02 17:05:00", mis. selesai_pada)
  // String tanpa penanda zona dianggap jam dinding WITA.
  function parseValue(v){
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v === 'number') { const d = new Date(v); return isNaN(d.getTime()) ? null : d; }
    const s = String(v).trim();
    if (!s) return null;
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (m) return new Date(`${s}T00:00:00+08:00`);
    m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s);
    if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || '00'}+08:00`);
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }

  function witaParts(v){
    const d = parseValue(v);
    if (!d) return null;
    const w = new Date(d.getTime() + WITA_OFFSET_MS);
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

  function witaDate(v){ const p = witaParts(v); return p ? p.date : ''; }
  function witaTime(v){ const p = witaParts(v); return p ? p.time : ''; }

  function currentMonthWita(now){
    const d = now === undefined ? new Date() : parseValue(now);
    if (!d) return '';
    const w = new Date(d.getTime() + WITA_OFFSET_MS);
    return `${w.getUTCFullYear()}-${pad2(w.getUTCMonth() + 1)}`;
  }

  function shiftMonth(ym, delta){
    if (!isMonth(ym)) return '';
    let year = Number(ym.slice(0, 4));
    let month = Number(ym.slice(5, 7)) + Number(delta || 0);
    year += Math.floor((month - 1) / 12);
    month = ((month - 1) % 12 + 12) % 12 + 1;
    return `${year}-${pad2(month)}`;
  }

  function toPbUtc(d){
    if (!d || isNaN(d.getTime())) return '';
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}.000Z`;
  }

  function monthMeta(ym){
    if (!isMonth(ym)) throw new Error('Bulan rekap tidak valid');
    const year = Number(ym.slice(0, 4));
    const month = Number(ym.slice(5, 7));
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const first = `${ym}-01`;
    const last = `${ym}-${pad2(days)}`;
    const start = new Date(`${first}T00:00:00+08:00`);
    const nextYm = shiftMonth(ym, 1);
    const end = new Date(`${nextYm}-01T00:00:00+08:00`);
    return {
      ym,
      year,
      month,
      days,
      label: `${NAMA_BULAN[month - 1]} ${year}`,
      first,
      last,
      startWita: `${first} 00:00:00`,
      endWita: `${last} 23:59:59`,
      startUtc: toPbUtc(start),
      endUtc: toPbUtc(end)
    };
  }

  function sesiOf(absen, batasSiang){
    const ket = String((absen && absen.keterangan) || '');
    if (ket === 'Izin' || ket === 'Sakit') return ket;
    const batas = /^\d{2}:\d{2}$/.test(String(batasSiang || '')) ? String(batasSiang) : '12:00';
    const jam = witaTime(absen && absen.jam_masuk) || witaTime(absen && absen.tanggal);
    if (!jam) return 'Hadir';
    return jam < batas ? 'Pagi' : 'Siang';
  }

  function personName(rec, field){
    const ex = rec && rec.expand && rec.expand[field];
    if (ex && !Array.isArray(ex)) return ex.nama || ex.email || ex.id || '';
    if (Array.isArray(ex) && ex.length) return ex.map(x => x && (x.nama || x.email || x.id)).filter(Boolean).join(', ');
    return '';
  }

  function summarizeAbsen(items, opts){
    const batas = (opts && opts.batasSiang) || '12:00';
    const people = {};
    (items || []).forEach(it => {
      const uid = String((it && it.teknisi) || '');
      if (!uid) return;
      const nama = personName(it, 'teknisi') || uid;
      if (!people[uid]) {
        people[uid] = { id: uid, nama, pagi: 0, siang: 0, izin: 0, sakit: 0, hadir: 0, total: 0, days: {} };
      }
      const p = people[uid];
      const sesi = sesiOf(it, batas);
      const jam = witaTime(it.jam_masuk);
      if (sesi === 'Pagi') { p.pagi++; p.hadir++; }
      else if (sesi === 'Siang') { p.siang++; p.hadir++; }
      else if (sesi === 'Izin') p.izin++;
      else if (sesi === 'Sakit') p.sakit++;
      else p.hadir++;
      p.total++;
      const tanggalParts = witaParts(it.tanggal);
      const day = tanggalParts ? tanggalParts.day : '';
      if (day) {
        const cell = sesi === 'Izin' || sesi === 'Sakit'
          ? `${sesi}${jam ? ' ' + jam : ''}`
          : `${sesi}${jam ? ' ' + jam : ''}`;
        p.days[day] = p.days[day] ? `${p.days[day]} | ${cell}` : cell;
      }
    });
    return Object.values(people).sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
  }

  function countByStatus(items){
    const out = {};
    (items || []).forEach(it => {
      const s = String((it && it.status) || 'Tanpa status');
      out[s] = (out[s] || 0) + 1;
    });
    return out;
  }

  function summarizeMutasi(items){
    const byBarang = {};
    (items || []).forEach(m => {
      const bid = String((m && m.barang) || '');
      if (!bid) return;
      if (!byBarang[bid]) {
        byBarang[bid] = {
          id: bid,
          nama: (m.expand && m.expand.barang && m.expand.barang.nama_barang) || bid,
          satuan: (m.expand && m.expand.barang && m.expand.barang.satuan) || '',
          masuk: 0, keluar: 0, penyesuaian: 0, transaksi: 0
        };
      }
      const row = byBarang[bid];
      const jumlah = Number(m.jumlah || 0);
      row.transaksi++;
      if (m.jenis === 'Pengadaan') row.masuk += jumlah;
      else if (m.jenis === 'Pemakaian') row.keluar += jumlah;
      else if (m.jenis === 'Penyesuaian') {
        row.penyesuaian += String(m.arah_penyesuaian || '') === 'Kurang' ? -jumlah : jumlah;
      }
    });
    return Object.values(byBarang).sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
  }

  function isLembur(task, jamMulai){
    const batas = /^\d{2}:\d{2}$/.test(String(jamMulai || '')) ? String(jamMulai) : '17:00';
    const jam = witaTime(task && task.selesai_pada)
      || witaTime(task && task.diubah_pada)
      || witaTime(task && task.dibuat_pada);
    return !!jam && jam >= batas;
  }

  // Barang tanpa stok minimum (> 0) tidak dipantau, agar stok 0 yang memang
  // tidak punya batas minimum tidak terus muncul sebagai "kritis".
  function stokKritis(items){
    return (items || [])
      .filter(it => it && Number(it.stok_minimum) > 0)
      .filter(it => Number(it.stok || 0) <= Number(it.stok_minimum || 0))
      .map(it => ({
        id: it.id,
        nama: it.nama_barang || it.id,
        satuan: it.satuan || '',
        stok: Number(it.stok || 0),
        minimum: Number(it.stok_minimum || 0),
        kurang: Math.max(0, Number(it.stok_minimum || 0) - Number(it.stok || 0))
      }))
      .sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
  }

  function summarizePerangkat(items){
    const counts = {};
    KONDISI_PERANGKAT.forEach(k => { counts[k] = 0; });
    let total = 0;
    (items || []).forEach(it => {
      if (!it || it.diarsipkan) return;
      const k = String(it.kondisi || 'Tanpa kondisi');
      if (!Object.prototype.hasOwnProperty.call(counts, k)) counts[k] = 0;
      counts[k]++;
      total++;
    });
    return { total, counts, order: KONDISI_PERANGKAT.concat(Object.keys(counts).filter(k => !KONDISI_PERANGKAT.includes(k))) };
  }

  return {
    WITA_OFFSET_MS,
    NAMA_BULAN,
    KONDISI_PERANGKAT,
    pad2,
    isMonth,
    parseValue,
    witaParts,
    witaDate,
    witaTime,
    currentMonthWita,
    shiftMonth,
    monthMeta,
    sesiOf,
    summarizeAbsen,
    countByStatus,
    summarizeMutasi,
    isLembur,
    stokKritis,
    summarizePerangkat
  };
});
