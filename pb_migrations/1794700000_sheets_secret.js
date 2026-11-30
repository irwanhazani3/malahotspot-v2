/// <reference path="../pb_data/types.d.ts" />

// Koneksi Google Sheets disimpan terpisah dari `pengaturan` karena token
// bersifat rahasia. Koleksi ini hanya bisa dibaca/diubah admin.
migrate((app) => {
  try {
    if (app.findCollectionByNameOrId('pengaturan_rahasia')) return;
  } catch (_) {}

  app.importCollections([{
    name: 'pengaturan_rahasia',
    type: 'base',
    system: false,
    listRule: '@request.auth.role = "admin"',
    viewRule: '@request.auth.role = "admin"',
    createRule: '@request.auth.role = "admin"',
    updateRule: '@request.auth.role = "admin"',
    deleteRule: '@request.auth.role = "admin"',
    fields: [
      { type:'text', name:'kunci', required:true, presentable:false, system:false, hidden:false, min:0, max:0, pattern:'', autogeneratePattern:'' },
      { type:'text', name:'nilai', required:false, presentable:false, system:false, hidden:false, min:0, max:0, pattern:'', autogeneratePattern:'' },
      { type:'autodate', name:'dibuat_pada', required:false, presentable:false, system:false, hidden:false, onCreate:true, onUpdate:false },
      { type:'autodate', name:'diubah_pada', required:false, presentable:false, system:false, hidden:false, onCreate:true, onUpdate:true }
    ]
  }], false);
}, (app) => {
  try { app.delete(app.findCollectionByNameOrId('pengaturan_rahasia')); } catch (e) {}
});
