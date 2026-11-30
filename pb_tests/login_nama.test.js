// Login teknisi pakai nama, kata sandi mandiri, dan usulan perubahan nama.
// Run: node pb_tests/login_nama.test.js
const assert = require('assert');
const fs = require('fs');

const { usernameUnik } = require('../pb_hooks/lib/username.js');
const appJs = fs.readFileSync(require('path').join(__dirname, '../pb_public/js/app.js'), 'utf8');
const accessJs = fs.readFileSync(require('path').join(__dirname, '../pb_hooks/access.pb.js'), 'utf8');
const proposalJs = fs.readFileSync(require('path').join(__dirname, '../pb_hooks/proposal.pb.js'), 'utf8');
const migrationJs = fs.readFileSync(require('path').join(__dirname, '../pb_migrations/1796015700_users_login_nama.js'), 'utf8');

// app.findRecordsByFilter palsu: mengembalikan akun yang memakai username itu.
const dipakai = { u1: 'Budi Santoso', u2: 'Andi' };
const app = {
  findRecordsByFilter(_col, filter) {
    const m = /username = "([^"]*)" && id != "([^"]*)"/.exec(filter);
    if (!m) return [];
    const [, nama, idSaya] = m;
    return Object.keys(dipakai).filter(id => id !== idSaya && dipakai[id] === nama).map(id => ({ id }));
  }
};

(function () {
  assert.strictEqual(usernameUnik(app, 'Budi Santoso', 'u3'), 'Budi Santoso-2');
  assert.strictEqual(usernameUnik(app, 'Andi', 'u2'), 'Andi');
  assert.strictEqual(usernameUnik(app, 'Siti', 'u3'), 'Siti');
  assert.strictEqual(usernameUnik(app, '', 'u3'), 'pengguna');

  assert(migrationJs.includes("identityFields: ['email', 'username']"));
  assert(migrationJs.includes("idx_username__pb_users_auth_"));
  assert(appJs.includes('<label>Nama / Email</label>'));
  assert(appJs.includes('placeholder="Nama teknisi atau email"'));
  assert(appJs.includes("['profil','Profil Saya']"));
  assert(appJs.includes('async function profilView()'));
  assert(appJs.includes("modul:'users',record_id:me().id,nilai_usulan:{nama:val,username:val}"));
  assert(appJs.includes("oldPassword:fd.get('oldPassword')"));
  assert(appJs.includes("name=\"oldPassword\" type=\"password\""));
  assert(accessJs.includes("berubah('nama')"));
  assert(accessJs.includes("berubah('role')"));
  assert(accessJs.includes("berubah('username')"));
  assert(proposalJs.includes("if(modul==='users' && target.getString('nama'))"));
  assert(proposalJs.includes('usernameUnik(e.app, target.getString(\'nama\'), rid)'));
  console.log('login_nama.test.js OK');
})();
