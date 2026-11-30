// Helper identitas login — di-require DI DALAM callback (JSVM tidak membagikan
// fungsi top-level antar handler).

function aman(s) {
  return String(s == null ? '' : s).trim().replace(/"/g, '');
}

// Username mengikuti nama. Bila nama sudah dipakai akun lain, tambahkan
// suffix -2, -3, ... supaya tetap memenuhi unique index.
function usernameUnik(app, nama, idSaya) {
  const dasar = aman(nama) || 'pengguna';
  let kandidat = dasar;
  let n = 2;
  while (true) {
    const ex = app.findRecordsByFilter('users', `username = "${aman(kandidat)}" && id != "${aman(idSaya)}"`, '', 1, 0);
    if (!ex || !ex.length) return kandidat;
    kandidat = dasar + '-' + (n++);
  }
}

module.exports = { usernameUnik };
