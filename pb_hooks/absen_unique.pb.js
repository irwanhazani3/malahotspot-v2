/// <reference path="../pb_data/types.d.ts" />

// Maksimal satu absen per sesi (Pagi/Siang) per teknisi per hari (WITA).
// Berlaku untuk semua jalur:
// QR, auto-Tugas, form Izin/Sakit mandiri, dan input admin.
// Catatan: JSVM tidak membagikan fungsi top-level antar callback, jadi semua
// helper diakses lewat require di dalam masing-masing handler.
// Penting: e.next() HARUS dipanggil di luar try, kalau tidak error dari
// hook berikutnya (misalnya aturan akses) akan tertelan dan request lolos.

onRecordCreateRequest((e) => {
  const absen = require(__hooks + '/lib/absen.js');
  if (absen.collectionNameOf(e) === 'absen_hadir') {
    try {
      absen.validateAbsenUnique(e.app, e.record, '', absen.batasSiang(e.app));
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      console.log('[absen unik create]', String(err));
    }
  }
  e.next();
});

onRecordUpdateRequest((e) => {
  const absen = require(__hooks + '/lib/absen.js');
  if (absen.collectionNameOf(e) === 'absen_hadir') {
    try {
      if (absen.needsDuplicateCheck(e.record)) {
        absen.validateAbsenUnique(e.app, e.record, e.record.id, absen.batasSiang(e.app));
      }
    } catch (err) {
      if (err instanceof BadRequestError) throw err;
      console.log('[absen unik update]', String(err));
    }
  }
  e.next();
});
