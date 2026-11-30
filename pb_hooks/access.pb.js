/// <reference path="../pb_data/types.d.ts" />

onRecordCreateRequest((e) => {
  try {
    const { authNonaktif, isAdminAuth } = require(__hooks + '/lib/auth_access.js');
    if (authNonaktif(e.auth)) throw new ForbiddenError('Akun nonaktif');
    const name = e.collection ? e.collection.name : '';
    const admin = isAdminAuth(e.auth);
    const uid = e.auth ? e.auth.id : '';
    if ((name === 'pengaturan' || name === 'pengaturan_rahasia' || name === 'gambar_logo') && !admin) throw new ForbiddenError('Pengaturan hanya admin');
    if (name === 'mutasi_inventaris') {
      const jenis = e.record.getString('jenis');
      if (jenis === 'Penyesuaian' && !admin) throw new ForbiddenError('Penyesuaian hanya admin');
    }
    if (name === 'layanan_gangguan' || name === 'pemasangan') {
      if (!admin && e.record.getString('ditugaskan_ke')) throw new ForbiddenError('Penugasan hanya oleh admin');
      if (!admin && e.record.getString('teknisi_pendamping')) throw new ForbiddenError('Partner hanya dapat ditetapkan teknisi utama/admin');
    }
    if (name === 'perbaikan') {
      if (!admin && e.record.getString('teknisi') && e.record.getString('teknisi') !== uid) throw new ForbiddenError('Teknisi ditentukan otomatis/admin');
      if (!admin && e.record.getString('teknisi_pendamping') && e.record.getString('teknisi') !== uid) throw new ForbiddenError('Partner hanya dapat ditetapkan teknisi utama/admin');
    }
  } catch (err) {
    if (err instanceof ForbiddenError || err instanceof BadRequestError) throw err;
    console.log('[access create]', String(err));
  }
  e.next();
});

onRecordUpdateRequest((e) => {
  try {
    const { authNonaktif, isAdminAuth } = require(__hooks + '/lib/auth_access.js');
    if (authNonaktif(e.auth)) throw new ForbiddenError('Akun nonaktif');
    const name = e.collection ? e.collection.name : '';
    const admin = isAdminAuth(e.auth);
    const uid = e.auth ? e.auth.id : '';
    if (name === 'riwayat') throw new ForbiddenError('Riwayat tidak dapat diubah');

    if (name === 'layanan_gangguan' || name === 'pemasangan') {
      const oldA = e.record.original().getString('ditugaskan_ke');
      const newA = e.record.getString('ditugaskan_ke');
      const oldP = e.record.original().getString('teknisi_pendamping');
      const newP = e.record.getString('teknisi_pendamping');
      if (oldA !== newA && !admin) throw new ForbiddenError('Penugasan hanya oleh admin');
      if (oldP !== newP && !admin && oldA !== uid) throw new ForbiddenError('Partner hanya diubah teknisi utama/admin');
      if (!admin) {
        if (uid !== oldA && uid !== oldP) throw new ForbiddenError('Hanya teknisi yang ditugaskan');
        if (name === 'pemasangan') {
          const oldPel = e.record.original().getString('pelanggan');
          const newPel = e.record.getString('pelanggan');
          if (oldPel !== newPel) throw new ForbiddenError('Pelanggan tidak dapat diubah langsung oleh teknisi. Ajukan usulan perubahan untuk persetujuan admin.');
        }
      }
    }
    if (name === 'perbaikan') {
      const oldT = e.record.original().getString('teknisi');
      const newT = e.record.getString('teknisi');
      const oldP = e.record.original().getString('teknisi_pendamping');
      const newP = e.record.getString('teknisi_pendamping');
      if (oldT !== newT && !admin) throw new ForbiddenError('Teknisi hanya diubah admin');
      if (oldP !== newP && !admin && oldT !== uid) throw new ForbiddenError('Partner hanya diubah teknisi utama/admin');
      if (!admin) {
        if (uid !== oldT && uid !== oldP) throw new ForbiddenError('Hanya teknisi terkait');
      }
    }
    if (['pelanggan', 'inventaris_perangkat', 'inventaris_non_perangkat'].includes(name)) {
      if (!admin) throw new ForbiddenError('Perubahan data master oleh teknisi harus melalui usulan');
    }
    if (name === 'users' && !admin) {
      // Teknisi boleh mengubah kata sandi sendiri lewat halaman Profil Saya.
      // Identitas dan hak akses hanya dapat diubah admin; perubahan nama wajib
      // lewat usulan yang disetujui admin.
      if (String(e.record.id) !== uid) throw new ForbiddenError('Hanya akun sendiri yang dapat diubah');
      const berubah = (f) => String(e.record.original().getString(f)) !== String(e.record.getString(f));
      if (berubah('nama')) throw new ForbiddenError('Nama hanya dapat diubah lewat usulan persetujuan admin');
      if (berubah('username')) throw new ForbiddenError('Identitas login hanya dapat diubah admin');
      if (berubah('role')) throw new ForbiddenError('Role hanya dapat diubah admin');
      if (e.record.original().getBool('aktif') !== e.record.getBool('aktif')) throw new ForbiddenError('Status aktif hanya dapat diubah admin');
    }
    if (name === 'mutasi_inventaris' && !admin) throw new ForbiddenError('Mutasi hanya dapat diubah admin');
    if (name === 'absen_hadir' && !admin) throw new ForbiddenError('Absen hanya dapat diubah admin');
    if ((name === 'pengaturan' || name === 'pengaturan_rahasia' || name === 'gambar_logo') && !admin) throw new ForbiddenError('Pengaturan hanya admin');
    if (name === 'usulan_perubahan') {
      if (!admin) {
        const pemohon = e.record.original().getString('pemohon');
        if (pemohon !== uid) throw new ForbiddenError('Tidak berhak');
        throw new ForbiddenError('Gunakan aksi tarik usulan');
      }
    }
  } catch (err) {
    if (err instanceof ForbiddenError || err instanceof BadRequestError) throw err;
    console.log('[access update]', String(err));
  }
  e.next();
});

// PocketBase 0.40 tampaknya tidak menegakkan `@request.auth.role = "admin"`
// pada list/view untuk collection ini, jadi tolak eksplisit di sini juga.
// (Rule collection tetap dipertahankan sebagai lapisan pertama.)
onRecordsListRequest((e) => {
  try {
    const { authNonaktif, isAdminAuth } = require(__hooks + '/lib/auth_access.js');
    const name = e.collection ? e.collection.name : '';
    if (name === 'pengaturan_rahasia' || name === 'riwayat') {
      if (authNonaktif(e.auth)) throw new ForbiddenError('Akun nonaktif');
      if (!isAdminAuth(e.auth)) throw new ForbiddenError('Data hanya untuk admin');
    }
  } catch (err) {
    if (err instanceof ForbiddenError || err instanceof BadRequestError) throw err;
    console.log('[access private list]', String(err));
  }
  e.next();
});

onRecordViewRequest((e) => {
  try {
    const { authNonaktif, isAdminAuth } = require(__hooks + '/lib/auth_access.js');
    const name = e.collection ? e.collection.name : '';
    if (name === 'pengaturan_rahasia' || name === 'riwayat') {
      if (authNonaktif(e.auth)) throw new ForbiddenError('Akun nonaktif');
      if (!isAdminAuth(e.auth)) throw new ForbiddenError('Data hanya untuk admin');
    }
  } catch (err) {
    if (err instanceof ForbiddenError || err instanceof BadRequestError) throw err;
    console.log('[access private view]', String(err));
  }
  e.next();
});

onRecordDeleteRequest((e) => {
  const name = e.collection ? e.collection.name : '';
  if (['komentar_tugas', 'pesan_langsung', 'pengumuman'].includes(name)) { e.next(); return; }
  try {
    const { authNonaktif, isAdminAuth } = require(__hooks + '/lib/auth_access.js');
    if (authNonaktif(e.auth)) throw new ForbiddenError('Akun nonaktif');
    const admin = isAdminAuth(e.auth);
    if (!admin) throw new ForbiddenError('Hapus/arsip hanya admin');
  } catch (err) {
    if (err instanceof ForbiddenError || err instanceof BadRequestError) throw err;
    console.log('[access delete]', String(err));
  }
  e.next();
});
