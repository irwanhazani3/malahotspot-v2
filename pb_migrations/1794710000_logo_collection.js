/// <reference path="../pb_data/types.d.ts" />

// Logo aplikasi: boleh dibaca tanpa login supaya tampil di halaman masuk,
// tetapi hanya admin aplikasi yang boleh mengunggah/menggantinya.
migrate((app) => {
  try {
    if (app.findCollectionByNameOrId('gambar_logo')) return;
  } catch (_) {}

  app.importCollections([{
    name: 'gambar_logo',
    type: 'base',
    system: false,
    listRule: '',
    viewRule: '',
    createRule: '@request.auth.role = "admin"',
    updateRule: '@request.auth.role = "admin"',
    deleteRule: '@request.auth.role = "admin"',
    fields: [
      { type:'file', name:'logo', required:false, presentable:false, system:false, hidden:false, maxSelect:1, maxSize:2097152, mimeTypes:['image/jpeg','image/png','image/webp'], thumbs:[] },
      { type:'autodate', name:'dibuat_pada', required:false, presentable:false, system:false, hidden:false, onCreate:true, onUpdate:false },
      { type:'autodate', name:'diubah_pada', required:false, presentable:false, system:false, hidden:false, onCreate:true, onUpdate:true }
    ]
  }], false);
}, (app) => {
  try { app.delete(app.findCollectionByNameOrId('gambar_logo')); } catch (e) {}
});
