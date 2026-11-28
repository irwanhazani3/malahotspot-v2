// Helper hak akses — di-require DI DALAM callback (JSVM tidak membagikan
// variabel/fungsi top-level antar handler).

function authNonaktif(auth) {
  if (!auth) return false;
  let col = '';
  try { col = auth.collection().name; } catch (_) {}
  // Superuser tidak punya field `aktif`.
  if (col && col !== 'users') return false;
  return auth.getBool('aktif') === false;
}

function isAdminAuth(auth) {
  if (!auth) return false;
  if (auth.getString('role') === 'admin') return true;
  try { return auth.collection().name !== 'users'; } catch (_) { return false; }
}

module.exports = { authNonaktif, isAdminAuth };
