/// <reference path="../pb_data/types.d.ts" />

// Sinkron arsip DB → Google Sheets (upsert; baris lama tidak dihapus).
// Selain tab arsip per koleksi, rekap operasional dikirim ke tab terpisah
// per bulan: `Rekap YYYY-MM` dan `Rekap Absen YYYY-MM`.
// Logika pengumpulan data dan pengiriman ada di lib/sheets.js dan
// di-require DI DALAM callback (batasan PocketBase JSVM).
// Koleksi `pengaturan` menyimpan:
//   - sheets_last_sync  : waktu (ms) sinkron berhasil terakhir
//   - sheets_last_error : { message, at } bila gagal, '' bila tidak ada masalah

function sheetsError(app, message) {
  try {
    require(__hooks + '/lib/sheets.js').saveSyncError(app, message);
  } catch (e) {
    console.log('[sheets] gagal simpan status error', String(e));
  }
}

cronAdd('sheets-sync', '* * * * *', () => {
  try {
    const app = $app;
    const { send, saveLastSync, clearSyncError, bodySnippet, responseJson, nilaiPengaturan, sheetsConfig } = require(__hooks + '/lib/sheets.js');

    // --- interval setting ---
    let intervalMin = 5;
    try {
      const r = app.findFirstRecordByFilter('pengaturan', 'kunci = "interval_sinkron_sheets"');
      const v = nilaiPengaturan(r.get('nilai'), '');
      if (v !== '') intervalMin = Number(v) || 5;
    } catch (e) {}
    intervalMin = Math.max(1, Math.min(1440, intervalMin));

    // --- last sync (persisted) ---
    let lastSync = 0;
    try {
      const r = app.findFirstRecordByFilter('pengaturan', 'kunci = "sheets_last_sync"');
      lastSync = Number(nilaiPengaturan(r.get('nilai'), 0)) || 0;
    } catch (e) {}

    const now = Date.now();
    if (now - lastSync < intervalMin * 60 * 1000) return;

    const cfg = sheetsConfig(app);
    const url = cfg.url;
    const token = cfg.token;
    if (!url || !token) {
      const msg = 'Sinkron otomatis belum aktif: isi URL dan token Sheets di menu Pengaturan, atau SHEETS_WEBHOOK_URL / SHEETS_WEBHOOK_TOKEN di environment server.';
      console.log('[sheets]', msg);
      sheetsError(app, msg);
      return;
    }

    let result;
    try {
      result = send(app, url, token);
    } catch (e) {
      const msg = 'Gagal menghubungi webhook Google Sheets: ' + String(e);
      console.log('[sheets]', msg);
      sheetsError(app, msg);
      return;
    }

    if (result.skipped) {
      saveLastSync(app, now);
      clearSyncError(app);
      return;
    }

    const { res, modules } = result;
    const webhook = responseJson(res);

    if (!res || res.statusCode >= 300) {
      const code = res ? res.statusCode : 'tanpa respons';
      const msg = 'Webhook Google Sheets menolak request (HTTP ' + code + '): ' + (bodySnippet(res, 300) || 'tidak ada detail');
      console.log('[sheets] gagal status', code, bodySnippet(res, 300));
      sheetsError(app, msg);
      return;
    }
    if (!webhook || webhook.ok !== true) {
      const msg = 'Respons webhook tidak dikenali: ' + (JSON.stringify(webhook).slice(0, 200) || '-') + ' ' + bodySnippet(res, 200);
      console.log('[sheets] webhook menolak / respons tidak dikenali:', msg);
      sheetsError(app, msg);
      return;
    }
    if (Number(webhook.version || 0) < 2) {
      console.log('[sheets] peringatan: Apps Script masih versi lama; deploy versi baru agar baris lama tidak terhapus');
    }

    console.log('[sheets] sinkron sukses, modul:', modules.length, 'kosong:', result.skippedEmpty);
    saveLastSync(app, now);
    clearSyncError(app);
  } catch (e) {
    console.log('[sheets cron]', String(e));
    try { sheetsError($app, 'Kesalahan tak terduga saat sinkron: ' + String(e)); } catch (_) {}
  }
});

// Endpoint sinkron manual: POST /api/sheets/sync (admin saja)
routerAdd('POST', '/api/sheets/sync', (e) => {
  try {
    if (!e.auth || e.auth.getString('role') !== 'admin') {
      return e.json(403, { message: 'Hanya admin' });
    }

    const app = e.app;
    const { send, saveLastSync, clearSyncError, bodySnippet, responseJson, nilaiPengaturan, sheetsConfig } = require(__hooks + '/lib/sheets.js');
    const cfg = sheetsConfig(app);
    const url = cfg.url;
    const token = cfg.token;
    if (!url || !token) {
      const msg = 'URL dan token Sheets belum diisi. Buka menu Pengaturan → Sinkron Google Sheets, atau isi SHEETS_WEBHOOK_URL / SHEETS_WEBHOOK_TOKEN di environment server.';
      sheetsError(app, msg);
      return e.json(400, { ok: false, message: msg });
    }

    let result;
    try {
      result = send(app, url, token);
    } catch (err) {
      sheetsError(app, 'Gagal menghubungi webhook Google Sheets: ' + String(err));
      return e.json(502, { ok: false, message: 'Gagal menghubungi webhook Google Sheets.', error: String(err) });
    }

    if (result.skipped) {
      saveLastSync(app, Date.now());
      clearSyncError(app);
      return e.json(200, {
        ok: true,
        skipped: true,
        modules: 0,
        emptyModules: result.skippedEmpty,
        message: 'Tidak ada data untuk dikirim. Sheets tidak diubah agar data lama tetap aman.'
      });
    }

    const { res, modules } = result;
    const webhook = responseJson(res);

    if (!res || res.statusCode >= 300) {
      const code = res ? res.statusCode : 'tanpa respons';
      const detail = bodySnippet(res);
      sheetsError(app, 'Webhook Google Sheets menolak request (HTTP ' + code + '): ' + (detail || 'tidak ada detail'));
      return e.json(502, {
        ok: false,
        status: code,
        message: 'Webhook Google Sheets menolak request',
        detail,
        webhook: webhook
      });
    }
    if (!webhook || webhook.ok !== true) {
      const detail = bodySnippet(res);
      sheetsError(app, 'Respons webhook tidak dikenali: ' + (JSON.stringify(webhook).slice(0, 200) || '-') + ' ' + detail);
      return e.json(502, {
        ok: false,
        status: res.statusCode,
        message: 'Respons webhook tidak dikenali. Pastikan Web App di-deploy dengan akses "Anyone", URL berakhiran /exec, Script Properties TOKEN/SPREADSHEET_ID terisi, dan token sama.',
        detail,
        webhook: webhook
      });
    }

    saveLastSync(app, Date.now());
    clearSyncError(app);
    const out = {
      ok: true,
      status: res.statusCode,
      modules: modules.length,
      emptyModules: result.skippedEmpty,
      updated: webhook.updated || 0,
      appended: webhook.appended || 0,
      retained: webhook.retained === true
    };
    if (Number(webhook.version || 0) < 2) {
      out.warning = 'Apps Script masih versi lama. Deploy versi baru agar baris yang dihapus di web tetap tersimpan di spreadsheet.';
    }
    return e.json(200, out);
  } catch (err) {
    console.log('[sheets manual]', String(err));
    try { sheetsError(e.app, 'Gagal sinkron: ' + String(err)); } catch (_) {}
    return e.json(500, { message: 'Gagal sinkron', error: String(err) });
  }
});
