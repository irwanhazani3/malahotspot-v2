migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  for (const name of ['layanan_gangguan', 'pemasangan', 'perbaikan']) {
    const c = app.findCollectionByNameOrId(name);
    if (!c.fields.getByName('teknisi_pendamping')) {
      c.fields.add(new RelationField({
        name: 'teknisi_pendamping',
        required: false,
        presentable: false,
        system: false,
        hidden: false,
        collectionId: users.id,
        cascadeDelete: false,
        minSelect: 0,
        maxSelect: 1
      }));
      app.save(c);
    }
  }
}, (app) => {
  for (const name of ['layanan_gangguan', 'pemasangan', 'perbaikan']) {
    const c = app.findCollectionByNameOrId(name);
    if (c.fields.getByName('teknisi_pendamping')) {
      c.fields.removeByName('teknisi_pendamping');
      app.save(c);
    }
  }
});
