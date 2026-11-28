/// <reference path="../pb_data/types.d.ts" />

// Teknisi mengambil gangguan -> ditugaskan ke dirinya, status Ditindaklanjuti,
// lalu Perbaikan dibuat otomatis (hook after-update di bawah).
// Admin yang menugaskan teknisi lewat form juga memicu Perbaikan yang sama.

routerAdd('POST', '/api/gangguan/{id}/ambil', (e) => {
  try {
    const auth = e.auth;
    if (!auth) return e.json(401, { message: 'Autentikasi diperlukan' });
    if (String(auth.getString('role') || '') !== 'teknisi') {
      return e.json(403, { message: 'Hanya teknisi yang dapat mengambil tugas' });
    }

    const g = require(__hooks + '/lib/gangguan.js');
    const id = e.request.pathValue('id');
    const rec = e.app.findRecordById('layanan_gangguan', id);
    if (rec.getBool('diarsipkan')) return e.json(400, { message: 'Gangguan sudah dinonaktifkan' });

    const current = rec.getString('ditugaskan_ke');
    if (current && current !== auth.id) {
      return e.json(400, { message: 'Gangguan sudah diambil teknisi lain' });
    }

    let perbaikan = g.findActivePerbaikan(e.app, id);
    if (!current) {
      rec.set('ditugaskan_ke', auth.id);
      rec.set('status', 'Ditindaklanjuti');
      e.app.save(rec); // hook after-update membuat Perbaikan bila belum ada
      perbaikan = g.findActivePerbaikan(e.app, id);
    }
    return e.json(200, { ok: true, gangguan: id, perbaikan: perbaikan ? perbaikan.id : '' });
  } catch (err) {
    console.log('[gangguan ambil]', String(err));
    return e.json(400, { message: err && err.message ? err.message : 'Gagal mengambil gangguan' });
  }
});

onRecordAfterUpdateSuccess((e) => {
  try {
    const col = e.record && e.record.collection ? e.record.collection().name : '';
    if (col === 'layanan_gangguan') {
      const g = require(__hooks + '/lib/gangguan.js');
      if (g.shouldAutoCreate(e.record.original(), e.record) && !g.findActivePerbaikan(e.app, e.record.id)) {
        const data = g.perbaikanData(e.record, e.record.getString('ditugaskan_ke'));
        const colPerbaikan = e.app.findCollectionByNameOrId('perbaikan');
        const r = new Record(colPerbaikan);
        for (const k of Object.keys(data)) r.set(k, data[k]);
        e.app.save(r);
      }
    }
  } catch (err) {
    console.log('[gangguan auto perbaikan]', String(err));
  }
  e.next();
});
