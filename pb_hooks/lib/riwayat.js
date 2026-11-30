// Helper riwayat — di-require DI DALAM callback (JSVM tidak membagikan
// variabel/fungsi top-level antar handler).

function getRiwayatSetting(app, key, defVal) {
  try {
    const r = app.findFirstRecordByFilter('pengaturan', 'kunci = "' + key + '"');
    return require(__hooks + '/lib/sheets.js').nilaiPengaturan(r.get('nilai'), defVal);
  } catch (e) { return defVal; }
}

function clearRiwayatByFilter(app, filter) {
  let deleted = 0;
  while (true) {
    let batch = [];
    try {
      batch = app.findRecordsByFilter('riwayat', filter, '', 200, 0) || [];
    } catch (err) {
      console.log('[riwayat clear filter]', String(err), filter);
      batch = [];
    }
    if (!batch.length) break;
    for (const r of batch) {
      try { app.delete(r); deleted++; } catch (err) { console.log('[riwayat clear delete]', String(err)); }
    }
  }
  return deleted;
}

function clearRiwayatOlderThanDays(app, days) {
  const n = Number(days);
  if (!(n > 0)) return 0;
  const cutoff = new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString().replace('T', ' ').replace('Z', '');
  return clearRiwayatByFilter(app, 'waktu < "' + cutoff + '"');
}

module.exports = { getRiwayatSetting, clearRiwayatByFilter, clearRiwayatOlderThanDays };
