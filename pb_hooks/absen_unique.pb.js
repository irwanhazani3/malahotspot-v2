/// <reference path="../pb_data/types.d.ts" />

// Satu absen per teknisi per hari (WITA). Berlaku untuk semua jalur:
// QR, auto-Tugas, form Izin/Sakit mandiri, dan input admin.
// Catatan: JSVM tidak membagikan fungsi top-level antar callback, jadi semua
// helper diakses lewat require di dalam masing-masing handler.

onRecordCreateRequest((e) => {
  try {
    const absen = require(__hooks + '/lib/absen.js');
    if (absen.collectionNameOf(e) !== 'absen_hadir') { e.next(); return; }
    absen.validateAbsenUnique(e.app, e.record, '');
  } catch (err) {
    if (err instanceof BadRequestError) throw err;
    console.log('[absen unik create]', String(err));
  }
  e.next();
});

onRecordUpdateRequest((e) => {
  try {
    const absen = require(__hooks + '/lib/absen.js');
    if (absen.collectionNameOf(e) !== 'absen_hadir') { e.next(); return; }
    if (absen.needsDuplicateCheck(e.record)) {
      absen.validateAbsenUnique(e.app, e.record, e.record.id);
    }
  } catch (err) {
    if (err instanceof BadRequestError) throw err;
    console.log('[absen unik update]', String(err));
  }
  e.next();
});
