// Helper tugas berpasangan: satu teknisi utama + opsional satu partner.
// Modul murni supaya bisa diuji tanpa PocketBase; di-require di dalam handler.

const TASK_COLLECTIONS = ['layanan_gangguan', 'pemasangan', 'perbaikan'];

function primaryField(col) {
  return col === 'perbaikan' ? 'teknisi' : 'ditugaskan_ke';
}
function partnerField() {
  return 'teknisi_pendamping';
}
function value(rec, field) {
  if (!rec) return '';
  if (typeof rec.getString === 'function') return rec.getString(field) || '';
  return rec[field] === null || rec[field] === undefined ? '' : String(rec[field]);
}
function cleanId(v) {
  return String(v || '').replace(/"/g, '');
}

// Semua teknisi yang terlibat dalam tugas (utama + partner), tanpa duplikat.
function personIds(rec, col) {
  const out = [];
  for (const f of [primaryField(col), partnerField()]) {
    const id = cleanId(value(rec, f));
    if (id && out.indexOf(id) === -1) out.push(id);
  }
  return out;
}
function isParticipant(rec, col, uid) {
  const id = cleanId(uid);
  return !!id && personIds(rec, col).indexOf(id) !== -1;
}

// Partner wajib teknisi aktif, berbeda dari teknisi utama (bukan admin).
function validatePartner(app, rec, col) {
  const partner = cleanId(value(rec, partnerField()));
  if (!partner) return;
  if (partner === cleanId(value(rec, primaryField(col)))) {
    throw new BadRequestError('Partner tidak boleh sama dengan teknisi utama');
  }
  let u;
  try { u = app.findRecordById('users', partner); }
  catch (_) { throw new BadRequestError('Teknisi pendamping tidak valid'); }
  if (!u) throw new BadRequestError('Teknisi pendamping tidak valid');
  if (u.getBool('aktif') === false) throw new BadRequestError('Teknisi pendamping nonaktif');
  if (u.getString('role') !== 'teknisi') throw new BadRequestError('Partner harus berrole teknisi');
}

// Dipakai UI untuk menampilkan tugas milik utama ATAU partner.
function taskFilter(col, uid) {
  const id = cleanId(uid);
  if (!id) return 'diarsipkan = false';
  return `((${primaryField(col)} = "${id}") || (${partnerField()} = "${id}")) && diarsipkan = false`;
}

// Saat status mulai berjalan, absen 'Tugas' dibuat untuk utama dan partner.
// Hook after-update-success tidak membawa auth, jadi penentuan target
// dilakukan dari record: hanya teknisi utama dan partner yang tercantum.
// (Perubahan status sendiri sudah dibatasi hook akses untuk teknisi terkait.)
function absenTargets(rec, col, auth) {
  const ids = personIds(rec, col);
  if (!ids.length) return [];
  if (!auth) return ids;
  const uid = auth.id;
  const role = typeof auth.getString === 'function' ? auth.getString('role') : (auth.role || '');
  if (role !== 'admin' && uid && !isParticipant(rec, col, uid)) return [];
  return ids;
}

module.exports = {
  TASK_COLLECTIONS,
  primaryField,
  partnerField,
  personIds,
  isParticipant,
  validatePartner,
  taskFilter,
  absenTargets
};
