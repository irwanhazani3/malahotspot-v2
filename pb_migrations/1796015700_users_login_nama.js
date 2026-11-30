/// <reference path="../pb_data/types.d.ts" />

// Teknisi bisa masuk memakai nama (selain email). PocketBase 0.40 hanya
// menerima identity field yang memiliki UNIQUE index, jadi nama dipetakan ke
// field `username` yang unik. Field `nama` tetap dipakai untuk tampilan dan
// dijaga selaras oleh hook/usulan persetujuan.
migrate((app) => {
  const users = app.findCollectionByNameOrId('users');

  // 1. Field username (idempoten).
  if (!users.fields.getByName('username')) {
    users.fields.add(new TextField({
      name: 'username',
      required: false,
      presentable: true,
      system: false,
      hidden: false,
      min: 0,
      max: 150
    }));
  }

  // 2. Unique index (idempoten).
  const idx = "CREATE UNIQUE INDEX `idx_username__pb_users_auth_` ON `users` (`username`) WHERE `username` != ''";
  const idxs = [];
  try { for (const i of users.indexes) idxs.push(String(i)); } catch (_) {}
  if (!idxs.some(i => i.indexOf('idx_username__pb_users_auth_') >= 0)) idxs.push(idx);

  // 3. Identity login: email atau username(=nama).
  const pa = { enabled: true, identityFields: ['email', 'username'] };
  unmarshal({ indexes: idxs, passwordAuth: pa }, users);
  app.save(users);

  // 4. Backfill username dari nama (fallback email) dengan suffix bila ada
  //    nama yang sama, supaya pembuatan unique index tetap berhasil.
  const dipakai = {};
  const ambil = (rec, f) => {
    try { return String(rec.getString(f) || '').trim(); } catch (_) { return ''; }
  };
  const ada = (nama, idSaya) => {
    const aman = nama.replace(/"/g, '');
    const ex = app.findRecordsByFilter('users', `username = "${aman}" && id != "${idSaya}"`, '', 1, 0);
    return !!(ex && ex.length);
  };
  let offset = 0;
  const BATAS = 1000;
  while (true) {
    const batch = app.findRecordsByFilter('users', '', '', BATAS, offset);
    if (!batch || !batch.length) break;
    for (const rec of batch) {
      let sudah = ambil(rec, 'username');
      if (!sudah) {
        const dasar = ambil(rec, 'nama') || ambil(rec, 'email') || 'pengguna';
        sudah = dasar;
        let n = 2;
        while (dipakai[sudah.toLowerCase()] || ada(sudah, rec.id)) sudah = dasar + '-' + (n++);
        rec.set('username', sudah);
        app.save(rec);
      }
      dipakai[sudah.toLowerCase()] = true;
    }
    offset += batch.length;
    if (batch.length < BATAS) break;
  }
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  try { users.passwordAuth.identityFields = ['email']; } catch (_) {}
  const idxs = [];
  try { for (const i of users.indexes) if (String(i).indexOf('idx_username__pb_users_auth_') < 0) idxs.push(String(i)); } catch (_) {}
  try { unmarshal({ indexes: idxs }, users); } catch (_) {}
  try { users.fields.removeByName('username'); } catch (_) {}
  app.save(users);
});
