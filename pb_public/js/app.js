(function(){
  const pb = new PB('');
  const $ = (s,el=document)=>el.querySelector(s);
  const $$ = (s,el=document)=>Array.from(el.querySelectorAll(s));
  const esc = (s='')=>String(s==null?'':s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
  const state = { view:'dashboard', page:1, search:'', filterAktif:true, detail:null, cache:{}, notif:{total:0, by:{}}, logoUrl:'' };

  function witaDisplay(v){ if(!v) return ''; const d=new Date(v); if(isNaN(d)) return String(v); const w=new Date(d.getTime()+8*3600*1000); const p=n=>String(n).padStart(2,'0'); return `${w.getUTCFullYear()}-${p(w.getUTCMonth()+1)}-${p(w.getUTCDate())} ${p(w.getUTCHours())}:${p(w.getUTCMinutes())}`; }
  function witaParts(v){ if(!v) return null; const d=new Date(v); if(isNaN(d)) return null; const w=new Date(d.getTime()+8*3600*1000); const p=n=>String(n).padStart(2,'0'); return {date:`${w.getUTCFullYear()}-${p(w.getUTCMonth()+1)}-${p(w.getUTCDate())}`, time:`${p(w.getUTCHours())}:${p(w.getUTCMinutes())}`}; }
  function witaDateOnly(v){ const p=witaParts(v); return p?p.date:(v?String(v).slice(0,10):''); }
  function witaTimeOnly(v){ const p=witaParts(v); return p?p.time:''; }
  function todayWita(){ return new Date(Date.now()+8*3600*1000).toISOString().slice(0,10); }
  function toast(msg, opts={}){
    let t=$('#toasts'); if(!t){t=document.createElement('div');t.id='toasts';document.body.appendChild(t);}
    const d=document.createElement('div'); d.className='toast'+(opts.type==='error'?' toast-error':''); d.textContent=msg; t.appendChild(d);
    if(opts.onclick) d.onclick = ()=>{ try{opts.onclick();}catch(e){} d.remove(); };
    setTimeout(()=>d.remove(), opts.type==='error'?7000:4500);
    try{
      if(opts.browser && 'Notification' in window && Notification.permission === 'granted' && document.hidden){
        const n = new Notification('Malahotspot', { body: msg });
        if(opts.onclick) n.onclick = ()=>{ window.focus(); try{opts.onclick();}catch(e){} n.close(); };
      }
    }catch(e){}
  }
  async function salinTeks(teks){
    try{
      if(navigator.clipboard && window.isSecureContext){
        await navigator.clipboard.writeText(teks);
        return true;
      }
    }catch(e){}
    try{
      const ta=document.createElement('textarea');
      ta.value=teks; ta.setAttribute('readonly','');
      ta.style.position='fixed'; ta.style.top='-1000px'; ta.style.opacity='0';
      document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, ta.value.length);
      const ok=document.execCommand('copy'); ta.remove();
      return ok;
    }catch(e){ return false; }
  }
  async function ensureNotifyPermission(){
    try{ if(!('Notification' in window)) return false; if(Notification.permission==='granted') return true; if(Notification.permission==='denied') return false; const p = await Notification.requestPermission(); return p==='granted'; }catch(e){ return false; }
  }
  function me(){ return pb.authStore.model; }
  function isAdmin(){ return me() && me().role==='admin'; }
  function isTeknisi(){ return me() && me().role==='teknisi'; }
  // Filter tugas milik teknisi utama ATAU partner.
  function taskPartnerFilter(col,uid){
    const f = col==='perbaikan' ? 'teknisi' : 'ditugaskan_ke';
    return `((${f} = "${uid}") || (teknisi_pendamping = "${uid}")) && diarsipkan = false`;
  }
  async function ensureAuth(){ if(!pb.isValid) return false; try{ await pb.authRefresh(); return true; }catch{ pb.clear(); return false; } }
  async function loadCache(){
    try{
      if(!state.cache.users) state.cache.users=(await pb.collection('users').getList(1,200)).items;
      if(!state.cache.pelanggan) state.cache.pelanggan=(await pb.collection('pelanggan').getList(1,200,{filter:'diarsipkan = false'})).items;
      if(!state.cache.barang) state.cache.barang=(await pb.collection('inventaris_non_perangkat').getList(1,200,{filter:'diarsipkan = false'})).items;
      if(!state.cache.gangguan) state.cache.gangguan=(await pb.collection('layanan_gangguan').getList(1,200,{filter:'diarsipkan = false'})).items;
      if(!state.cache.perangkat) state.cache.perangkat=(await pb.collection('inventaris_perangkat').getList(1,500)).items;
    }catch{}
  }
  const nameOf=(arr,id,fallback=id)=>{ const x=(arr||[]).find(i=>i.id===id); return x?(x.nama||x.nama_barang||x.email||x.keluhan||x.id): (fallback||'-'); };
  // Ambil SEMUA baris (getList biasa dibatasi 200/500). Dipakai rekap bulanan
  // agar data satu bulan tidak terpotong saat jumlahnya banyak.
  async function getAllPages(collection, params={}, perPage=500){
    const out=[]; let page=1; let totalPages=1;
    do{
      const r=await pb.collection(collection).getList(page, perPage, params);
      out.push(...(r.items||[]));
      totalPages=Number(r.totalPages)||1;
      page++;
    }while(page<=totalPages && page<=200);
    return out;
  }

  const FIELD_LABELS = {
    nama:'Nama', nowa:'Nomor HP/WA', sn_perangkat:'SN Perangkat', koneksi:'Koneksi', vlan:'VLAN',
    teknisi:'Teknisi', teknisi_pendamping:'Teknisi Pendamping', link_maps:'Link Maps', keterangan_lokasi:'Keterangan Lokasi', foto_rumah:'Foto Rumah',
    pelanggan:'Pelanggan', keluhan:'Keluhan', status:'Status', ditugaskan_ke:'Ditugaskan ke',
    gangguan:'Gangguan', tanggal:'Tanggal', tindakan:'Tindakan', perangkat:'Perangkat',
    jam_masuk:'Jam (WITA)', keterangan:'Keterangan', alasan:'Alasan', metode:'Metode',
    tipe:'Tipe', sn_serial:'SN/Serial', kondisi:'Kondisi', lokasi_pemegang:'Lokasi/Pemegang',
    nama_barang:'Nama Barang', satuan:'Satuan', stok:'Stok', stok_minimum:'Stok Minimum',
    barang:'Barang', jenis:'Jenis Mutasi', jumlah:'Jumlah', arah_penyesuaian:'Arah Penyesuaian',
    referensi_modul:'Referensi Modul', referensi_id:'Referensi ID', modul:'Modul', record_id:'Record ID',
    nilai_usulan:'Nilai Usulan', alasan_tolak:'Alasan Tolak', email:'Email', telepon:'Telepon',
    role:'Role', aktif:'Aktif', password:'Password', passwordConfirm:'Konfirmasi Password', oldPassword:'Kata sandi saat ini',
    judul:'Judul', isi:'Isi', pembuat:'Pembuat', penerima:'Penerima', foto:'Foto',
    material_pemakaian:'Material Non-Perangkat',
    kunci:'Kunci', nilai:'Nilai', dibuat_pada:'Dibuat Pada', diubah_pada:'Diubah Pada'
  };
  const REQUIRED = {
    pelanggan:['nama','nowa'],
    inventaris_perangkat:['nama','kondisi'],
    inventaris_non_perangkat:['nama_barang','satuan'],
    layanan_gangguan:['pelanggan','keluhan','status'],
    pemasangan:['pelanggan','tanggal','status'],
    perbaikan:['tanggal','tindakan','status'],
    absen_hadir:['teknisi','tanggal','keterangan','metode'],
    absen_izin:['keterangan','alasan'],
    mutasi_inventaris:['barang','jenis','jumlah','tanggal'],
    usulan_perubahan:['modul','record_id','nilai_usulan','status'],
    users:['nama','email','role'],
    pengumuman:['judul','isi'],
    pesan_langsung:['penerima','isi'],
    komentar_tugas:['isi'],
    pengaturan:['kunci']
  };

  function fieldLabel(name){
    return FIELD_LABELS[name] || String(name||'').replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  }
  function colLabel(key,c){
    if(key==='absen_hadir' && c==='tanggal') return 'Tanggal (WITA)';
    if(key==='absen_hadir' && c==='jam_masuk') return 'Jam (WITA)';
    return fieldLabel(c);
  }
  function fieldEl(form,name){
    if(!form || !name) return null;
    try{ return form.querySelector('[name="'+String(name).replace(/"/g,'\\"')+'"]'); }catch(e){ return null; }
  }
  function clearFieldError(el){
    if(!el) return;
    el.classList.remove('invalid');
    el.removeAttribute('aria-invalid');
    const next=el.nextElementSibling;
    if(next && next.classList && next.classList.contains('field-error')) next.remove();
  }
  function showFieldError(el,msg){
    if(!el || !msg) return;
    clearFieldError(el);
    el.classList.add('invalid');
    el.setAttribute('aria-invalid','true');
    const d=document.createElement('div');
    d.className='field-error';
    d.textContent=msg;
    el.insertAdjacentElement('afterend',d);
  }
  function clearFormErrors(form){
    if(!form) return;
    form.querySelectorAll('.invalid').forEach(el=>el.classList.remove('invalid'));
    form.querySelectorAll('[aria-invalid]').forEach(el=>el.removeAttribute('aria-invalid'));
    form.querySelectorAll('.field-error').forEach(el=>el.remove());
    const alert=form.querySelector('.form-alert'); if(alert) alert.remove();
  }
  function showFormAlert(form,messages){
    if(!form) return;
    const old=form.querySelector('.form-alert'); if(old) old.remove();
    const box=document.createElement('div'); box.className='form-alert'; box.setAttribute('role','alert');
    const title=document.createElement('b'); title.textContent='Belum bisa disimpan';
    const ul=document.createElement('ul');
    [...new Set(messages.filter(Boolean))].forEach(m=>{ const li=document.createElement('li'); li.textContent=m; ul.appendChild(li); });
    box.appendChild(title); box.appendChild(ul);
    form.insertBefore(box,form.firstChild);
  }
  function focusField(el){
    if(!el) return;
    try{ el.scrollIntoView({behavior:'smooth',block:'center'}); }catch(e){}
    setTimeout(()=>{ try{ el.focus({preventScroll:true}); }catch(e){ try{ el.focus(); }catch(_){} } },60);
  }
  function validateField(form,key,isNew,el){
    if(!el || el.disabled || el.type==='hidden' || el.type==='button' || el.type==='submit') return '';
    const name=el.name; if(!name) return '';
    const label=fieldLabel(name);
    const raw=el.type==='file' ? '' : String(el.value==null?'':el.value);
    const val=raw.trim();
    const required=(REQUIRED[key]||[]).includes(name) || !!el.required;
    const jenisEl=fieldEl(form,'jenis');
    const jenis=jenisEl?String(jenisEl.value||''):'';

    if(el.type==='file'){
      const f=el.files && el.files[0];
      if(!f) return '';
      if(f.size>15*1024*1024) return 'Ukuran foto maksimal 15MB sebelum kompresi.';
      if(f.type && !['image/jpeg','image/png','image/webp'].includes(f.type)) return 'Format foto harus JPG, PNG, atau WebP.';
      return '';
    }
    if(key==='users' && name==='password'){
      if(isNew && !val) return 'Password belum diisi.';
      if(val && val.length<8) return 'Password minimal 8 karakter.';
      if(!val) return '';
    }
    if(key==='users' && name==='passwordConfirm'){
      const pwEl=fieldEl(form,'password');
      const pw=pwEl?String(pwEl.value||''):'';
      if((isNew || pw) && !val) return 'Konfirmasi password belum diisi.';
      if(val && pw && val!==pw) return 'Konfirmasi password tidak sama.';
      if(val && !pw && !isNew) return 'Isi password baru terlebih dahulu.';
      if(!val) return '';
    }
    if(required && !val){
      if(name==='nowa') return 'Nomor HP/WA belum diisi.';
      if(el.tagName==='SELECT') return `${label} belum dipilih.`;
      return `${label} belum diisi.`;
    }
    if(key==='mutasi_inventaris' && jenis==='Penyesuaian'){
      if(name==='arah_penyesuaian' && !val) return 'Arah penyesuaian belum dipilih (Tambah/Kurang).';
      if(name==='keterangan' && !val) return 'Keterangan wajib diisi untuk penyesuaian.';
    }
    if(!val) return '';
    if(name==='email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return 'Format email tidak valid.';
    if(key==='inventaris_non_perangkat' && name==='nama_barang' && val){
      const norm = val.trim().replace(/\s+/g,' ').toLowerCase();
      const match = (state.cache.barang||[]).find(b=>String(b.nama_barang||'').trim().replace(/\s+/g,' ').toLowerCase()===norm);
      if(match && (isNew || String(match.id)!==String(state.detail||''))){
        return 'Nama barang sudah ada. Gunakan nama lain atau kelola barang yang sudah ada (tambah stok lewat Mutasi Inventaris).';
      }
    }
    if(el.type==='number' || ['jumlah','stok','stok_minimum','stok_sebelum','stok_sesudah'].includes(name)){
      const n=Number(val);
      if(!isFinite(n)) return `${label} harus berupa angka.`;
      if(name==='jumlah' && n<=0) return 'Jumlah harus lebih dari 0.';
      if(name==='stok_minimum' && n<0) return 'Stok minimum tidak boleh negatif.';
    }
    if(name==='nilai_usulan'){
      try{ JSON.parse(val); }catch(e){ return 'Nilai Usulan harus berupa JSON yang valid.'; }
    }
    return '';
  }
  function validateForm(form,key,isNew){
    if(!form) return [];
    const errs=[]; const seen=new Set();
    const add=(el,msg)=>{ if(!el || !msg || seen.has(el)) return; seen.add(el); errs.push({el,msg}); };
    (REQUIRED[key]||[]).forEach(name=>{ const el=fieldEl(form,name); if(el) add(el,validateField(form,key,isNew,el)); });
    form.querySelectorAll('input[name], select[name], textarea[name]').forEach(el=>{ if(!seen.has(el)) add(el,validateField(form,key,isNew,el)); });
    if(key==='perbaikan' || key==='pemasangan'){
      form.querySelectorAll('#materialBox .material-row').forEach(row=>{
        const barang=row.querySelector('.mat-barang');
        const jumlah=row.querySelector('.mat-jumlah');
        if(!barang || barang.disabled) return;
        const bid=String(barang.value||'');
        const jv=jumlah?String(jumlah.value||'').trim():'';
        if(bid && (!jv || !(Number(jv)>0))) add(jumlah,'Jumlah material harus lebih dari 0.');
        if(!bid && jv && Number(jv)>0) add(barang,'Pilih barang untuk material ini.');
      });
    }
    return errs;
  }
  function validateAndShow(form,key,isNew){
    const errs=validateForm(form,key,isNew);
    clearFormErrors(form);
    if(!errs.length) return true;
    const uniq=[]; const seen=new Set();
    errs.forEach(er=>{ if(!seen.has(er.el)){ seen.add(er.el); uniq.push(er); showFieldError(er.el,er.msg); } });
    const msgs=[...new Set(uniq.map(er=>er.msg))];
    showFormAlert(form,msgs);
    focusField(uniq[0].el);
    toast('Belum bisa disimpan: '+msgs.slice(0,2).join(' ')+(msgs.length>2?` (+${msgs.length-2} lagi)`:''),{type:'error'});
    return false;
  }
  function attachValidation(form,key,isNew){
    if(!form || form.__validationBound) return;
    form.__validationBound=true;
    form.setAttribute('novalidate','');
    (REQUIRED[key]||[]).forEach(name=>{
      const el=fieldEl(form,name); if(!el) return;
      el.setAttribute('aria-required','true');
      const prev=el.previousElementSibling;
      if(prev && prev.tagName==='LABEL' && !prev.querySelector('.req')){
        prev.insertAdjacentHTML('beforeend',' <span class="req" aria-hidden="true">*</span>');
      }
    });
    if(key==='users'){
      ['password','passwordConfirm'].forEach(name=>{
        const el=fieldEl(form,name);
        if(!el || !el.required) return;
        const prev=el.previousElementSibling;
        if(prev && prev.tagName==='LABEL' && !prev.querySelector('.req')){
          prev.insertAdjacentHTML('beforeend',' <span class="req" aria-hidden="true">*</span>');
        }
      });
    }
    form.querySelectorAll('input[name], select[name], textarea[name]').forEach(el=>{
      if(el.disabled || el.type==='hidden') return;
      const revalidate=()=>{
        const msg=validateField(form,key,isNew,el);
        if(msg) showFieldError(el,msg);
        else {
          clearFieldError(el);
          const alert=form.querySelector('.form-alert');
          if(alert && !form.querySelector('.invalid')) alert.remove();
        }
      };
      el.addEventListener('blur',revalidate);
      el.addEventListener('change',revalidate);
      el.addEventListener('input',()=>{ if(el.classList.contains('invalid')) revalidate(); });
    });
  }

  async function withSubmitState(form, btn, fn){
    const b = btn || (form ? form.querySelector('button[type="submit"]') : null);
    if(!b) return await fn();
    const orig = b.textContent;
    b.disabled = true; b.textContent = 'Menyimpan...';
    try { return await fn(); }
    finally { b.disabled = false; b.textContent = orig; }
  }
  function serverFieldMessage(field,info){
    const label=fieldLabel(field);
    const msg=String((info&&info.message)||'').trim();
    const code=String((info&&info.code)||'').trim();
    const low=msg.toLowerCase();
    if(code==='validation_required' || low.includes('cannot be blank')){
      return field==='nowa' ? 'Nomor HP/WA belum diisi.' : `${label} belum diisi.`;
    }
    if(code==='validation_invalid_email' || low.includes('valid email')) return 'Format email tidak valid.';
    if(code==='validation_not_unique' || low.includes('unique')) return `${label} sudah digunakan.`;
    if(code==='validation_invalid_format' || low.includes('invalid format')) return `Format ${label} tidak valid.`;
    if(code==='validation_too_long' || low.includes('too long')) return `${label} terlalu panjang.`;
    if(code==='validation_too_short' || low.includes('too short')) return `${label} terlalu pendek.`;
    if(code==='validation_invalid_value' || low.includes('invalid value')) return `Nilai ${label} tidak valid.`;
    if(code==='validation_min_number' || code==='validation_max_number') return `Nilai ${label} di luar batas yang diizinkan.`;
    return msg ? `${label}: ${msg}` : `${label} tidak valid.`;
  }
  function serverFieldErrors(e){
    const root=e && e.data && e.data.data;
    if(!root || typeof root!=='object' || Array.isArray(root)) return [];
    return Object.entries(root)
      .filter(([,v])=>v && typeof v==='object')
      .map(([field,v])=>({field,msg:serverFieldMessage(field,v)}))
      .filter(x=>x.msg);
  }
  function handleSubmitError(e,form){
    if(form) clearFormErrors(form);
    const list=serverFieldErrors(e);
    if(list.length){
      let first=null;
      list.forEach(fe=>{
        const el=form?fieldEl(form,fe.field):null;
        if(el && !el.disabled){ showFieldError(el,fe.msg); if(!first) first=el; }
      });
      const msgs=[...new Set(list.map(x=>x.msg))];
      if(form) showFormAlert(form,msgs);
      if(first) focusField(first);
      toast('Belum bisa disimpan: '+msgs.slice(0,2).join(' ')+(msgs.length>2?` (+${msgs.length-2} lagi)`:'')+(first?'':' Periksa kembali isian form.'),{type:'error'});
      return;
    }
    const generic=(e && e.message) || 'Gagal menyimpan data.';
    if(form) showFormAlert(form,[generic]);
    toast(generic,{type:'error'});
  }

  const MODULES = [
    {key:'users', label:'Akun', admin:true, cols:['nama','email','role','telepon','aktif']},
    {key:'pelanggan', label:'Pelanggan', cols:['nama','nowa','keterangan_lokasi','sn_perangkat']},
    {key:'layanan_gangguan', label:'Gangguan', cols:['pelanggan','keluhan','status','ditugaskan_ke','teknisi_pendamping'], task:true},
    {key:'perbaikan', label:'Perbaikan', cols:['pelanggan','tanggal','status','teknisi','teknisi_pendamping','tindakan'], task:true},
    {key:'pemasangan', label:'Pemasangan', cols:['pelanggan','tanggal','status','ditugaskan_ke','teknisi_pendamping'], task:true},
    {key:'absen_hadir', label:'Absen', cols:['teknisi','tanggal','jam_masuk','keterangan','metode']},
    {key:'inventaris_perangkat', label:'Inv. Perangkat', cols:['no_inv','nama','tipe','sn_serial','kondisi','lokasi_pemegang']},
    {key:'inventaris_non_perangkat', label:'Inv. Non Perangkat', cols:['nama_barang','satuan','stok','stok_minimum']},
    {key:'mutasi_inventaris', label:'Mutasi Inventaris', cols:['barang','jenis','jumlah','stok_sesudah','tanggal','keterangan']},
    {key:'usulan_perubahan', label:'Usulan', cols:['modul','record_id','status','pemohon']},
    {key:'pengaturan', label:'Pengaturan', admin:true, cols:['kunci','nilai','diubah_pada']},
    {key:'riwayat', label:'Riwayat', admin:true, cols:['waktu','aktor','aksi','modul','record_id']},
  ];

  // Petunjuk untuk semua tombol/fitur. Dipakai oleh tooltip desktop (hover/fokus)
  // maupun tahan lama di layar sentuh.
  const TIPS = {
    'id:btnNew':'Buat data baru pada modul yang sedang dibuka. Isi field wajib lalu klik Simpan.',
    'id:btnSearch':'Jalankan pencarian berdasarkan kata kunci di kolom Cari. Menekan Enter di kolom tersebut juga menjalankan pencarian.',
    'id:prevPage':'Tampilkan halaman sebelumnya pada daftar data.',
    'id:nextPage':'Tampilkan halaman berikutnya pada daftar data.',
    'id:backBtn':'Kembali ke daftar. Perubahan pada halaman detail yang belum disimpan tidak dipakai.',
    'id:arcBtn':'Arsipkan/nonaktifkan data ini agar tidak muncul di daftar aktif. Klik lagi saat sudah diarsipkan untuk memulihkannya.',
    'id:cabutBtn':'Cabut mesin: kondisi menjadi Cabutan, lokasi Kantor, dan riwayat aktif ditutup.',
    'id:cabut':'Cabut mesin ini: kondisi menjadi Cabutan, lokasi Kantor, dan riwayat aktif ditutup.',
    'id:cetakBtn':'Cetak nota Pemasangan/Perbaikan atau simpan sebagai PDF melalui dialog browser.',
    'id:ambilGangguan':'Ambil gangguan ini sebagai teknisi utama. Status menjadi Ditindaklanjuti dan satu Perbaikan dibuat otomatis (idempoten).',
    'id:buatPerbaikanDariGangguan':'Buka Perbaikan yang sudah terhubung ke gangguan ini, atau buat satu jika belum ada.',
    'id:genQr':'Buat/perbarui kode QR absen. Masa berlaku mengikuti pengaturan interval QR.',
    'id:refreshToday':'Muat ulang daftar absen hari ini (WITA) langsung dari server.',
    'id:scanQrBtn':'Pindai QR absen memakai kamera. Hasil pemindaian langsung dicatat sebagai kehadiran.',
    'id:enableBrowserNotif':'Minta izin notifikasi browser agar pemberitahuan tugas tetap muncul meski halaman tidak sedang dibuka.',
    'id:syncSheetsNow':'Uji koneksi dan kirim data ke Google Sheets sekarang, tanpa menunggu jadwal sinkron otomatis.',
    'id:clearRiwayat':'Hapus log riwayat sesuai rentang yang dipilih. Tindakan ini tidak dapat dibatalkan.',
    'id:rekapBulan':'Pilih bulan yang ingin direkap. Semua data operasional bulan tersebut dihitung ulang, termasuk bulan-bulan sebelumnya.',
    'id:rekapPrev':'Tampilkan rekap bulan sebelumnya.',
    'id:rekapNext':'Tampilkan rekap bulan berikutnya.',
    'id:rekapNow':'Kembali ke rekap bulan berjalan (WITA).',
    'id:cetakRekap':'Buka dialog cetak browser. Pilih Simpan sebagai PDF untuk menyimpan rekap bulan ini.',
    'id:uApprove':'Setujui usulan perubahan apa adanya.',
    'id:uApproveEdit':'Ubah nilai usulan dalam format JSON lalu setujui perubahan tersebut.',
    'id:uReject':'Tolak usulan dan simpan alasan penolakannya.',
    'id:uWithdraw':'Tarik kembali usulan yang Anda kirim sebelum diputuskan admin.',
    'id:kirimUsulPelanggan':'Kirim usulan perpindahan pelanggan pada pemasangan ini untuk disetujui admin.',
    'id:bulkReassign':'Pindahkan semua teknisi utama pada daftar yang sedang ditampilkan ke teknisi yang dipilih.',
    'id:bulkClear':'Kosongkan teknisi utama pada semua baris yang sedang ditampilkan.',
    'id:addMaterialRow':'Tambah baris material non-perangkat. Stok dikurangi otomatis sekali saat tugas disimpan dengan status Selesai.',
    'id:hapusLogo':'Hapus logo yang diunggah. Tampilan kembali memakai logo bawaan.',
    'id:bukaPanduanInstalasi':'Buka panduan instalasi lengkap: Docker, .env, data, login, Sheets, backup, dan pembaruan.',
    'id:simpanPassword':'Simpan kata sandi baru Anda sendiri. Berlaku langsung, minimal 8 karakter.',
    'id:kirimUsulNama':'Ajukan nama baru. Nama dipakai sebagai identitas login dan hanya berlaku setelah disetujui admin.',
    'id:themeToggle':'Ganti tampilan antara mode siang dan mode malam.',
    'id:btnNotif':'Lihat notifikasi terbaru. Angka pada badge menandakan jumlah notifikasi yang belum dibaca.',
    'id:menuToggle':'Buka atau tutup menu navigasi, terutama pada layar kecil.',
    'action:toggle-quick-pelanggan':'Buka form singkat untuk menambah pelanggan baru tanpa meninggalkan form ini.',
    'action:save-quick-pelanggan':'Simpan pelanggan baru lalu pilih otomatis pada form utama.',
    'action:cancel-quick-pelanggan':'Tutup form pelanggan cepat tanpa menyimpan isian.',
    'class:mat-remove':'Hapus baris material ini dari tugas.',
    'class:jam-toggle':'Buka pemilih jam bergulir (jam 00–23 dan menit 00–59). Jam juga tetap bisa diketik manual.',
    'open:layanan_gangguan':'Buka detail gangguan untuk melihat keluhan, status, teknisi utama, dan pendamping.',
    'open:perbaikan':'Buka detail perbaikan untuk melihat tindakan, teknisi, dan mencetak nota.',
    'open:pemasangan':'Buka detail pemasangan untuk melihat pelanggan, perangkat, dan mencetak nota.',
    'open:usulan_perubahan':'Buka usulan perubahan untuk meninjau nilainya lalu menyetujui atau menolak.',
    'open:absen_hadir':'Buka detail absen untuk melihat tanggal, sesi Pagi/Siang, jam, dan metode.',
    'open:inventaris_perangkat':'Buka detail perangkat untuk melihat nomor INV, SN, kondisi, dan lokasi pemegang.',
    'open:inventaris_non_perangkat':'Buka detail barang untuk melihat stok dan stok minimum.',
    'open:mutasi_inventaris':'Buka detail mutasi untuk melihat jenis, jumlah, dan stok sebelum/sesudah.',
    'text:Masuk':'Masuk memakai email atau identitas dan kata sandi yang terdaftar.',
    'text:+ Tambah':'Buat data baru pada modul ini.',
    'text:Cari':'Jalankan pencarian dengan kata kunci yang ditulis di kolom Cari.',
    'text:Prev':'Tampilkan halaman sebelumnya.',
    'text:Next':'Tampilkan halaman berikutnya.',
    'text:Simpan':'Simpan perubahan pada form ini.',
    'text:Kirim':'Kirim catatan izin/sakit untuk hari ini.',
    'text:Kirim Komentar':'Tambahkan komentar pada tugas ini. Foto opsional dikompres otomatis sebelum diunggah.',
    'text:Kirim Pengumuman':'Terbitkan pengumuman untuk seluruh pengguna.',
    'text:Kirim Pesan':'Kirim pesan langsung ke penerima yang dipilih.',
    'text:Kirim Usulan':'Kirim usulan perubahan pelanggan untuk disetujui admin.',
    'text:Simpan & Pilih':'Simpan pelanggan baru lalu pilih otomatis pada form.',
    'text:Batal':'Tutup form tanpa menyimpan perubahan.',
    'text:Simpan Logo':'Unggah logo aplikasi. Format JPG/PNG/WebP dikompres di browser sebelum disimpan.',
    'text:Simpan Pengaturan':'Simpan semua pengaturan sistem, absen, lembur, retensi, dan koneksi Sheets.',
    'text:Uji koneksi / Sinkronkan Sekarang':'Uji koneksi dan kirim data ke Google Sheets sekarang juga.',
    'text:Cetak Nota':'Cetak nota atau simpan sebagai PDF.',
    'text:Cetak / Simpan PDF':'Buka dialog cetak browser; pilih Simpan sebagai PDF untuk menghasilkan berkas PDF.',
    'text:Hapus':'Hapus item ini dari daftar atau form.',
    'text:Cabut':'Cabut mesin: kondisi Cabutan, lokasi Kantor, riwayat aktif ditutup.',
    'text:Ambil Tugas':'Ambil tugas ini sebagai teknisi utama; Perbaikan dibuat otomatis untuk gangguan.',
    'text:Buka':'Buka detail data ini untuk dilihat, diubah, dicetak, atau diarsipkan.',
    'text:Buka Pesan':'Buka percakapan pesan ini.',
    'text:Lihat Pengumuman':'Buka isi pengumuman secara lengkap.',
    'text:Buka/Buat Perbaikan':'Buka Perbaikan yang sudah ada untuk gangguan ini, atau buat satu jika belum ada.',
    'text:Kosongkan Semua':'Kosongkan teknisi utama pada semua baris yang ditampilkan.',
    'text:Pindahkan Semua':'Pindahkan teknisi utama pada semua baris ke teknisi yang dipilih.',
    'text:Hapus Riwayat':'Hapus log riwayat sesuai rentang yang dipilih (admin).',
    'text:Setujui':'Setujui usulan perubahan apa adanya.',
    'text:Ubah lalu Setujui':'Ubah nilai usulan (JSON) lalu setujui.',
    'text:Tolak':'Tolak usulan dan simpan alasannya.',
    'text:Tarik Usulan Saya':'Tarik kembali usulan yang Anda kirim.',
    'text:+ Tambah Material':'Tambah baris material yang pemakaiannya dicatat otomatis saat tugas Selesai.',
    'text:+ Tambah Pelanggan Baru':'Buka form singkat pelanggan baru tanpa meninggalkan halaman ini.',
    'text:Petunjuk Instalasi':'Buka panduan instalasi lengkap di bawah halaman Pengaturan.'
  };
  const NAV_TIPS = {
    dashboard:'Ringkasan data dan pintasan ke modul utama.',
    rekap_bulanan:'Rekap operasional satu bulan: absen, tugas, lembur, pelanggan baru, mutasi stok, perangkat, dan stok kritis. Bisa dicetak atau disimpan sebagai PDF.',
    tugas_saya:'Teknisi melihat tugasnya sendiri. Admin melihat daftar teknisi aktif beserta tugas masing-masing, sebagai utama maupun pendamping.',
    tugas_lembur:'Tugas yang selesai pada atau setelah jam mulai lembur.',
    qr_absen:'Absen kehadiran dengan QR; lihat kode QR dan absen hari ini (WITA).',
    pengumuman:'Pengumuman dari admin. Admin juga bisa membuat pengumuman baru.',
    pesan:'Pesan langsung antar pengguna.',
    users:'Kelola akun, peran, status aktif, dan kata sandi (admin).',
    pelanggan:'Data pelanggan, kontak, dan lokasi hotspot.',
    layanan_gangguan:'Laporan gangguan sebagai notice. Teknisi dapat mengambil tugas; Perbaikan dibuat otomatis.',
    perbaikan:'Tugas perbaikan beserta teknisi utama dan teknisi pendamping.',
    pemasangan:'Tugas pemasangan perangkat baru ke pelanggan.',
    absen_hadir:'Catatan absen Pagi/Siang, Izin/Sakit, jam, dan metode absen.',
    inventaris_perangkat:'Inventaris perangkat: nomor INV, SN, kondisi, dan lokasi pemegang.',
    inventaris_non_perangkat:'Inventaris barang habis pakai beserta stok dan stok minimum.',
    mutasi_inventaris:'Riwayat Pengadaan/Pemakaian/Penyesuaian. Stok hanya berubah lewat mutasi.',
    usulan_perubahan:'Usulan perubahan teknisi yang menunggu keputusan admin.',
    pengaturan:'Pengaturan sistem, logo, jam absen, koneksi Sheets, dan panduan instalasi (admin).',
    riwayat:'Log aktivitas. Bisa difilter dan dihapus per rentang waktu (admin).',
    profil:'Lihat profil, ubah kata sandi sendiri, dan ajukan perubahan nama untuk disetujui admin.',
    logout:'Keluar dari akun yang sedang digunakan.'
  };
  let tipEl=null, tipTimer=null, tipHideTimer=null, tipAktif=null, tipSentuhan=false, tipSentuhanEl=null;
  function tipFor(el){
    if(el.dataset.tip) return el.dataset.tip;
    const id=el.id, act=el.dataset.action, nav=el.dataset.nav;
    const open=(el.dataset.open||'').split(':')[0];
    const teks=(el.textContent||el.innerText||'').replace(/\s+/g,' ').trim();
    if(nav && NAV_TIPS[nav]) return NAV_TIPS[nav];
    if(el.hasAttribute('data-cabut')) return TIPS['id:cabut'];
    if(el.hasAttribute('data-ann-arc')) return 'Arsipkan atau pulihkan pengumuman ini.';
    if(el.classList.contains('mat-remove')) return TIPS['class:mat-remove'];
    if(el.classList.contains('jam-toggle')) return TIPS['class:jam-toggle'];
    return TIPS['id:'+id] || TIPS['action:'+act] || TIPS['open:'+open] || TIPS['text:'+teks]
      || (teks ? `Klik untuk "${teks}".` : 'Klik untuk menjalankan aksi ini.');
  }
  function sembunyiTip(){
    if(tipEl) tipEl.classList.remove('show');
    tipAktif=null;
  }
  function lepasSentuhan(){
    clearTimeout(tipTimer);
    if(tipSentuhan) tipHideTimer=setTimeout(sembunyiTip,2500);
    else tipSentuhanEl=null;
  }
  function tampilTip(el){
    if(!el || !el.isConnected) return;
    const isi=tipFor(el);
    if(!isi) return;
    if(!tipEl){
      tipEl=document.createElement('div'); tipEl.id='featureTip'; document.body.appendChild(tipEl);
    }
    const judul=el.dataset.tipTitle || el.getAttribute('aria-label') || (el.textContent||'').replace(/\s+/g,' ').trim() || 'Petunjuk';
    tipEl.innerHTML=`<b>${esc(judul)}</b><div>${esc(isi)}</div>`;
    tipEl.classList.add('show');
    tipAktif=el;
    const r=el.getBoundingClientRect();
    const w=tipEl.offsetWidth, h=tipEl.offsetHeight;
    let left=r.left+r.width/2-w/2;
    left=Math.max(8,Math.min(left,window.innerWidth-w-8));
    let top=r.top-h-8;
    if(top<8) top=r.bottom+8;
    if(top+h>window.innerHeight-8) top=Math.max(8,window.innerHeight-h-8);
    tipEl.style.left=left+'px'; tipEl.style.top=top+'px';
  }
  function bindTooltips(){
    if(window.__malahotspotTipsBound) return;
    window.__malahotspotTipsBound=true;
    const tipTarget=(e)=>{ const t=e.target && e.target.closest ? e.target.closest('[data-tip],button,[role="button"][tabindex]') : null; return t && t.isConnected ? t : null; };
    document.addEventListener('mouseover',(e)=>{ const el=tipTarget(e); if(el && el!==tipAktif) tampilTip(el); });
    document.addEventListener('mouseout',(e)=>{ const el=tipTarget(e); if(el && (!e.relatedTarget || !el.contains(e.relatedTarget))) sembunyiTip(); });
    document.addEventListener('focusin',(e)=>{ const el=tipTarget(e); if(el) tampilTip(el); });
    document.addEventListener('focusout',()=>sembunyiTip());
    document.addEventListener('touchstart',(e)=>{
      const el=tipTarget(e); if(!el) return;
      clearTimeout(tipHideTimer); clearTimeout(tipTimer);
      tipSentuhan=false; tipSentuhanEl=el;
      tipTimer=setTimeout(()=>{ tipSentuhan=true; tampilTip(el); },450);
    },{passive:true});
    document.addEventListener('touchend',lepasSentuhan,{passive:true});
    document.addEventListener('touchcancel',lepasSentuhan,{passive:true});
    document.addEventListener('touchmove',()=>{ clearTimeout(tipTimer); tipSentuhan=false; tipSentuhanEl=null; sembunyiTip(); },{passive:true});
    // Kalau petunjuk muncul karena tahan lama, jangan jalankan aksi tombolnya.
    document.addEventListener('click',(e)=>{
      if(!tipSentuhan || !tipSentuhanEl) return;
      const el=tipTarget(e);
      if(el===tipSentuhanEl){ e.preventDefault(); e.stopImmediatePropagation(); }
      tipSentuhan=false; tipSentuhanEl=null;
    },true);
    document.addEventListener('scroll',sembunyiTip,true);
    document.addEventListener('contextmenu',(e)=>{ if(tipTarget(e)) e.preventDefault(); });
  }

  function layout(content){
    const u=me();
    const navItems=[['dashboard','Dashboard'],...(isAdmin()?[['rekap_bulanan','Rekap Bulanan']]:[]),['tugas_saya','Tugas Saya'],['tugas_lembur','Tugas Lembur'],['qr_absen','QR Absen'],['pengumuman','Pengumuman'],['pesan','Pesan'],['profil','Profil Saya'],...MODULES.filter(m=>!m.admin||isAdmin()).map(m=>[m.key,m.label]),['logout','Keluar']];
    const nav = navItems.map(([k,l])=>{
      const c = (state.notif && state.notif.by && state.notif.by[k]) || 0;
      const badge = `<span id="navBadge-${esc(k)}" class="notif-badge nav-badge" data-key="${esc(k)}" style="${c>0?'':'display:none'}">${c>99?'99+':c}</span>`;
      return `<button data-nav="${k}" class="nav-btn ${state.view===k?'active':''}"><span class="nav-btn-left"><span>${esc(l)}</span></span>${badge}</button>`;
    }).join('');
    const total = (state.notif && state.notif.total) || 0;
    const n = total ? `<span id="notifBadge" class="notif-badge">${total>99?'99+':total}</span>` : `<span id="notifBadge" class="notif-badge" style="display:none"></span>`;
    const initials = (u?.nama||u?.email||'A').trim().slice(0,2).toUpperCase();
    const currentLabel = (navItems.find(x=>x[0]===state.view)||['','Halaman'])[1];
    const isLight = document.documentElement.classList.contains('light');
    const themeLabel = isLight ? 'Mode Malam' : 'Mode Siang';
    const brandLogo = state.logoUrl
      ? `<div class="brand-logo has-logo"><img src="${esc(state.logoUrl)}" alt="Logo aplikasi"></div>`
      : `<div class="brand-logo">RN</div>`;
    return `<div class="app app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="sb-top">
          <div class="sb-brand">
            <div class="brand-left">
              ${brandLogo}
              <div>
                <div style="display:flex;align-items:center;gap:6px"><span class="brand-name">Malahotspot</span><span class="brand-tag">Admin</span></div>
                <div class="brand-sub">Hotspot Management</div>
              </div>
            </div>
          </div>
          <nav id="mainNav" class="sb-nav">${nav}</nav>
        </div>
        <div class="sb-footer">
          <div class="sb-user">
            <div class="sb-avatar">${esc(initials)}</div>
            <div class="sb-user-info">
              <div class="sb-user-name">${esc(u?.nama||u?.email||'')}</div>
              <div class="sb-user-role">${esc(u?.role||'')}</div>
            </div>
          </div>
        </div>
      </aside>
      <div id="sidebarOverlay" class="sidebar-overlay"></div>
      <div class="main-wrapper">
        <header class="topbar">
          <div class="topbar-inner">
            <div>
              <div class="topbar-title">${esc(currentLabel)}</div>
              <div class="topbar-sub">${esc(u?.nama||u?.email||'')} · ${esc(u?.role||'')}</div>
            </div>
            <div class="topbar-right">
              <button id="themeToggle" class="btn btn-ghost" title="Ganti tema">${esc(themeLabel)}</button>
              <button id="btnNotif" class="btn btn-ghost notif-btn" title="Notifikasi">Notifikasi ${n}</button>
              <button id="menuToggle" class="btn btn-ghost menu-toggle" aria-label="Menu">Menu</button>
            </div>
          </div>
        </header>
        <main class="container">${content}</main>
      </div>
      <div id="toasts"></div>
    </div>`;
  }
  function loginView(err=''){
    const logo = state.logoUrl ? `<div class="login-logo"><img src="${esc(state.logoUrl)}" alt="Logo aplikasi"></div>` : '';
    return `<div class="login card">${logo}<h2 style="margin-top:0">Masuk</h2><p class="muted" style="margin-top:-4px">Malahotspot Admin</p>${err?`<div class="form-alert" role="alert"><b>Gagal masuk</b><ul><li>${esc(err)}</li></ul></div>`:''}<form id="loginForm" novalidate><label>Nama / Email</label><input name="identity" placeholder="Nama teknisi atau email" required autofocus><div class="muted" style="font-size:.8rem;margin-top:4px">Teknisi bisa masuk memakai nama, misalnya <b>Budi Santoso</b>, atau email.</div><label>Kata sandi</label><input name="password" type="password" placeholder="Masukkan kata sandi" required><div style="margin-top:14px"><button class="btn btn-primary" type="submit" style="width:100%">Masuk</button></div></form></div>`;
  }

  async function profilView(){
    const u=me(); const uid=u.id;
    let menunggu=null;
    try{
      const r=await pb.collection('usulan_perubahan').getList(1,5,{filter:`modul = "users" && record_id = "${uid}" && status = "Menunggu"`,sort:'-dibuat_pada'});
      menunggu=r.items[0]||null;
    }catch(e){}
    return `<div class="card">
      <h2 style="margin:0 0 6px">Profil Saya</h2>
      <p class="muted" style="margin:0">Masuk memakai <b>${esc(u.nama||u.email||'nama Anda')}</b> atau email. Kata sandi bisa diubah sendiri; perubahan nama wajib disetujui admin.</p>
      <div class="row" style="gap:16px;flex-wrap:wrap;margin-top:12px">
        <div><div class="muted" style="font-size:.8rem">Nama</div><div style="font-weight:650">${esc(u.nama||'-')}</div></div>
        <div><div class="muted" style="font-size:.8rem">Email</div><div>${esc(u.email||'-')}</div></div>
        <div><div class="muted" style="font-size:.8rem">Peran</div><div>${esc(u.role||'-')}</div></div>
      </div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">Ubah Kata Sandi</h3>
      <p class="muted" style="margin-top:-2px">Berlaku langsung tanpa persetujuan. Minimal 8 karakter.</p>
      <form id="profilPasswordForm" novalidate>
        <label for="pwLama">Kata sandi saat ini</label>
        <input id="pwLama" name="oldPassword" type="password" autocomplete="current-password" required>
        <label for="pwBaru">Kata sandi baru</label>
        <input id="pwBaru" name="password" type="password" autocomplete="new-password" minlength="8" required>
        <label for="pwKonfirmasi">Konfirmasi kata sandi baru</label>
        <input id="pwKonfirmasi" name="passwordConfirm" type="password" autocomplete="new-password" minlength="8" required>
        <div class="form-actions" style="margin-top:12px"><button class="btn btn-primary" type="submit" id="simpanPassword">Simpan Kata Sandi</button></div>
      </form>
    </div>
    <div class="card">
      <h3 style="margin-top:0">Usulkan Perubahan Nama</h3>
      <p class="muted" style="margin-top:-2px">Nama dipakai sebagai identitas login. Perubahan baru berlaku setelah admin menyetujui usulan.</p>
      ${menunggu?`<div class="form-alert" role="status"><b>Menunggu persetujuan admin</b><ul><li>${esc(JSON.stringify(menunggu.nilai_usulan||{}))}</li></ul></div>`:''}
      <form id="profilNamaForm" novalidate>
        <label for="namaUsul">Nama baru</label>
        <input id="namaUsul" name="nama" type="text" value="${esc(u.nama||'')}" required>
        <div class="form-actions" style="margin-top:12px"><button class="btn" type="submit" id="kirimUsulNama">Kirim Usulan Nama</button></div>
      </form>
    </div>`;
  }

  // Salin judul kolom ke setiap <td> sebagai data-label. Dipakai CSS mobile
  // untuk mengubah tabel menjadi kartu tanpa perlu mengubah semua template.
  function labelTableCells(root){
    const scope = (root && root.querySelectorAll) ? root : document;
    const tables = scope.querySelectorAll('table');
    for(const tbl of tables){
      let headerRow = tbl.querySelector('thead tr');
      if(!headerRow){
        for(const r of tbl.querySelectorAll('tr')){
          if(Array.from(r.children).some(c=>c.tagName==='TH')){ headerRow=r; break; }
        }
      }
      if(!headerRow) continue;
      const cols=[];
      for(const c of headerRow.children){
        if(c.tagName!=='TH') continue;
        const label=(c.textContent||'').replace(/\s+/g,' ').trim();
        const span=Math.max(1, Number(c.getAttribute('colspan'))||1);
        for(let i=0;i<span;i++) cols.push(label);
      }
      if(!cols.length) continue;
      for(const tr of tbl.querySelectorAll('tr')){
        if(tr.parentNode && tr.parentNode.tagName==='THEAD') continue;
        let idx=0;
        for(const td of tr.children){
          if(td.tagName!=='TD'){ continue; }
          const label=cols[idx];
          if(label && !td.hasAttribute('data-label')) td.setAttribute('data-label',label);
          idx += Math.max(1, Number(td.getAttribute('colspan'))||1);
        }
      }
    }
  }
  let tableObserver=null;
  function watchTables(){
    const app=$('#app');
    if(!app) return;
    labelTableCells(app);
    if(tableObserver || typeof MutationObserver==='undefined') return;
    tableObserver=new MutationObserver(()=>{ labelTableCells(app); });
    tableObserver.observe(app,{childList:true,subtree:true});
  }
  async function render(){
    bindTooltips();
    const app=$('#app');
    await refreshLogo();
    if(!(await ensureAuth())){ app.innerHTML=loginView(); $('#loginForm').onsubmit=onLogin; return; }
    await loadCache();
    let html=''; try{
      if(state.view==='dashboard') html=await dashboardView();
      else if(state.view==='rekap_bulanan') html=await rekapBulananView();
      else if(state.view==='tugas_saya') html=await tugasSayaView();
      else if(state.view==='tugas_lembur') html=await tugasLemburView();
      else if(state.view==='qr_absen') html=await qrAbsenView();
      else if(state.view==='pengumuman') html=await pengumumanView();
      else if(state.view==='pesan') html=await pesanView();
      else if(state.view==='notifikasi') html=await notifikasiView();
      else if(state.view==='profil') html=await profilView();
      else html=await moduleView(state.view);
    }catch(e){ html=`<div class="card error">${esc(e.message||e)}</div>`; }
    app.innerHTML=layout(html); bindNav(); bindActions(); bindJamPickers(); watchTables();
  }
  async function onLogin(ev){ ev.preventDefault(); const fd=new FormData(ev.target); try{ await pb.authWithPassword(fd.get('identity'), fd.get('password')); state.cache={}; state.view='dashboard'; render(); }catch(e){ await refreshLogo(); $('#app').innerHTML=loginView(e.message||'Login gagal'); $('#loginForm').onsubmit=onLogin; } }
  function computeNotifTotal(){
    if(!state.notif || !state.notif.by) return 0;
    return Object.values(state.notif.by).reduce((a,b)=>a + (Number(b)||0), 0);
  }
  function updateNotifBadge(){
    const b = $('#notifBadge'); 
    const total = computeNotifTotal();
    state.notif.total = total;
    if(b){
      if(total>0){ b.textContent = total>99?'99+':String(total); b.style.display='inline-flex'; }
      else { b.textContent=''; b.style.display='none'; }
    }
    $$('.nav-badge[data-key]').forEach(el=>{
      const k = el.dataset.key;
      const c = (state.notif && state.notif.by && state.notif.by[k]) || 0;
      if(c>0){ el.textContent = c>99?'99+':String(c); el.style.display='inline-flex'; }
      else { el.textContent=''; el.style.display='none'; }
    });
  }
  function addNotif(kind, n=1){
    if(!state.notif) state.notif={total:0, by:{}};
    if(!state.notif.by) state.notif.by={};
    const keys = Array.isArray(kind) ? kind : [kind];
    keys.filter(Boolean).forEach(k=>{
      state.notif.by[k] = (state.notif.by[k]||0) + n;
    });
    updateNotifBadge();
  }
  function clearNotif(kind){
    if(!state.notif) state.notif={total:0, by:{}};
    if(!state.notif.by) state.notif.by={};
    if(kind==='all'){ state.notif.by = {}; }
    else {
      const keys = Array.isArray(kind) ? kind : [kind];
      keys.filter(Boolean).forEach(k=>{ state.notif.by[k]=0; });
    }
    updateNotifBadge();
  }
  function syncThemeColor(){
    const meta = document.querySelector('meta[name="theme-color"]');
    if(meta) meta.setAttribute('content', document.documentElement.classList.contains('light') ? '#f3f6fb' : '#070c16');
  }
  function applyTheme(theme){
    const t = theme || localStorage.getItem('theme') || 'dark';
    if(t==='light') document.documentElement.classList.add('light');
    else document.documentElement.classList.remove('light');
    syncThemeColor();
  }
  function updateThemeToggleLabel(){
    const tt = $('#themeToggle');
    if(!tt) return;
    const isLight = document.documentElement.classList.contains('light');
    tt.textContent = isLight ? 'Mode Malam' : 'Mode Siang';
  }
  function toggleTheme(){
    const isLight = document.documentElement.classList.toggle('light');
    localStorage.setItem('theme', isLight ? 'light' : 'dark');
    syncThemeColor();
    updateThemeToggleLabel();
  }
  function bindNav(){
    $$('[data-nav]').forEach(b=>b.onclick=()=>{ 
      const v=b.dataset.nav; 
      if(v==='logout'){pb.clear();render();return;} 
      clearNotif(v);
      state.view=v; state.page=1; state.search=''; state.detail=null; 
      const sb=$('#sidebar'); if(sb) sb.classList.remove('open');
      render(); 
    });
    const nb=$('#btnNotif'); if(nb) nb.onclick=()=>{ clearNotif('all'); state.view='notifikasi'; state.page=1; state.detail=null; const sb=$('#sidebar'); if(sb) sb.classList.remove('open'); render(); };
    const mt=$('#menuToggle'), sb=$('#sidebar'), ov=$('#sidebarOverlay');
    if(mt && sb){ mt.onclick=()=>sb.classList.toggle('open'); }
    if(ov && sb){ ov.onclick=()=>sb.classList.remove('open'); }
    if(sb && !window.__sidebarOutsideBound){
      window.__sidebarOutsideBound = true;
      document.addEventListener('click', (e)=>{
        const sidebar = $('#sidebar');
        const toggle = $('#menuToggle');
        if(!sidebar || !sidebar.classList.contains('open')) return;
        if(sidebar.contains(e.target) || (toggle && toggle.contains(e.target))) return;
        sidebar.classList.remove('open');
      });
      document.addEventListener('keydown', (e)=>{
        if(e.key !== 'Escape') return;
        const sidebar = $('#sidebar');
        if(sidebar && sidebar.classList.contains('open')) sidebar.classList.remove('open');
      });
    }
    const tt=$('#themeToggle');
    if(tt) tt.onclick=toggleTheme;
  }

  async function notifikasiView(){
    clearNotif('all');
    const uid = me() && me().id;
    const groups = [];

    try{
      const r = await pb.collection('pesan_langsung').getList(1,10,{filter:`penerima = "${uid}"`, sort:'-dibuat_pada', expand:'pengirim'});
      const rows = (r.items||[]).map(m=>{
        const dari = expandName(m,'pengirim') || nameOf(state.cache.users,m.pengirim,m.pengirim) || 'Pengguna';
        const unread = !m.dibaca_pada;
        return `<div class="card" style="margin-top:8px"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><b>${esc(dari)}</b> ${unread?'<span class="badge low">baru</span>':''}<div style="margin-top:4px">${esc(String(m.isi||'').slice(0,140))}</div><div class="muted" style="margin-top:6px">${esc(witaDisplay(m.dibuat_pada))}</div></div><div><button class="btn btn-ghost" data-open="pesan:">Buka Pesan</button></div></div></div>`;
      }).join('');
      groups.push(`<div class="card"><h3 style="margin-top:0">Pesan Masuk</h3>${rows || '<div class="muted">Belum ada pesan masuk.</div>'}</div>`);
    }catch(e){
      groups.push(`<div class="card"><h3 style="margin-top:0">Pesan Masuk</h3><div class="error">${esc(e.message||'Gagal memuat pesan')}</div></div>`);
    }

    try{
      const r = await pb.collection('pengumuman').getList(1,8,{filter:'diarsipkan = false', sort:'-dibuat_pada'});
      const rows = (r.items||[]).map(a=>`<div class="card" style="margin-top:8px"><b>${esc(a.judul||'Pengumuman')}</b><div style="margin-top:4px">${esc(String(a.isi||'').slice(0,160))}</div><div class="muted" style="margin-top:6px">${esc(witaDisplay(a.dibuat_pada))}</div><div style="margin-top:8px"><button class="btn btn-ghost" data-open="pengumuman:">Lihat Pengumuman</button></div></div>`).join('');
      groups.push(`<div class="card"><h3 style="margin-top:0">Pengumuman</h3>${rows || '<div class="muted">Belum ada pengumuman.</div>'}</div>`);
    }catch(e){
      groups.push(`<div class="card"><h3 style="margin-top:0">Pengumuman</h3><div class="error">${esc(e.message||'Gagal memuat pengumuman')}</div></div>`);
    }

    try{
      const filter = isAdmin() ? 'status = "Menunggu"' : `pemohon = "${uid}"`;
      const title = isAdmin() ? 'Usulan Menunggu Persetujuan' : 'Usulan Saya';
      const r = await pb.collection('usulan_perubahan').getList(1,10,{filter, sort:'-dibuat_pada', expand:'pemohon'});
      const rows = (r.items||[]).map(u=>{
        const pemohon = expandName(u,'pemohon') || nameOf(state.cache.users,u.pemohon,u.pemohon) || '-';
        return `<div class="card" style="margin-top:8px"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><b>${esc(u.modul||'Usulan')}</b> <span class="badge">${esc(u.status||'-')}</span><div class="muted" style="margin-top:4px">Record: ${esc(u.record_id||'-')} · Pemohon: ${esc(pemohon)}</div><div class="muted" style="margin-top:4px">${esc(witaDisplay(u.dibuat_pada))}</div></div><div><button class="btn btn-ghost" data-open="usulan_perubahan:${esc(u.id)}">Buka</button></div></div></div>`;
      }).join('');
      groups.push(`<div class="card"><h3 style="margin-top:0">${esc(title)}</h3>${rows || '<div class="muted">Tidak ada usulan.</div>'}</div>`);
    }catch(e){
      groups.push(`<div class="card"><h3 style="margin-top:0">Usulan</h3><div class="error">${esc(e.message||'Gagal memuat usulan')}</div></div>`);
    }

    try{
      const [g,p,rp] = await Promise.all([
        pb.collection('layanan_gangguan').getList(1,5,{filter:taskPartnerFilter('layanan_gangguan',uid), sort:'-diubah_pada', expand:'pelanggan'}),
        pb.collection('pemasangan').getList(1,5,{filter:taskPartnerFilter('pemasangan',uid), sort:'-diubah_pada', expand:'pelanggan'}),
        pb.collection('perbaikan').getList(1,5,{filter:taskPartnerFilter('perbaikan',uid), sort:'-diubah_pada', expand:'pelanggan'})
      ]);
      const rows = []
        .concat((g.items||[]).map(it=>({col:'layanan_gangguan', label:'Gangguan', it})))
        .concat((p.items||[]).map(it=>({col:'pemasangan', label:'Pemasangan', it})))
        .concat((rp.items||[]).map(it=>({col:'perbaikan', label:'Perbaikan', it})))
        .sort((a,b)=>new Date(b.it.diubah_pada||b.it.dibuat_pada||0)-new Date(a.it.diubah_pada||a.it.dibuat_pada||0))
        .slice(0,10)
        .map(({col,label,it})=>{
          const pelanggan = expandName(it,'pelanggan') || nameOf(state.cache.pelanggan,it.pelanggan,it.pelanggan||'-');
          const info = it.keluhan || it.tindakan || '-';
          return `<div class="card" style="margin-top:8px"><div class="row" style="justify-content:space-between;align-items:flex-start"><div><b>${esc(label)}</b> · <span class="badge">${esc(it.status||'-')}</span><div style="margin-top:4px">Pelanggan: ${esc(pelanggan||'-')}</div><div class="muted" style="margin-top:4px">${esc(String(info).slice(0,100))}</div><div class="muted" style="margin-top:4px">Diperbarui: ${esc(witaDisplay(it.diubah_pada||it.dibuat_pada))}</div></div><div><button class="btn btn-ghost" data-open="${col}:${esc(it.id)}">Buka</button></div></div></div>`;
        }).join('');
      groups.push(`<div class="card"><h3 style="margin-top:0">Tugas Saya Terbaru</h3>${rows || '<div class="muted">Belum ada tugas yang ditugaskan.</div>'}</div>`);
    }catch(e){
      groups.push(`<div class="card"><h3 style="margin-top:0">Tugas Saya Terbaru</h3><div class="error">${esc(e.message||'Gagal memuat tugas')}</div></div>`);
    }

    return `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><div><h2 style="margin:0">Notifikasi</h2><p class="muted" style="margin:4px 0 0">Ringkasan pesan, pengumuman, usulan, dan tugas terbaru.</p></div><div><button class="btn btn-ghost" id="enableBrowserNotif">Aktifkan Notifikasi Browser</button></div></div></div>${groups.join('')}`;
  }

  async function dashboardView(){
    const cards=[
      ['pelanggan','Pelanggan Aktif'],
      ['layanan_gangguan','Gangguan Aktif'],
      ['perbaikan','Perbaikan Aktif'],
      ['pemasangan','Pemasangan Aktif'],
      ['inventaris_non_perangkat','Stok Non-Perangkat']
    ];
    let out='<div><div class="kpi-grid">';
    for(const [c,label] of cards){
      try{
        const r=await pb.collection(c).getList(1,1,{filter:'diarsipkan = false'});
        out+=`<div class="kpi-card kpi-link" data-nav="${esc(c)}" role="button" tabindex="0" title="Buka ${esc(label)}"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">${r.totalItems||0}</div></div>`;
      }catch{
        out+=`<div class="kpi-card kpi-link" data-nav="${esc(c)}" role="button" tabindex="0" title="Buka ${esc(label)}"><div class="kpi-label">${esc(label)}</div><div class="kpi-value">-</div></div>`;
      }
    }
    out+='</div></div><div class="card"><h3>Pengumuman Aktif</h3><div id="ann"></div></div>';
    setTimeout(async()=>{ try{ const a=await pb.collection('pengumuman').getList(1,5,{filter:'diarsipkan = false',sort:'-dibuat_pada'}); $('#ann').innerHTML=a.items.length?a.items.map(x=>`<div class="card" style="margin-top:10px"><b>${esc(x.judul)}</b><div style="margin-top:4px">${esc(x.isi)}</div><div class="muted" style="margin-top:6px">${esc(witaDisplay(x.dibuat_pada))}</div></div>`).join(''):'<div class="muted">Belum ada pengumuman.</div>'; }catch(e){ $('#ann').innerHTML=`<div class="muted">${esc(e.message)}</div>`; } },0);
    return out;
  }

  async function rekapBulananView(){
    if(!isAdmin()) return '<div class="card">Khusus admin.</div>';
    const R = window.RekapBulanan;
    if(!R) return '<div class="card error">Modul rekap belum termuat. Muat ulang halaman dengan Ctrl+F5.</div>';
    const ym = R.isMonth(state.rekapBulan) ? state.rekapBulan : R.currentMonthWita();
    state.rekapBulan = ym;
    const meta = R.monthMeta(ym);
    const map = await getPengaturanMap();
    let batasSiang = String(nilaiSetting(map['jam_batas_siang'],'12:00') || '12:00');
    if(!/^\d{2}:\d{2}$/.test(batasSiang)) batasSiang = '12:00';
    let jamLembur = String(nilaiSetting(map['jam_mulai_lembur'],'17:00') || '17:00');
    if(!/^\d{2}:\d{2}$/.test(jamLembur)) jamLembur = '17:00';

    const taskExpand = 'pelanggan,ditugaskan_ke,teknisi,teknisi_pendamping';
    const tugasFilter = (field) => `${field} >= "${meta.startWita}" && ${field} <= "${meta.endWita}"`;
    const createdFilter = `dibuat_pada >= "${meta.startUtc}" && dibuat_pada < "${meta.endUtc}"`;
    const selesaiFilter = (modul) => `status = "Selesai" && diarsipkan = false && selesai_pada ~ "${ym}"`;

    const reqs = [
      ['Absen', getAllPages('absen_hadir',{filter:`diarsipkan = false && ${tugasFilter('tanggal')}`,sort:'tanggal,jam_masuk',expand:'teknisi'})],
      ['Gangguan', getAllPages('layanan_gangguan',{filter:`diarsipkan = false && ${createdFilter}`,sort:'dibuat_pada',expand:taskExpand})],
      ['Pemasangan', getAllPages('pemasangan',{filter:`diarsipkan = false && ${tugasFilter('tanggal')}`,sort:'tanggal',expand:taskExpand})],
      ['Perbaikan', getAllPages('perbaikan',{filter:`diarsipkan = false && ${tugasFilter('tanggal')}`,sort:'tanggal',expand:taskExpand})],
      ['Mutasi', getAllPages('mutasi_inventaris',{filter:`diarsipkan = false && ${tugasFilter('tanggal')}`,sort:'tanggal',expand:'barang,dicatat_oleh'})],
      ['Pelanggan', getAllPages('pelanggan',{filter:createdFilter,sort:'dibuat_pada'})],
      ['Perangkat', getAllPages('inventaris_perangkat',{filter:'diarsipkan = false',sort:'-dibuat_pada'})],
      ['Stok', getAllPages('inventaris_non_perangkat',{filter:'diarsipkan = false',sort:'nama_barang'})],
      ['Selesai gangguan', getAllPages('layanan_gangguan',{filter:selesaiFilter('layanan_gangguan'),sort:'selesai_pada',expand:taskExpand})],
      ['Selesai pemasangan', getAllPages('pemasangan',{filter:selesaiFilter('pemasangan'),sort:'selesai_pada',expand:taskExpand})],
      ['Selesai perbaikan', getAllPages('perbaikan',{filter:selesaiFilter('perbaikan'),sort:'selesai_pada',expand:taskExpand})]
    ];
    const results = await Promise.allSettled(reqs.map(x=>x[1]));
    const data = {};
    const errs = [];
    results.forEach((r,i)=>{
      if(r.status==='fulfilled') data[i] = r.value||[];
      else { data[i] = []; errs.push(`${reqs[i][0]}: ${esc(r.reason && (r.reason.message||r.reason) || 'gagal dimuat')}`); }
    });
    const absen=data[0], gangguan=data[1], pemasangan=data[2], perbaikan=data[3], mutasi=data[4],
      pelangganBaru=data[5], perangkat=data[6], stokBarang=data[7];

    const personOf = (it, field) => expandName(it, field) || nameOf(state.cache.users, it[field], it[field]||'-');
    const customerOf = (it) => expandName(it, 'pelanggan') || nameOf(state.cache.pelanggan, it.pelanggan, it.pelanggan||'-');
    const tgl = (v) => R.witaDate(v) || '-';
    const jam = (v) => R.witaTime(v) || '-';
    const infoOf = (it) => it.keluhan || it.tindakan || it.keterangan || '-';
    const table = (heads, rows, kosong) => rows.length
      ? `<div class="table-wrap"><table class="rekap-table"><thead><tr>${heads.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
      : `<div class="muted">${esc(kosong || 'Tidak ada data pada bulan ini.')}</div>`;
    const section = (title, body, sub='') => `<section class="card rekap-section"><h3 class="rekap-sec-title">${esc(title)}</h3>${sub?`<p class="muted rekap-sec-sub">${sub}</p>`:''}${body}</section>`;

    // Semua tugas bulan ini (untuk rincian) dan semua tugas selesai bulan ini
    // (termasuk yang dibuat pada bulan sebelumnya).
    const tugasBulan = [];
    const pushTugas = (list, modul, label, tglField, utamaField) => (list||[]).forEach(it=>{
      tugasBulan.push(Object.assign({}, it, {__modul:modul, __label:label, __tanggal:it[tglField], __utama:utamaField}));
    });
    pushTugas(gangguan,'layanan_gangguan','Gangguan','dibuat_pada','ditugaskan_ke');
    pushTugas(pemasangan,'pemasangan','Pemasangan','tanggal','ditugaskan_ke');
    pushTugas(perbaikan,'perbaikan','Perbaikan','tanggal','teknisi');
    tugasBulan.sort((a,b)=>String(tgl(a.__tanggal)+jam(a.__tanggal)).localeCompare(String(tgl(b.__tanggal)+jam(b.__tanggal))));

    const petugasTugas = (it) => {
      const utama = personOf(it, it.__utama || (it.__modul==='perbaikan'?'teknisi':'ditugaskan_ke'));
      const pend = personOf(it, 'teknisi_pendamping');
      return pend && pend !== utama ? `${utama} + ${pend}` : utama;
    };

    const selesai = [];
    const seen = new Set();
    const addSelesai = (list, modul, label, utamaField) => (list||[]).forEach(it=>{
      const key = modul + ':' + it.id;
      if(seen.has(key)) return;
      seen.add(key);
      selesai.push(Object.assign({}, it, {__modul:modul, __label:label, __utama:utamaField}));
    });
    addSelesai(gangguan.filter(x=>x.status==='Selesai'),'layanan_gangguan','Gangguan','ditugaskan_ke');
    addSelesai(pemasangan.filter(x=>x.status==='Selesai'),'pemasangan','Pemasangan','ditugaskan_ke');
    addSelesai(perbaikan.filter(x=>x.status==='Selesai'),'perbaikan','Perbaikan','teknisi');
    addSelesai(data[8],'layanan_gangguan','Gangguan','ditugaskan_ke');
    addSelesai(data[9],'pemasangan','Pemasangan','ditugaskan_ke');
    addSelesai(data[10],'perbaikan','Perbaikan','teknisi');
    selesai.sort((a,b)=>String(b.selesai_pada||b.diubah_pada||b.tanggal||'').localeCompare(String(a.selesai_pada||a.diubah_pada||a.tanggal||'')));
    const lembur = selesai.filter(it=>R.isLembur(it, jamLembur));

    const absenSummary = R.summarizeAbsen(absen,{batasSiang});
    const totalHadir = absenSummary.reduce((s,p)=>s+p.hadir,0);
    const totalIzinSakit = absenSummary.reduce((s,p)=>s+p.izin+p.sakit,0);
    const stokKritis = R.stokKritis(stokBarang);
    const perangkatBaru = perangkat.filter(it=>R.witaDate(it.dibuat_pada).slice(0,7)===ym);
    const perangkatKondisi = R.summarizePerangkat(perangkat);

    const kpis = [
      ['Absen', absen.length, `${totalHadir} hadir · ${totalIzinSakit} izin/sakit`],
      ['Tugas Masuk', tugasBulan.length, `${gangguan.length} gangguan · ${pemasangan.length} pemasangan · ${perbaikan.length} perbaikan`],
      ['Tugas Selesai', selesai.length, `${lembur.length} dikerjakan pada jam lembur`],
      ['Lembur', lembur.length, `Mulai ${jamLembur} WITA`],
      ['Pelanggan Baru', pelangganBaru.length, 'Terdaftar bulan ini'],
      ['Mutasi Stok', mutasi.length, 'Pengadaan / pemakaian / penyesuaian'],
      ['Perangkat Baru', perangkatBaru.length, 'Masuk inventaris bulan ini'],
      ['Stok Kritis', stokKritis.length, 'Stok ≤ stok minimum saat ini']
    ];
    const kpiHtml = `<div class="rekap-kpis">${kpis.map(k=>`<div class="rekap-kpi"><div class="rekap-kpi-label">${esc(k[0])}</div><div class="rekap-kpi-value">${esc(String(k[1]))}</div><div class="rekap-kpi-sub">${esc(k[2])}</div></div>`).join('')}</div>`;

    const absenPersonRows = absenSummary.map(p=>`<tr><td>${esc(p.nama)}</td><td>${p.pagi}</td><td>${p.siang}</td><td>${p.hadir}</td><td>${p.izin}</td><td>${p.sakit}</td><td><b>${p.total}</b></td></tr>`);
    const absenDetail = absen.slice().sort((a,b)=>String(R.witaDate(a.tanggal)+R.witaTime(a.jam_masuk)).localeCompare(String(R.witaDate(b.tanggal)+R.witaTime(b.jam_masuk))));
    const absenDetailRows = absenDetail.map(it=>{
      const sesi = R.sesiOf(it,batasSiang);
      const metode = it.metode || '-';
      return `<tr><td>${esc(tgl(it.tanggal))}</td><td>${esc(personOf(it,'teknisi'))}</td><td><span class="badge">${esc(sesi)}</span></td><td>${esc(jam(it.jam_masuk))}</td><td>${esc(it.keterangan||'Hadir')}</td><td>${esc(metode)}</td><td>${esc(String(it.alasan||'-').slice(0,80))}</td></tr>`;
    });
    const absenHtml = section('Absensi Teknisi', table(['Teknisi','Pagi','Siang','Hadir','Izin','Sakit','Total'],absenPersonRows,'Belum ada absen pada bulan ini.')
      + `<h4 class="rekap-subjudul">Rincian Absen</h4>` + table(['Tanggal','Teknisi','Sesi','Jam (WITA)','Keterangan','Metode','Alasan'],absenDetailRows,'Belum ada rincian absen.'), `Batas Pagi/Siang ${esc(batasSiang)} WITA. Pagi/Siang dihitung dari jam absen; Izin/Sakit dihitung terpisah.`);

    const statusDefs = [
      ['Gangguan', gangguan, ['Baru','Ditindaklanjuti']],
      ['Pemasangan', pemasangan, ['Menunggu','Dikerjakan','Selesai']],
      ['Perbaikan', perbaikan, ['Belum ditindak','Diproses','Selesai']]
    ];
    const statusRows = statusDefs.map(d=>{
      const counts = R.countByStatus(d[1]);
      const rinci = d[2].map(s=>`${s}: ${counts[s]||0}`).join(' · ');
      const lain = Object.keys(counts).filter(s=>!d[2].includes(s)).map(s=>`${s}: ${counts[s]}`).join(' · ');
      return `<tr><td>${esc(d[0])}</td><td><b>${d[1].length}</b></td><td>${esc(rinci + (lain?' · '+lain:''))}</td></tr>`;
    });
    const tugasRows = tugasBulan.map(it=>`<tr><td>${esc(it.__label)}</td><td>${esc(tgl(it.__tanggal))}</td><td>${esc(customerOf(it))}</td><td>${esc(petugasTugas(it))}</td><td>${esc(it.status||'-')}</td><td>${esc(String(infoOf(it)).slice(0,90))}</td><td><button class="btn btn-ghost no-print" data-open="${esc(it.__modul)}:${esc(it.id)}">Buka</button></td></tr>`);
    const tugasHtml = section('Tugas: Gangguan, Pemasangan, Perbaikan',
      table(['Modul','Jumlah','Rincian Status'],statusRows,'Belum ada tugas.')
      + `<h4 class="rekap-subjudul">Rincian Tugas Bulan Ini</h4>`
      + table(['Modul','Tanggal','Pelanggan','Petugas','Status','Info','Aksi'],tugasRows,'Belum ada tugas pada bulan ini.'),
      'Gangguan dihitung dari tanggal dibuat; pemasangan dan perbaikan dari tanggal tugas.');

    const selesaiRows = selesai.map(it=>`<tr><td>${esc(tgl(it.selesai_pada||it.diubah_pada||it.tanggal))} ${esc(jam(it.selesai_pada||it.diubah_pada))}</td><td>${esc(it.__label)}</td><td>${esc(customerOf(it))}</td><td>${esc(petugasTugas(it))}</td><td>${esc(String(infoOf(it)).slice(0,90))}</td><td>${R.isLembur(it,jamLembur)?'<span class="badge low">Lembur</span>':'<span class="badge ok">Normal</span>'}</td></tr>`);
    const selesaiHtml = section('Tugas Selesai Bulan Ini',
      table(['Selesai (WITA)','Modul','Pelanggan','Petugas','Info','Kategori'],selesaiRows,'Belum ada tugas selesai pada bulan ini.'),
      `Termasuk tugas yang dibuat sebelum bulan ini tetapi selesai pada bulan ini.`);

    const lemburRows = lembur.map(it=>`<tr><td>${esc(tgl(it.selesai_pada||it.diubah_pada))}</td><td>${esc(jam(it.selesai_pada||it.diubah_pada))}</td><td>${esc(it.__label)}</td><td>${esc(customerOf(it))}</td><td>${esc(petugasTugas(it))}</td><td>${esc(String(infoOf(it)).slice(0,90))}</td></tr>`);
    const lemburHtml = section('Tugas Lembur', table(['Tanggal','Jam (WITA)','Modul','Pelanggan','Petugas','Info'],lemburRows,`Tidak ada tugas selesai pada atau setelah ${jamLembur} WITA.`), `Tugas selesai pada atau setelah ${esc(jamLembur)} WITA (diatur di Pengaturan).`);

    const pelangganRows = pelangganBaru.slice().sort((a,b)=>String(a.dibuat_pada||'').localeCompare(String(b.dibuat_pada||''))).map(it=>`<tr><td>${esc(tgl(it.dibuat_pada))}</td><td>${esc(it.nama||'-')}</td><td>${esc(it.nowa||'-')}</td><td>${esc(it.keterangan_lokasi||'-')}</td><td>${esc(it.sn_perangkat||'-')}</td></tr>`);
    const pelangganHtml = section('Pelanggan Baru', table(['Tanggal Daftar','Nama','No HP/WA','Lokasi','SN Perangkat'],pelangganRows,'Belum ada pelanggan baru pada bulan ini.'));

    const mutasiSummary = R.summarizeMutasi(mutasi);
    const mutasiSumRows = mutasiSummary.map(b=>`<tr><td>${esc(b.nama)}</td><td>${esc(b.satuan||'-')}</td><td>${b.masuk}</td><td>${b.keluar}</td><td>${b.penyesuaian>0?'+':''}${b.penyesuaian}</td><td>${b.transaksi}</td></tr>`);
    const mutasiDetailRows = mutasi.slice().sort((a,b)=>String(a.tanggal||'').localeCompare(String(b.tanggal||''))).map(m=>{
      const barang = (m.expand && m.expand.barang && m.expand.barang.nama_barang) || nameOf(state.cache.barang, m.barang, m.barang||'-');
      const arah = m.jenis==='Penyesuaian' && m.arah_penyesuaian ? ` (${m.arah_penyesuaian})` : '';
      return `<tr><td>${esc(tgl(m.tanggal))}</td><td>${esc(barang)}</td><td>${esc((m.jenis||'-')+arah)}</td><td>${esc(String(m.jumlah==null?'-':m.jumlah))}</td><td>${esc(String(m.stok_sesudah==null?'-':m.stok_sesudah))}</td><td>${esc(String(m.keterangan||'-').slice(0,70))}</td><td>${esc(m.dicatat_oleh ? personOf(m,'dicatat_oleh') : '-')}</td></tr>`;
    });
    const mutasiHtml = section('Mutasi & Inventaris',
      table(['Barang','Satuan','Masuk','Keluar','Penyesuaian','Transaksi'],mutasiSumRows,'Belum ada mutasi pada bulan ini.')
      + `<h4 class="rekap-subjudul">Rincian Mutasi</h4>`
      + table(['Tanggal','Barang','Jenis','Jumlah','Stok Sesudah','Keterangan','Dicatat Oleh'],mutasiDetailRows,'Belum ada rincian mutasi pada bulan ini.'),
      'Penyesuaian bertanda + menambah stok, tanda − mengurangi stok.');

    const kondisiRows = perangkatKondisi.order.map(k=>`<tr><td>${esc(k)}</td><td>${perangkatKondisi.counts[k]||0}</td></tr>`);
    const perangkatBaruRows = perangkatBaru.slice().sort((a,b)=>String(a.dibuat_pada||'').localeCompare(String(b.dibuat_pada||''))).map(p=>`<tr><td>${esc(tgl(p.dibuat_pada))}</td><td>${esc(p.no_inv||'-')}</td><td>${esc(p.nama||'-')}</td><td>${esc(p.tipe||'-')}</td><td>${esc(p.sn_serial||'-')}</td><td>${esc(p.kondisi||'-')}</td><td>${esc(p.lokasi_pemegang||'-')}</td></tr>`);
    const perangkatHtml = section('Perangkat & Inventaris',
      `<div class="rekap-two-col"><div><h4 class="rekap-subjudul">Kondisi Perangkat Saat Ini (${perangkatKondisi.total} unit)</h4>${table(['Kondisi','Jumlah'],kondisiRows,'Belum ada perangkat.')}</div><div><h4 class="rekap-subjudul">Perangkat Baru Bulan Ini (${perangkatBaru.length} unit)</h4>${table(['Tanggal','No INV','Nama','Tipe','SN','Kondisi','Lokasi'],perangkatBaruRows,'Belum ada perangkat baru.')}</div></div>`);

    const stokRows = stokKritis.map(b=>`<tr><td>${esc(b.nama)}</td><td>${esc(b.satuan||'-')}</td><td><b>${b.stok}</b></td><td>${b.minimum}</td><td><span class="badge low">${b.kurang>0?'Kurang '+b.kurang:'Pada batas'}</span></td></tr>`);
    const stokHtml = section('Stok Kritis', table(['Barang','Satuan','Stok','Stok Minimum','Status'],stokRows,'Semua stok di atas batas minimum.'), 'Stok saat ini (bukan hanya mutasi bulan ini) yang berada pada atau di bawah stok minimum.');

    const dibuat = witaDisplay(new Date().toISOString());
    const logo = state.logoUrl ? `<img src="${esc(state.logoUrl)}" alt="Logo" class="rekap-logo">` : '';
    const errHtml = errs.length ? `<div class="card error no-print"><b>Sebagian data gagal dimuat</b><br>${errs.join('<br>')}</div>` : '';
    return `<div class="card rekap-toolbar no-print">
      <div class="row" style="justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap">
        <div>
          <h2 style="margin:0 0 4px">Rekap Bulanan</h2>
          <p class="muted" style="margin:0">Pilih bulan, lalu cetak atau simpan sebagai PDF. Data dihitung langsung dari database.</p>
        </div>
        <div class="row" style="align-items:flex-end;gap:8px;flex-wrap:wrap">
          <div><label for="rekapBulan" style="margin:0 0 4px">Bulan rekap</label><input id="rekapBulan" type="month" value="${esc(ym)}" style="min-width:170px"></div>
          <button class="btn" type="button" id="rekapPrev">‹ Sebelumnya</button>
          <button class="btn" type="button" id="rekapNext">Berikutnya ›</button>
          <button class="btn" type="button" id="rekapNow">Bulan Ini</button>
          <button class="btn btn-primary" type="button" id="cetakRekap">Cetak / Simpan PDF</button>
        </div>
      </div>
    </div>
    ${errHtml}
    <div class="rekap-doc" id="rekapDoc">
      <div class="rekap-head">
        <div class="rekap-brand">${logo}<div><div class="rekap-title">Rekap Bulanan Operasional</div><div class="rekap-sub">Malahotspot · ${esc(meta.label)}</div></div></div>
        <div class="rekap-meta">Dibuat ${esc(dibuat)} WITA<br>Oleh ${esc(me().nama||me().email||'Admin')}</div>
      </div>
      ${kpiHtml}
      ${absenHtml}
      ${tugasHtml}
      ${selesaiHtml}
      ${lemburHtml}
      ${pelangganHtml}
      ${mutasiHtml}
      ${perangkatHtml}
      ${stokHtml}
      <div class="rekap-foot">Rekap otomatis Malahotspot · ${esc(meta.label)} · ${esc(dibuat)} WITA</div>
    </div>`;
  }

  async function tugasTeknisiAdminView(){
    const teknisi=(state.cache.users||[]).filter(u=>u.role==='teknisi' && u.aktif!==false)
      .sort((a,b)=>String(a.nama||a.email||'').localeCompare(String(b.nama||b.email||''),'id'));
    let html='<div class="card"><h2 style="margin:0 0 6px">Tugas Saya</h2><p class="muted" style="margin:0">Tampilan admin: daftar teknisi aktif beserta tugas masing-masing, baik sebagai teknisi utama maupun pendamping.</p></div>';
    if(!teknisi.length) return html+'<div class="card"><div class="muted">Belum ada teknisi aktif. Tambahkan akun teknisi lewat menu <b>Akun</b>.</div></div>';
    const defs=[['layanan_gangguan','Layanan Gangguan'],['pemasangan','Pemasangan'],['perbaikan','Perbaikan']];
    const semua=[];
    for(const [col,label] of defs){
      try{
        const r=await pb.collection(col).getList(1,500,{filter:'diarsipkan = false',sort:'-diubah_pada',expand:'pelanggan,ditugaskan_ke,teknisi,teknisi_pendamping'});
        r.items.forEach(it=>semua.push(Object.assign({},it,{__col:col,__label:label})));
      }catch(e){ html+=`<div class="card error">Gagal memuat ${esc(label)}: ${esc(e.message||e)}</div>`; }
    }
    const infoOf=(it)=>it.keluhan||it.tindakan||it.keterangan||'-';
    teknisi.forEach(t=>{
      const daftar=semua.filter(it=>{
        const utama=it.__col==='perbaikan'?it.teknisi:it.ditugaskan_ke;
        return String(utama||'')===String(t.id) || String(it.teknisi_pendamping||'')===String(t.id);
      });
      html+=`<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap"><div><h3 style="margin:0 0 4px">${esc(t.nama||t.email||t.id)}</h3><div class="muted" style="font-size:.84rem">${esc(t.email||'-')}${t.telepon?' · '+esc(t.telepon):''}</div></div><span class="badge">${daftar.length} tugas</span></div>`;
      if(!daftar.length) html+='<div class="muted" style="margin-top:10px">Tidak ada tugas aktif.</div>';
      else html+=`<div class="table-wrap" style="margin-top:10px"><table><tr><th>Modul</th><th>Pelanggan</th><th>Status</th><th>Peran</th><th>Info</th><th></th></tr>${daftar.map(it=>{
        const pelanggan=expandName(it,'pelanggan')||nameOf(state.cache.pelanggan,it.pelanggan,it.pelanggan||'-');
        const utama=it.__col==='perbaikan'?it.teknisi:it.ditugaskan_ke;
        const peran=String(utama||'')===String(t.id)?'Utama':'Pendamping';
        return `<tr><td>${esc(it.__label)}</td><td>${esc(pelanggan||'-')}</td><td>${esc(it.status||'-')}</td><td><span class="badge ${peran==='Utama'?'ok':''}">${peran}</span></td><td>${esc(String(infoOf(it)).slice(0,60))}</td><td><button class="btn" data-open="${it.__col}:${it.id}">Buka</button></td></tr>`;
      }).join('')}</table></div>`;
      html+='</div>';
    });
    return html;
  }

  async function tugasSayaView(){
    if(isAdmin()) return tugasTeknisiAdminView();
    const uid=me().id; let html='<div class="card"><h2>Tugas Saya</h2></div>';
    for(const [col,label,field] of [['layanan_gangguan','Layanan Gangguan','ditugaskan_ke'],['pemasangan','Pemasangan','ditugaskan_ke'],['perbaikan','Perbaikan','teknisi']]){
      try{
        const r=await pb.collection(col).getList(1,50,{filter:taskPartnerFilter(col,uid), sort:'-diubah_pada', expand:'pelanggan'});
        html+=`<div class="card"><h3>${label}</h3>`+(r.items.length?`<div class="table-wrap"><table><tr><th>Pelanggan</th><th>Status</th><th>Info</th><th></th></tr>${r.items.map(it=>{
          const pelanggan = expandName(it,'pelanggan') || nameOf(state.cache.pelanggan, it.pelanggan, it.pelanggan||'-');
          const info = it.keluhan || it.tindakan || '-';
          return `<tr><td>${esc(pelanggan||'-')}</td><td>${esc(it.status||'-')}</td><td>${esc(String(info).slice(0,60))}</td><td><button class="btn" data-open="${col}:${it.id}">Buka</button></td></tr>`;
        }).join('')}</table></div>`:'<div class="muted">Tidak ada tugas.</div>')+'</div>';
      }catch(e){ html+=`<div class="card"><h3>${label}</h3><div class="error">${esc(e.message)}</div></div>`; }
    } return html;
  }

  function witaHHMMFromStored(v){
    if(!v) return '';
    const s = String(v).trim();
    if(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s) && !/Z$/i.test(s) && s.indexOf('T')===-1){
      return s.slice(11,16);
    }
    try{
      const d = new Date(s);
      if(isNaN(d)) return '';
      const w = new Date(d.getTime() + 8*3600*1000);
      const p=n=>String(n).padStart(2,'0');
      return `${p(w.getUTCHours())}:${p(w.getUTCMinutes())}`;
    }catch(e){ return ''; }
  }

  async function tugasLemburView(){
    await loadCache();
    const map = await getPengaturanMap();
    let jamMulai = String(nilaiSetting(map['jam_mulai_lembur'],'17:00') || '17:00');
    if(!/^\d{2}:\d{2}$/.test(jamMulai)) jamMulai = '17:00';

    const defs = [
      {col:'layanan_gangguan', label:'Layanan Gangguan', infoField:'keluhan', personField:'ditugaskan_ke', expand:'pelanggan,ditugaskan_ke'},
      {col:'pemasangan', label:'Pemasangan', infoField:null, personField:'ditugaskan_ke', expand:'pelanggan,ditugaskan_ke'},
      {col:'perbaikan', label:'Perbaikan', infoField:'tindakan', personField:'teknisi', expand:'pelanggan,teknisi'},
    ];
    let rows = [];
    let errs = [];
    for(const d of defs){
      try{
        const r = await pb.collection(d.col).getList(1,200,{filter:'status = "Selesai" && diarsipkan = false', sort:'-selesai_pada,-diubah_pada', expand:d.expand});
        (r.items||[]).forEach(it=>{
          const selesai = it.selesai_pada || it.diubah_pada || '';
          const hhmm = witaHHMMFromStored(selesai);
          if(hhmm && hhmm >= jamMulai){
            const pelanggan = expandName(it,'pelanggan') || nameOf(state.cache.pelanggan, it.pelanggan, it.pelanggan||'-');
            const person = d.personField==='teknisi'
              ? (expandName(it,'teknisi') || nameOf(state.cache.users, it.teknisi, it.teknisi||'-'))
              : (expandName(it,'ditugaskan_ke') || nameOf(state.cache.users, it.ditugaskan_ke, it.ditugaskan_ke||'-'));
            const info = d.infoField ? (it[d.infoField]||'-') : '-';
            rows.push({col:d.col,label:d.label,id:it.id,pelanggan,person,info,selesai,hhmm});
          }
        });
      }catch(e){ errs.push(`${d.label}: ${esc(e.message||e)}`); }
    }
    rows.sort((a,b)=>String(b.selesai||'').localeCompare(String(a.selesai||'')));

    const body = rows.length
      ? `<div class="table-wrap"><table><thead><tr><th>Modul</th><th>Pelanggan</th><th>Petugas</th><th>Waktu Selesai (WITA)</th><th>Info</th><th>Aksi</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.label)}</td><td>${esc(x.pelanggan||'-')}</td><td>${esc(x.person||'-')}</td><td>${esc(x.selesai ? (String(x.selesai).indexOf('T')!==-1 || /Z$/i.test(String(x.selesai)) ? witaDisplay(x.selesai) : String(x.selesai).slice(0,16)) : '-')} <span class="badge">Lembur</span></td><td>${esc(String(x.info||'-').slice(0,60))}</td><td><button class="btn btn-ghost" data-open="${esc(x.col)}:${esc(x.id)}">Buka</button></td></tr>`).join('')}</tbody></table></div>`
      : '<div class="muted">Belum ada tugas selesai pada jam lembur.</div>';

    const errHtml = errs.length ? `<div class="card"><div class="error">${errs.join('<br>')}</div></div>` : '';
    const infoAdmin = isAdmin() ? `<p class="muted" style="margin:4px 0 0">Jam mulai lembur dapat diubah di menu <b>Pengaturan</b>.</p>` : '';
    return `<div class="card"><h2 style="margin:0 0 4px">Tugas Lembur</h2><p class="muted" style="margin:0">Daftar tugas yang berstatus <b>Selesai</b> pada atau setelah pukul <b>${esc(jamMulai)} WITA</b> (format 24 jam).</p>${infoAdmin}</div>${errHtml}<div class="card"><h3 style="margin-top:0">Daftar Tugas Selesai (Lembur)</h3>${body}</div>`;
  }

  async function qrAbsenView(){
    if(isAdmin()){
      return `<div class="card"><h2>QR Absen (Admin)</h2><div class="row"><button class="btn" id="genQr">Tampilkan/Refresh QR</button><button class="btn" id="refreshToday">Refresh Absen Hari Ini</button><span id="qrInfo" class="muted"></span></div>
        <div id="qrBox" style="margin:10px 0"></div><h3>Absen Hari Ini (WITA)</h3><div id="todayAbs" class="muted">Memuat...</div></div>`;
    }
    return `<div class="card"><h2>Absen Saya</h2><p class="muted">Pindai QR kantor atau input Izin/Sakit (mandiri).</p>
      <div class="row"><button class="btn" id="scanQrBtn">Pindai QR</button></div>
      <video id="qrVideo" style="max-width:320px;display:none;margin-top:8px;border-radius:8px"></video><div id="scanMsg" class="muted"></div>
      <hr><h3>Input Izin/Sakit</h3><form id="izinForm" class="grid" novalidate><div><label>Keterangan</label><select name="keterangan"><option>Izin</option><option>Sakit</option></select></div>
      <div><label>Tanggal (WITA)</label><input name="tanggal" type="date" value="${esc(todayWita())}" readonly></div>
      <div style="grid-column:1/-1"><label>Alasan</label><textarea name="alasan" placeholder="Jelaskan alasan izin/sakit..." required></textarea></div><div><button class="btn btn-primary" type="submit">Kirim</button></div></form></div>`;
  }

  async function pengumumanView(){
    const canManage=isAdmin(); let list={items:[]}; try{ list=await pb.collection('pengumuman').getList(1,50,{sort:'-dibuat_pada'});}catch(e){return `<div class="card error">${esc(e.message)}</div>`;}
    const form = canManage?`<div class="card"><h3>Buat Pengumuman</h3><form id="annForm" novalidate><label>Judul</label><input name="judul" placeholder="Judul pengumuman" required><label>Isi</label><textarea name="isi" placeholder="Tulis isi pengumuman..." required></textarea><label>Foto (opsional, otomatis dikompres)</label><input type="file" name="foto" accept="image/jpeg,image/png,image/webp"><div style="margin-top:10px"><button class="btn btn-primary" type="submit">Kirim Pengumuman</button></div></form></div>`:'';
    const items=list.items.map(x=>`<div class="card"><b>${esc(x.judul)}</b> ${x.diarsipkan?'<span class="badge">nonaktif</span>':''}<div>${esc(x.isi)}</div>${x.foto?`<div style="margin-top:6px"><a href="${esc(pb.fileUrl(x,x.foto))}" target="_blank" rel="noopener"><img src="${esc(pb.fileUrl(x,x.foto))}" alt="foto" style="max-width:220px;border:1px solid var(--border);border-radius:8px"></a></div>`:''}<div class="muted">${esc(witaDisplay(x.dibuat_pada))}</div>${canManage?`<div class="row" style="margin-top:6px"><button class="btn" data-ann-arc="${x.id}:${x.diarsipkan?'1':'0'}">${x.diarsipkan?'Pulihkan':'Arsipkan'}</button></div>`:''}</div>`).join('');
    return `<div class="card"><h2>Pengumuman</h2></div>${form}<div>${items||'<div class="card muted">Belum ada.</div>'}</div>`;
  }

  async function pesanView(){
    const users=(state.cache.users||[]).filter(u=>u.id!==me().id);
    let list={items:[]}; try{ list=await pb.collection('pesan_langsung').getList(1,50,{sort:'-dibuat_pada'});}catch(e){}
    const myId=me().id; const mine=list.items.filter(m=>m.pengirim===myId||m.penerima===myId||String(m.percakapan||'').includes(myId));
    return `<div class="card"><h2>Pesan Langsung (1-lawan-1)</h2><form id="msgForm" class="grid" novalidate><div><label>Penerima</label><select name="penerima" required><option value="">Pilih</option>${users.map(u=>`<option value="${esc(u.id)}">${esc(u.nama||u.email||u.id)}</option>`).join('')}</select></div>
      <div style="grid-column:1/-1"><label>Isi</label><textarea name="isi" placeholder="Tulis pesan..." required></textarea></div><div style="grid-column:1/-1"><label>Foto (opsional, otomatis dikompres)</label><input type="file" name="foto" accept="image/jpeg,image/png,image/webp"></div><div><button class="btn btn-primary" type="submit">Kirim Pesan</button></div></form></div>
      <div class="card"><h3>Pesan Terbaru</h3>${mine.length?`<div class="table-wrap"><table><tr><th>Waktu</th><th>Dari</th><th>Ke</th><th>Isi</th><th>Foto</th></tr>${mine.map(m=>`<tr><td>${esc(witaDisplay(m.dibuat_pada))}</td><td>${esc(m.pengirim===myId?'Saya':nameOf(state.cache.users,m.pengirim,m.pengirim))}</td><td>${esc(m.penerima===myId?'Saya':nameOf(state.cache.users,m.penerima,m.penerima))}</td><td>${esc(m.isi)}</td><td>${m.foto?`<a href="${esc(pb.fileUrl(m,m.foto))}" target="_blank" rel="noopener">Lihat</a>`:''}</td></tr>`).join('')}</table></div>`:'<div class="muted">Belum ada pesan.</div>'}</div>`;
  }

  async function getPengaturanMap(){
    const map={};
    try{
      const list=await pb.collection('pengaturan').getList(1,200);
      (list.items||[]).forEach(r=>{ map[r.kunci]=r; });
    }catch(e){}
    return map;
  }
  async function getSecretMap(){
    const map={};
    if(!isAdmin()) return map;
    try{
      const list=await pb.collection('pengaturan_rahasia').getList(1,200);
      (list.items||[]).forEach(r=>{ map[r.kunci]=r; });
    }catch(e){}
    return map;
  }
  async function getLogoRecord(){
    try{
      const list = await pb.collection('gambar_logo').getList(1,1,{sort:'-diubah_pada'});
      return (list.items||[])[0] || null;
    }catch(e){ return null; }
  }
  function logoFileName(rec){
    const v = rec && rec.logo;
    if(Array.isArray(v)) return v[0] || '';
    return typeof v === 'string' ? v : '';
  }
  function logoUrlOf(rec, fresh=false){
    const nama = logoFileName(rec);
    if(!rec || !nama) return '';
    const url = pb.fileUrl(rec, nama);
    return fresh ? `${url}?t=${Date.now()}` : url;
  }
  async function refreshLogo(){
    state.logoUrl = logoUrlOf(await getLogoRecord(), true);
  }
  function nilaiSetting(rec, def){
    if(!rec) return def;
    const v = Object.prototype.hasOwnProperty.call(rec,'nilai') ? rec.nilai : undefined;
    return (v===null||v===undefined||v==='') ? def : v;
  }
  // Jam bisa diketik manual (HH:MM). Tombol panah bawah membuka roda jam/menit
  // ala alarm HP; hasil guliran ditulis kembali ke input yang sama.
  function jamPicker(id, name, current){
    const nilai = String(current||'12:00');
    const bag = /^(\d{2}):(\d{2})$/.exec(nilai);
    const jam = bag && Number(bag[1])<=23 ? bag[1] : '12';
    const menit = bag && Number(bag[2])<=59 ? bag[2] : '00';
    const angka = (n)=>Array.from({length:n},(_,i)=>String(i).padStart(2,'0'));
    const kolom = (part, nilai)=>`<div class="jam-wheel" data-part="${part}" tabindex="0" role="listbox" aria-label="${part==='jam'?'Jam':'Menit'}"><div class="jam-wheel-inner">${angka(part==='jam'?24:60).map(v=>`<button type="button" class="jam-wheel-item ${v===nilai?'active':''}" data-value="${v}" role="option" aria-selected="${v===nilai}">${v}</button>`).join('')}</div></div>`;
    return `<div class="jam-picker" data-jam-picker="${esc(id)}">
      <div class="jam-picker-field">
        <input id="${esc(id)}" name="${esc(name)}" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="HH:MM" pattern="\\d{2}:\\d{2}" value="${esc(nilai)}">
        <button type="button" class="jam-toggle" data-tip="Jam tetap bisa diketik manual dengan format HH:MM. Klik tombol ini untuk membuka roda jam (00–23) dan menit (00–59), tanpa AM/PM." aria-expanded="false" aria-label="Buka pemilih jam ${esc(name)}"><span aria-hidden="true">▾</span></button>
      </div>
      <div class="jam-popover" hidden>${kolom('jam',jam)}<span class="jam-picker-sep">:</span>${kolom('menit',menit)}</div>
    </div>`;
  }
  function bindJamPickers(){
    const parseJam = (v)=>{
      const m = /^(\d{2}):(\d{2})$/.exec(String(v||'').trim());
      if(!m || Number(m[1])>23 || Number(m[2])>59) return null;
      return [m[1],m[2]];
    };
    const tutup = (w)=>{
      const pop = w.querySelector('.jam-popover');
      const tog = w.querySelector('.jam-toggle');
      if(pop) pop.hidden = true;
      if(tog) tog.setAttribute('aria-expanded','false');
    };
    if(!window.__jamPickerGlobalBound){
      window.__jamPickerGlobalBound = true;
      document.addEventListener('click',(ev)=>{
        $$('[data-jam-picker]').forEach(w=>{ if(!w.contains(ev.target)) tutup(w); });
      });
      document.addEventListener('keydown',(ev)=>{
        if(ev.key==='Escape') $$('[data-jam-picker]').forEach(tutup);
      });
    }
    $$('[data-jam-picker]').forEach(wrapper=>{
      if(wrapper.dataset.bound==='1') return;
      wrapper.dataset.bound='1';
      const input = wrapper.querySelector('.jam-picker-field input');
      const toggle = wrapper.querySelector('.jam-toggle');
      const popover = wrapper.querySelector('.jam-popover');
      const wheels = Array.from(wrapper.querySelectorAll('.jam-wheel'));
      if(!input || !toggle || !popover || wheels.length!==2) return;
      const ITEM = 36;
      const items = (w)=>Array.from(w.querySelectorAll('.jam-wheel-item'));
      const geserKe = (w, nilai)=>{
        const idx = items(w).findIndex(el=>el.dataset.value===nilai);
        if(idx>=0) w.scrollTop = idx*ITEM;
      };
      const baca = ()=>{
        const j = wheels[0].querySelector('.jam-wheel-item.active');
        const m = wheels[1].querySelector('.jam-wheel-item.active');
        input.value = `${(j&&j.dataset.value)||'12'}:${(m&&m.dataset.value)||'00'}`;
      };
      const pasangDariInput = ()=>{
        const v = parseJam(input.value);
        if(!v) return;
        wheels.forEach((w,i)=>{
          items(w).forEach(el=>{
            const aktif = el.dataset.value===v[i];
            el.classList.toggle('active',aktif);
            el.setAttribute('aria-selected',String(aktif));
          });
          geserKe(w,v[i]);
        });
      };
      toggle.onclick = (ev)=>{
        ev.preventDefault();
        const buka = popover.hidden;
        popover.hidden = !buka;
        toggle.setAttribute('aria-expanded',String(buka));
        if(buka) requestAnimationFrame(pasangDariInput);
      };
      wheels.forEach(w=>{
        const daftar = items(w);
        const sinkron = ()=>{
          const idx = Math.max(0, Math.min(daftar.length-1, Math.round(w.scrollTop/ITEM)));
          daftar.forEach((el,i)=>{
            const aktif = i===idx;
            el.classList.toggle('active',aktif);
            el.setAttribute('aria-selected',String(aktif));
          });
          baca();
        };
        w.addEventListener('scroll',sinkron,{passive:true});
        w.addEventListener('click',(ev)=>{
          const item = ev.target.closest('.jam-wheel-item');
          if(!item) return;
          const idx = daftar.indexOf(item);
          if(idx<0) return;
          daftar.forEach((el,i)=>{
            const aktif = i===idx;
            el.classList.toggle('active',aktif);
            el.setAttribute('aria-selected',String(aktif));
          });
          baca();
          w.scrollTo({top:idx*ITEM, behavior:'smooth'});
        });
        w.addEventListener('keydown',(ev)=>{
          if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
            ev.preventDefault();
            const idx = Math.max(0, daftar.findIndex(el=>el.classList.contains('active')));
            const next = Math.max(0, Math.min(daftar.length-1, idx+(ev.key==='ArrowDown'?1:-1)));
            w.scrollTo({top:next*ITEM, behavior:'smooth'});
          }
        });
      });
    });
  }
  function installGuideHtml(){
    const kode=(s,id='')=>`<pre class="install-code"${id?` id="${esc(id)}"`:''}><code>${esc(s)}</code></pre>`;
    const appsScript = String(window.MALAHOTSPOT_APPS_SCRIPT || '').replace(/\r\n/g,'\n').trim();
    return `<div class="card" id="panduanInstalasi">
      <details id="installGuide">
        <summary data-tip="Panduan lengkap memasang Malahotspot dengan Docker, mengisi .env, memindahkan data, masuk dashboard, menghubungkan Google Sheets, backup, dan update.">Petunjuk Instalasi Lengkap <span class="muted" style="font-weight:400">— klik untuk membuka</span></summary>
        <div class="install-guide">
          <p class="muted">Ikuti urutan ini saat memasang di komputer baru atau memindahkan aplikasi. Data tetap berada di folder <code>pb_data</code>, bukan di dalam image Docker.</p>

          <h4>1. Prasyarat</h4>
          <ol>
            <li>Windows: pasang <b>Docker Desktop</b>, lalu aktifkan <i>Start Docker Desktop when you sign in</i>. Linux: pasang Docker Engine dan plugin Compose.</li>
            <li>Siapkan folder project lengkap (berisi <code>Dockerfile</code>, <code>docker-compose.yml</code>, <code>pb_public</code>, <code>pb_hooks</code>, <code>pb_migrations</code>, dan <code>.env.example</code>).</li>
            <li>Pastikan port <b>8090</b> belum dipakai server lain. Matikan server lama yang berjalan langsung di host sebelum menjalankan Docker.</li>
          </ol>

          <h4>2. Buat file .env</h4>
          <p>Salin contoh lalu isi minimal <code>QR_SECRET</code> dengan string acak:</p>
          ${kode('Windows: copy .env.example .env\nLinux/Mac: cp .env.example .env')}
          ${kode('QR_SECRET=ganti-dengan-string-acak-panjang\n# Opsional, bisa diisi nanti dari menu Pengaturan:\nSHEETS_WEBHOOK_URL=\nSHEETS_WEBHOOK_TOKEN=')}
          <p class="muted">Jangan-commit <code>.env</code>, <code>pb_data</code>, atau binary <code>cloudflared</code>. Nilai Sheets yang diisi lewat menu Pengaturan mengalahkan <code>.env</code> dan langsung dipakai tanpa restart.</p>

          <h4>3. Pindahkan data (jika ada)</h4>
          <p>Salin folder <code>pb_data</code> dari instalasi lama ke folder project. Lakukan <b>saat server lama dimatikan</b> agar database konsisten. Jika belum ada data, biarkan folder kosong; migrasi akan membuat struktur otomatis.</p>
          ${kode('Linux: sudo chown -R 1000:1000 pb_data')}

          <h4>4. Jalankan aplikasi</h4>
          ${kode('docker compose up -d --build')}
          <p>Buka <code>http://localhost:8090</code>. Untuk akses dari komputer lain dalam jaringan, gunakan IP komputer dan izinkan port 8090 di firewall. Container otomatis hidup lagi setelah komputer restart karena <code>restart: unless-stopped</code>.</p>
          <p class="muted">Migrasi dijalankan otomatis saat start. Untuk HTTPS/akses dari luar, pasang <code>cloudflared</code> tunnel terpisah; jangan menyimpan binary-nya di repository.</p>

          <h4>5. Buat superuser dashboard PocketBase</h4>
          <p>Superuser hanya dipakai untuk membuka dashboard admin di <code>/_/</code> dan mengelola koleksi tingkat rendah:</p>
          ${kode("docker compose exec pocketbase pocketbase superuser upsert admin@example.com 'password-kuat' --dir=/pb/pb_data")}
          <p class="muted">Login halaman aplikasi memakai <b>akun aplikasi</b> (menu Akun), bukan superuser. Ganti/nonaktifkan akun pengembangan <code>admin@local.test / admin123</code> sebelum dipakai produksi.</p>

          <h4>6. Siapkan logo, jam, dan absen</h4>
          <ol>
            <li>Buka <b>Pengaturan → Logo Aplikasi</b>, unggah JPG/PNG/WebP. Gambar dikompres di browser dan tampil di sidebar, halaman masuk, serta nota cetak.</li>
            <li>Atur <b>Batas akhir absen</b>, <b>Batas Pagi/Siang</b>, dan <b>Jam mulai lembur</b>. Jam bisa diketik <code>HH:MM</code> atau dipilih lewat panah ▾ (roda jam 00–23 dan menit 00–59, tanpa AM/PM).</li>
            <li>Atur <b>interval QR</b>, <b>interval sinkron Sheets</b>, dan <b>retensi riwayat</b>. Isi retensi <b>0</b> untuk menonaktifkan penghapusan otomatis.</li>
          </ol>

          <h4>7. Hubungkan Google Sheets</h4>
          <p>Kode lengkap yang ditempel ke Google Sheets sudah ada di bawah ini (Apps Script <b>versi 2</b>). Tidak perlu membuka file lain dari repository.</p>
          <div class="install-code-wrap">
            <div class="install-code-head">
              <span><b>Code.gs</b> <span class="muted">— Apps Script v2, salin seluruh isinya</span></span>
              <button type="button" class="btn btn-ghost" id="salinAppsScript" data-tip="Salin seluruh kode Apps Script v2 ke clipboard, lalu tempel ke Code.gs di Ekstensi → Apps Script. Di HP, tahan lama hanya menampilkan petunjuk dan tidak menyalin.">Salin kode</button>
            </div>
            ${kode(appsScript || 'Kode Apps Script belum tersedia. Muat ulang halaman (Ctrl+F5).', 'kodeAppsScript')}
          </div>
          <ol>
            <li>Di spreadsheet tujuan, buka <b>Ekstensi → Apps Script</b>, hapus isi <code>Code.gs</code>, lalu tempel kode dari kotak <b>Code.gs</b> di atas.</li>
            <li>Di <b>Project Settings → Script Properties</b>, tambahkan <code>TOKEN</code> dan <code>SPREADSHEET_ID</code> (ID di antara <code>/d/</code> dan <code>/edit</code> pada URL spreadsheet). Kedua nilai ini <b>tidak</b> ditulis di dalam kode.</li>
            <li>Pilih <b>Deploy → Manage deployments → Edit → Version: New version → Deploy</b>. Pakai <i>Execute as: Me</i> dan <i>Who has access: Anyone</i>. Jangan membuat deployment baru bila URL <code>/exec</code> sudah dipakai.</li>
            <li>Di menu <b>Pengaturan → Sinkron Google Sheets</b>, tempel URL deployment dan token yang sama dengan <code>TOKEN</code>, lalu klik <b>Simpan Pengaturan</b>.</li>
            <li>Klik <b>Uji koneksi / Sinkronkan Sekarang</b>. Aplikasi menambahkan tab <code>Rekap Absen YYYY-MM</code> (matriks absen, kolom <code>Tgl 01</code>–<code>Tgl 31</code>, sel seperti <code>Pagi 08:12 | Siang 13:05</code>) dan <code>Rekap YYYY-MM</code> (seluruh data operasional bulan itu). Setiap bulan memakai tab terpisah.</li>
          </ol>

          <h4>8. Backup dan pemulihan</h4>
          <p>Jalankan backup dengan server dalam keadaan berhenti agar file database konsisten:</p>
          ${kode('docker compose stop pocketbase\ndocker compose run --rm backup\ndocker compose start pocketbase')}
          <p class="muted">Arsip masuk ke <code>backups/pb_data-&lt;waktu&gt;.tar.gz</code>. Tujuh arsip terakhir disimpan, sisanya dihapus otomatis. Untuk memulihkan, matikan server, ekstrak arsip ke <code>pb_data</code>, lalu nyalakan lagi.</p>

          <h4>9. Update aplikasi</h4>
          ${kode('git pull\ndocker compose up -d --build')}
          <p class="muted"><code>pb_data</code> dan <code>backups</code> adalah volume terpisah, jadi aman saat image di-build ulang. Setiap perubahan Apps Script juga wajib di-deploy ulang sebagai <b>New version</b>.</p>

          <h4>10. Masalah umum</h4>
          <ul>
            <li><b>Halaman kosong/theme lama:</b> hard refresh browser (Ctrl+F5). Versi aset dinaikkan tiap rilis.</li>
            <li><b>Port 8090 bentrok:</b> matikan server host atau ubah port di <code>docker-compose.yml</code>.</li>
            <li><b>Sheets gagal:</b> periksa URL <code>/exec</code>, token, <code>SPREADSHEET_ID</code>, serta status sinkron di halaman Pengaturan.</li>
            <li><b>Login superuser gagal:</b> pastikan perintah <code>superuser upsert</code> dijalankan dengan <code>--dir=/pb/pb_data</code> di dalam container.</li>
          </ul>
        </div>
      </details>
    </div>`;
  }
  async function pengaturanView(){
    if(!isAdmin()) return '<div class="card">Khusus admin.</div>';
    const map = await getPengaturanMap();
    const rahasia = await getSecretMap();
    const logoRec = await getLogoRecord();
    const logoUrl = logoUrlOf(logoRec, true);
    const logoNama = logoFileName(logoRec);
    const sheetsUrl = String(nilaiSetting(rahasia['sheets_webhook_url'],'') || '');
    const sheetsTokenAda = !!nilaiSetting(rahasia['sheets_webhook_token'],'');
    const intervalQr = Math.max(5, Number(nilaiSetting(map['interval_qr'],30)) || 30);
    let jamTutup = String(nilaiSetting(map['jam_tutup_absen'],'23:59') || '23:59');
    if(!/^\d{2}:\d{2}$/.test(jamTutup)) jamTutup='23:59';
    const intervalSheets = Math.max(1, Number(nilaiSetting(map['interval_sinkron_sheets'],5)) || 5);
    const retensiRaw = nilaiSetting(map['retensi_riwayat_hari'],0);
    const retensi = (retensiRaw===0 || retensiRaw==='0' || retensiRaw==='') ? 0 : Math.max(0, Number(retensiRaw) || 0);
    let jamMulaiLembur = String(nilaiSetting(map['jam_mulai_lembur'],'17:00') || '17:00');
    if(!/^\d{2}:\d{2}$/.test(jamMulaiLembur)) jamMulaiLembur='17:00';
    let jamBatasSiang = String(nilaiSetting(map['jam_batas_siang'],'12:00') || '12:00');
    if(!/^\d{2}:\d{2}$/.test(jamBatasSiang)) jamBatasSiang='12:00';
    const contohJam = '09:00 / 12:00 / 13:00 / 17:00';
    const lastSyncVal = nilaiSetting(map['sheets_last_sync'],'');
    let lastSyncTxt = 'Belum pernah';
    if(lastSyncVal){
      const ms = Number(lastSyncVal);
      if(!isNaN(ms) && ms>0){ try{ lastSyncTxt = witaDisplay(new Date(ms).toISOString()); }catch(e){ lastSyncTxt = String(lastSyncVal); } }
      else lastSyncTxt = String(lastSyncVal);
    }
    // Status error ditulis hook sebagai objek { message, at }; dukung juga
    // string JSON/teks lama supaya data lama tetap terbaca.
    let syncErr = null;
    const errVal = nilaiSetting(map['sheets_last_error'],'');
    if(errVal){
      let obj = null;
      if(typeof errVal === 'object') obj = errVal;
      else { try{ obj = JSON.parse(String(errVal)); }catch(e){} }
      if(obj && typeof obj === 'object'){
        syncErr = { msg:String(obj.message||''), at:Number(obj.at)||0 };
      }else{
        syncErr = { msg:String(errVal), at:0 };
      }
    }
    const errMsg = syncErr ? syncErr.msg.replace(/\s+/g,' ').trim().slice(0,300) : '';
    let errAt = '';
    if(syncErr && syncErr.at>0){ try{ errAt = witaDisplay(new Date(syncErr.at).toISOString()); }catch(e){} }
    const syncStatusHtml = errMsg
      ? `<div class="card sync-status failed"><div class="row" style="gap:8px"><span class="badge low">Gagal</span><b>Sinkron terakhir bermasalah</b></div><div class="error sync-detail">${esc(errMsg)}</div><div class="muted sync-detail">${errAt?`Tercatat ${esc(errAt)} WITA · `:''}Perbaiki lalu klik <b>Sinkronkan Sekarang</b>.</div></div>`
      : `<div class="card sync-status"><div class="row" style="gap:8px"><span class="badge ok">Normal</span><b>Tidak ada masalah sinkron</b></div><div class="muted sync-detail">Sinkron otomatis berjalan sesuai interval.</div></div>`;
    return `<div class="card"><div class="row" style="justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div><h2 style="margin:0 0 6px">Pengaturan Sistem</h2><p class="muted" style="margin:0">Atur pengaturan aplikasi dengan mudah. Ubah nilai yang diinginkan lalu klik <b>Simpan Pengaturan</b>.</p></div><button class="btn" type="button" id="bukaPanduanInstalasi" data-tip="Buka panduan instalasi lengkap di bawah halaman ini.">Petunjuk Instalasi</button></div></div>
    <div class="card">
      <h3 style="margin-top:0">Logo Aplikasi</h3>
      <p class="muted" style="margin-top:-2px">Logo tampil di sidebar, halaman masuk, dan nota cetak. Gambar otomatis dikompres di browser sebelum diunggah (JPG/PNG/WebP, maksimal 2MB setelah kompresi).</p>
      <div class="row" style="align-items:center;gap:16px;flex-wrap:wrap">
        <div class="logo-preview">${logoUrl?`<img src="${esc(logoUrl)}" alt="Pratinjau logo">`:'<span class="muted" style="font-size:.82rem;text-align:center">Belum<br>ada logo</span>'}</div>
        <form id="logoForm" style="flex:1;min-width:240px" novalidate>
          <label for="set_logo">Ganti logo</label>
          <input id="set_logo" name="logo" type="file" accept="image/jpeg,image/png,image/webp">
          <div class="row" style="gap:8px;margin-top:8px;align-items:center;flex-wrap:wrap">
            <button class="btn btn-primary" type="submit">Simpan Logo</button>
            ${logoNama?`<button class="btn" type="button" id="hapusLogo">Hapus Logo</button>`:''}
            <span class="muted" style="font-size:.82rem">${logoNama?`File saat ini: ${esc(logoNama)}`:'Belum ada logo tersimpan.'}</span>
          </div>
        </form>
      </div>
    </div>
    <form id="pengaturanForm" novalidate>
      <div class="card">
        <h3 style="margin-top:0">Absensi (QR)</h3>
        <p class="muted" style="margin-top:-2px">Pengaturan untuk absen kehadiran menggunakan QR.</p>
        <label for="set_interval_qr">Masa berlaku kode QR (detik)</label>
        <input id="set_interval_qr" name="interval_qr" type="number" min="5" step="1" value="${esc(String(intervalQr))}">
        <div class="muted" style="font-size:.82rem;margin-top:4px">Kode QR akan diperbarui otomatis setiap beberapa detik. Contoh umum: <b>30</b> detik.</div>
        <label for="set_jam_tutup">Batas akhir absen (WITA, jam 24 jam)</label>
        ${jamPicker('set_jam_tutup','jam_tutup_absen',jamTutup)}
        <div class="muted" style="font-size:.82rem;margin-top:4px">Ketik manual <code>HH:MM</code> (tanpa AM/PM), atau klik panah ▾ di samping untuk menggulir jam/menit seperti alarm HP. Misalnya <b>${esc(contohJam)}</b> atau <b>23:59</b>. Setelah jam ini, absen lewat QR tidak diterima.</div>
        <label for="set_batas_siang">Batas absen Pagi / mulai Siang (WITA, jam 24 jam)</label>
        ${jamPicker('set_batas_siang','jam_batas_siang',jamBatasSiang)}
        <div class="muted" style="font-size:.82rem;margin-top:4px">Ketik manual <code>HH:MM</code>, atau klik panah ▾ untuk menggulir jam/menit. Misalnya <b>${esc(contohJam)}</b>. Sebelum jam ini tercatat <b>Pagi</b>, setelahnya <b>Siang</b>; teknisi bisa absen dua kali sehari.</div>
      </div>
      <div class="card">
        <h3 style="margin-top:0">Sinkron Google Sheets</h3>
        <p class="muted" style="margin-top:-2px">Tempel URL deployment Apps Script dan token yang sama dengan <b>Script Property TOKEN</b>. Perubahan langsung dipakai tanpa restart server.</p>
        <p class="muted" style="margin-top:-2px">Rekap dikirim ke tab terpisah per bulan: <code>Rekap YYYY-MM</code> dan <code>Rekap Absen YYYY-MM</code>. Data bulan lama tidak tertimpa.</p>
        <label for="set_sheets_url">URL Webhook Apps Script (berakhir /exec)</label>
        <input id="set_sheets_url" name="sheets_webhook_url" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(sheetsUrl)}">
        <div class="muted" style="font-size:.82rem;margin-top:4px">Di spreadsheet: <b>Ekstensi → Apps Script</b>, salin <code>docs/apps-script-sheets.gs</code>, lalu <b>Deploy → Manage deployments → Edit → New version</b> agar URL tidak berubah.</div>
        <label for="set_sheets_token">Token webhook Sheets</label>
        <input id="set_sheets_token" name="sheets_webhook_token" type="password" autocomplete="new-password" placeholder="${sheetsTokenAda?'Kosongkan untuk mempertahankan token lama':'Masukkan token dari Script Property TOKEN'}">
        <div class="muted" style="font-size:.82rem;margin-top:4px">${sheetsTokenAda?'Token sudah tersimpan. Kosongkan kolom ini bila tidak ingin mengubahnya.':'Belum ada token tersimpan.'} Nilai di sini mengalahkan <code>.env</code>.</div>
        <label for="set_interval_sheets">Seberapa sering sinkron otomatis (menit)</label>
        <input id="set_interval_sheets" name="interval_sinkron_sheets" type="number" min="1" step="1" value="${esc(String(intervalSheets))}">
        <div class="muted" style="font-size:.82rem;margin-top:4px">Contoh: <b>5</b> berarti sinkron otomatis sekitar setiap 5 menit.</div>
        <label>Status sinkron terakhir</label>
        ${syncStatusHtml}
        <div class="muted" style="font-size:.82rem;margin-top:6px">Sinkron berhasil terakhir: <b>${esc(lastSyncTxt)}</b> (WITA). Status di atas diperbarui otomatis oleh sistem.</div>
        <div class="row" style="margin-top:12px;align-items:center"><button class="btn btn-primary" type="button" id="syncSheetsNow">Uji koneksi / Sinkronkan Sekarang</button><span id="syncSheetsMsg" class="muted" style="font-size:.85rem"></span></div>
        <div class="muted" style="font-size:.82rem;margin-top:6px">Simpan URL dan token dulu, lalu klik tombol tersebut untuk menguji koneksi sekaligus mengirim data.</div>
      </div>
      <div class="card">
        <h3 style="margin-top:0">Lembur</h3>
        <p class="muted" style="margin-top:-2px">Tentukan batas mulai jam lembur (WITA). Tugas yang <b>selesai</b> pada atau setelah jam ini akan masuk ke daftar <b>Tugas Lembur</b>.</p>
        <label for="set_jam_mulai_lembur">Jam mulai lembur (WITA, jam 24 jam)</label>
        ${jamPicker('set_jam_mulai_lembur','jam_mulai_lembur',jamMulaiLembur)}
        <div class="muted" style="font-size:.82rem;margin-top:4px">Ketik manual <code>HH:MM</code>, atau klik panah ▾ untuk menggulir jam/menit. Misalnya <b>${esc(contohJam)}</b>. Tugas yang selesai pada atau setelah jam itu dihitung lembur.</div>
      </div>
      <div class="card">
        <h3 style="margin-top:0">Riwayat Aktivitas</h3>
        <p class="muted" style="margin-top:-2px">Atur agar riwayat lama dibersihkan otomatis supaya data tidak menumpuk.</p>
        <label for="set_retensi">Simpan riwayat selama (hari)</label>
        <input id="set_retensi" name="retensi_riwayat_hari" type="number" min="0" step="1" value="${esc(String(retensi))}">
        <div class="muted" style="font-size:.82rem;margin-top:4px">Isi <b>0</b> jika tidak ingin hapus otomatis. Contoh: <b>30</b> untuk menyimpan riwayat 30 hari terakhir (yang lebih lama dihapus otomatis setiap hari).</div>
      </div>
      <div class="card">
        <div class="row" style="justify-content:space-between;align-items:center;gap:10px">
          <div class="muted" style="font-size:.9rem">Perubahan disimpan dan langsung digunakan oleh sistem.</div>
          <button class="btn btn-primary" type="submit">Simpan Pengaturan</button>
        </div>
      </div>
    </form>
    ${installGuideHtml()}`;
  }

  function getMod(k){ return MODULES.find(m=>m.key===k); }
  async function moduleView(key){
    if(key==='pengaturan') return pengaturanView();
    if(state.detail) return detailView(key, state.detail);
    const mod=getMod(key); if(!mod) return '<div class="card">Modul tidak ditemukan.</div>';
    if(mod.admin && !isAdmin()) return '<div class="card">Khusus admin.</div>';
    const noArchive = (key === 'riwayat' || key === 'pengaturan');
    const aktif = state.filterAktif!==false;
    let filter = '';
    if(key === 'users'){ filter = aktif ? 'aktif = true' : 'aktif = false'; }
    else if(!noArchive) { filter = aktif?'diarsipkan = false':'diarsipkan = true'; }
    if(key === 'inventaris_perangkat' && state.kondisiFilter){
      const kf = String(state.kondisiFilter).replace(/"/g,'');
      filter += (filter ? ' && ' : '') + `kondisi = "${kf}"`;
    }
    if(state.search){
      const sv=state.search.replace(/"/g,'');
      const smap = {
        users:['id','nama','email','telepon','role'],
        pelanggan:['id','nama','nowa','sn_perangkat','koneksi','vlan','keterangan_lokasi','teknisi.nama'],
        layanan_gangguan:['id','keluhan','status','pelanggan.nama','ditugaskan_ke.nama','teknisi_pendamping.nama'],
        perbaikan:['id','tindakan','status','pelanggan.nama','teknisi.nama','teknisi_pendamping.nama'],
        pemasangan:['id','status','pelanggan.nama','ditugaskan_ke.nama','teknisi_pendamping.nama'],
        absen_hadir:['id','keterangan','metode','alasan','teknisi.nama'],
        inventaris_perangkat:['id','no_inv','no_seri_inv','nama','tipe','sn_serial','kondisi','lokasi_pemegang'],
        inventaris_non_perangkat:['id','nama_barang','keterangan','satuan'],
        mutasi_inventaris:['id','jenis','keterangan','referensi_id','referensi_modul','barang.nama_barang'],
        usulan_perubahan:['id','modul','record_id','status','alasan_tolak','pemohon.nama'],
        riwayat:['id','modul','record_id','aksi','catatan','aktor.nama'],
        pengaturan:['id','kunci'],
        pengumuman:['id','judul','isi']
      };
      const fields = smap[key] || ['id'];
      const q = fields.map(f=>`${f} ~ "${sv}"`).join(' || ');
      filter += filter ? ` && (${q})` : `(${q})`;
    }
    const sort = key==='users' ? '-created' : (key==='riwayat' ? '-waktu' : (key==='pengaturan' ? '-diubah_pada' : '-dibuat_pada'));
    const expand = (()=>{
      if(['layanan_gangguan','pemasangan','perbaikan'].includes(key)) return 'pelanggan,teknisi,ditugaskan_ke,teknisi_pendamping';
      if(key==='absen_hadir') return 'teknisi,dicatat_oleh';
      if(key==='mutasi_inventaris') return 'barang,dicatat_oleh';
      if(key==='usulan_perubahan') return 'pemohon,peninjau';
      if(key==='riwayat') return 'aktor';
      return '';
    })();
    let list={items:[],page:1,totalPages:1,totalItems:0}; try{ list=await pb.collection(key).getList(state.page||1,50,{filter, sort, ...(expand?{expand}:{})});}catch(e){ return `<div class="card"><h2>${esc(mod.label)}</h2><div class="error">${esc(e.message)}</div></div>`; }
    const cols=mod.cols; const rows=list.items.map(it=>{
      const ambil=(key==='layanan_gangguan' && isTeknisi() && !it.ditugaskan_ke && !it.diarsipkan)
        ? `<button class="btn" data-ambil-gangguan="${esc(it.id)}">Ambil Tugas</button> ` : '';
      return `<tr>${cols.map(c=>`<td>${cell(key,c,it)}</td>`).join('')}<td>${ambil}<button class="btn" data-open="${key}:${it.id}">Buka</button></td></tr>`;
    }).join('');
    let viewLabel = key==='users' ? (aktif?'Akun aktif':'Akun nonaktif') : (noArchive ? 'Semua data' : (aktif?'Data aktif':'Data nonaktif'));
    if(key==='inventaris_perangkat' && state.kondisiFilter) viewLabel += ` · ${state.kondisiFilter}`;
    let extraTop = '';
    if(key==='pengaturan'){
      extraTop = `<div class="card"><h3 style="margin-top:0">Panduan Pengaturan Sistem</h3>
        <p class="muted" style="margin-top:0">Ubah nilai pada daftar di bawah, atau tambah kunci baru bila diperlukan. Kolom <b>Nilai</b> disimpan sebagai JSON (contoh angka: <code>30</code>, teks: <code>"23:59"</code>).</p>
        <div class="table-wrap"><table><thead><tr><th>Kunci</th><th>Fungsi</th><th>Contoh Nilai</th></tr></thead><tbody>
          <tr><td><code>interval_qr</code></td><td>Interval berlaku token QR absen (detik)</td><td><code>30</code></td></tr>
          <tr><td><code>jam_tutup_absen</code></td><td>Batas waktu absen (WITA)</td><td><code>"23:59"</code></td></tr>
          <tr><td><code>interval_sinkron_sheets</code></td><td>Interval sinkron otomatis ke Google Sheets (menit)</td><td><code>5</code></td></tr>
          <tr><td><code>retensi_riwayat_hari</code></td><td>Hapus otomatis riwayat yang lebih lama dari jumlah hari ini (0/nonaktif = tidak dihapus)</td><td><code>30</code></td></tr>
          <tr><td><code>sheets_last_sync</code></td><td>Waktu sinkron Sheets berhasil terakhir (otomatis oleh sistem)</td><td>—</td></tr>
           <tr><td><code>sheets_last_error</code></td><td>Pesan kegagalan sinkron Sheets terakhir; kosong bila tidak ada masalah (otomatis)</td><td>—</td></tr>
        </tbody></table></div>
        <p class="muted" style="margin:10px 0 0">Pengaturan lain di sistem (akun, data, penugasan, inventaris, usulan, pengumuman, dll.) dapat dikelola melalui menu masing-masing.</p></div>`;
    }
    if(key==='riwayat' && isAdmin()){
      extraTop += `<div class="card"><div class="row" style="justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap">
        <div style="flex:1;min-width:240px"><h3 style="margin:0">Bersihkan Riwayat</h3><p class="muted" style="margin:4px 0 0">Hapus riwayat aktivitas berdasarkan rentang waktu (seperti penghapusan riwayat di browser). Tindakan ini tidak dapat dibatalkan.</p></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
          <div style="min-width:220px"><label style="margin:0 0 4px">Rentang waktu</label><select id="clearRiwayatRange">
            <option value="1h">1 jam terakhir</option>
            <option value="24h">24 jam terakhir</option>
            <option value="7d">7 hari terakhir</option>
            <option value="4w">4 minggu terakhir</option>
            <option value="30d">30 hari terakhir</option>
            <option value="all">Sepanjang waktu (semua)</option>
          </select></div>
          <div><button class="btn" id="clearRiwayat">Hapus Riwayat</button></div>
        </div>
      </div></div>`;
    }
    if(key==='inventaris_perangkat'){
      try{
        // Gunakan filter yang sama dengan tabel agar rekap mengikuti pencarian,
        // toggle aktif/nonaktif, dan pilihan kondisi.
        const all = await pb.collection('inventaris_perangkat').getList(1,500,{filter});
        const map = {};
        for(const it of (all.items||[])){
          const nm=it.nama||'-', tp=it.tipe||'-', kd=it.kondisi||'-';
          const k = nm+'||'+tp+'||'+kd;
          if(!map[k]) map[k]={nama:nm, tipe:tp, kondisi:kd, jumlah:0};
          map[k].jumlah++;
        }
        let recaps = Object.values(map);
        const sortKey = state.rekapSort || 'nama';
        const cmpStr = (a,b)=>String(a||'').localeCompare(String(b||''), 'id');
        if(sortKey==='nama') recaps.sort((a,b)=>cmpStr(a.nama,b.nama)||cmpStr(a.tipe,b.tipe)||cmpStr(a.kondisi,b.kondisi));
        else if(sortKey==='tipe') recaps.sort((a,b)=>cmpStr(a.tipe,b.tipe)||cmpStr(a.nama,b.nama)||cmpStr(a.kondisi,b.kondisi));
        else if(sortKey==='kondisi') recaps.sort((a,b)=>cmpStr(a.kondisi,b.kondisi)||cmpStr(a.nama,b.nama)||cmpStr(a.tipe,b.tipe));
        else if(sortKey==='jumlah_desc') recaps.sort((a,b)=>(b.jumlah-a.jumlah)||cmpStr(a.nama,b.nama)||cmpStr(a.tipe,b.tipe));
        else if(sortKey==='jumlah_asc') recaps.sort((a,b)=>(a.jumlah-b.jumlah)||cmpStr(a.nama,b.nama)||cmpStr(a.tipe,b.tipe));
        const opts = [['nama','Nama'],['tipe','Tipe'],['kondisi','Kondisi'],['jumlah_desc','Jumlah (terbanyak)'],['jumlah_asc','Jumlah (tersedikit)']];
        const sortSel = `<label style="margin:0">Urutkan menurut</label><select id="rekapSort" style="max-width:220px">${opts.map(([v,l])=>`<option value="${v}" ${sortKey===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
        extraTop = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><div><h3 style="margin:0">Rekap Unit (${esc(viewLabel)})</h3><p class="muted" style="margin:4px 0 0">Jumlah dihitung otomatis dari unit yang tampil di tabel (bukan input manual).</p></div><div class="row" style="gap:6px;align-items:center">${sortSel}</div></div>${recaps.length?`<div class="table-wrap"><table><thead><tr><th>Nama</th><th>Tipe</th><th>Kondisi</th><th>Jumlah</th></tr></thead><tbody>${recaps.map(r=>`<tr><td>${esc(r.nama)}</td><td>${esc(r.tipe)}</td><td>${esc(r.kondisi)}</td><td><b>${r.jumlah}</b></td></tr>`).join('')}</tbody></table></div>`:'<div class="muted">Belum ada data.</div>'}</div>`;
      }catch(e){ extraTop = `<div class="card"><div class="error">Gagal memuat rekap: ${esc(e.message)}</div></div>`; }
    }
    if(key==='mutasi_inventaris' && aktif){
      try{
        const [muts, barangs] = await Promise.all([
          pb.collection('mutasi_inventaris').getList(1,500,{filter:'diarsipkan = false', sort:'-tanggal,-dibuat_pada', expand:'barang'}),
          pb.collection('inventaris_non_perangkat').getList(1,500,{filter:'diarsipkan = false', sort:'nama_barang'})
        ]);
        const byBarang = {};
        for(const b of (barangs.items||[])){
          byBarang[b.id] = { id:b.id, nama:b.nama_barang||'-', satuan:b.satuan||'', stok:Number(b.stok||0), masuk:0, keluar:0, penyesuaian:0 };
        }
        for(const m of (muts.items||[])){
          const bid = m.barang;
          if(!bid) continue;
          if(!byBarang[bid]) byBarang[bid] = { id:bid, nama:(m.expand&&m.expand.barang&&m.expand.barang.nama_barang)||bid, satuan:(m.expand&&m.expand.barang&&m.expand.barang.satuan)||'', stok:0, masuk:0, keluar:0, penyesuaian:0 };
          const j = Number(m.jumlah||0);
          if(m.jenis==='Pengadaan') byBarang[bid].masuk += j;
          else if(m.jenis==='Pemakaian') byBarang[bid].keluar += j;
          else if(m.jenis==='Penyesuaian'){
            const arah = String(m.arah_penyesuaian||'');
            if(arah==='Kurang') byBarang[bid].penyesuaian -= j;
            else byBarang[bid].penyesuaian += j;
          }
        }
        const rowsR = Object.values(byBarang).sort((a,b)=>String(a.nama).localeCompare(String(b.nama),'id'));
        const totalMasuk = rowsR.reduce((s,r)=>s+r.masuk,0);
        const totalKeluar = rowsR.reduce((s,r)=>s+r.keluar,0);
        extraTop += `<div class="card"><div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><div><h3 style="margin:0">Ringkasan Masuk / Keluar / Stok</h3><p class="muted" style="margin:4px 0 0">Total dari mutasi aktif. Stok saat ini mengikuti data barang.</p></div><div class="muted">Masuk: <b>${totalMasuk}</b> · Keluar: <b>${totalKeluar}</b></div></div>${rowsR.length?`<div class="table-wrap"><table><thead><tr><th>Barang</th><th>Masuk</th><th>Keluar</th><th>Penyesuaian</th><th>Stok Saat Ini</th></tr></thead><tbody>${rowsR.map(r=>`<tr><td>${esc(r.nama)}${r.satuan?` <span class="muted">(${esc(r.satuan)})</span>`:''}</td><td>${r.masuk}</td><td>${r.keluar}</td><td>${r.penyesuaian>0?'+':''}${r.penyesuaian}</td><td><b>${r.stok}</b></td></tr>`).join('')}</tbody></table></div>`:'<div class="muted">Belum ada data.</div>'}</div>`;
      }catch(e){ extraTop += `<div class="card"><div class="error">Gagal memuat ringkasan: ${esc(e.message)}</div></div>`; }
    }
    const aktifToggle = noArchive ? '' : `<label style="display:flex;gap:4px;align-items:center"><input type="checkbox" id="aktifOnly" ${aktif?'checked':''}> ${key==='users'?'Aktif':'Data aktif'}</label>`;
    const kondisiSelect = key==='inventaris_perangkat' ? `<select id="kondisiFilter" style="max-width:170px"><option value="">Semua kondisi</option>${['Baik','Terpasang','Rusak','Nonaktif','Cabutan'].map(k=>`<option value="${k}" ${state.kondisiFilter===k?'selected':''}>${k}</option>`).join('')}</select>` : '';
    return `${extraTop}<div class="card"><div class="toolbar"><h2>${esc(mod.label)} <span class="badge">${esc(viewLabel)}</span></h2><div class="row"><input id="searchBox" placeholder="Cari data..." value="${esc(state.search||'')}">${kondisiSelect}${aktifToggle}<button class="btn btn-ghost" id="btnSearch">Cari</button>${canCreate(key)?`<button class="btn btn-primary" id="btnNew" data-new="${key}">+ Tambah</button>`:''}</div></div>
      <div class="table-wrap" style="overflow:auto"><table><thead><tr>${cols.map(c=>`<th>${esc(colLabel(key,c))}</th>`).join('')}<th>Aksi</th></tr></thead><tbody>${rows||'<tr><td colspan="99" class="muted">Tidak ada data.</td></tr>'}</tbody></table></div>
      <div class="row" style="margin-top:8px"><span class="muted">Hal ${list.page}/${list.totalPages} (${list.totalItems})</span><button class="btn" id="prevPage" ${list.page<=1?'disabled':''}>Prev</button><button class="btn" id="nextPage" ${list.page>=list.totalPages?'disabled':''}>Next</button></div></div>`;
  }

  async function detailView(key,id){
    const expand = (()=>{
      if(['layanan_gangguan','pemasangan','perbaikan'].includes(key)) return 'pelanggan,teknisi,ditugaskan_ke,teknisi_pendamping';
      if(key==='absen_hadir') return 'teknisi,dicatat_oleh';
      if(key==='mutasi_inventaris') return 'barang,dicatat_oleh';
      if(key==='usulan_perubahan') return 'pemohon,peninjau';
      if(key==='riwayat') return 'aktor';
      return '';
    })();
    let rec; try{ rec=await pb.collection(key).getOne(id, expand?{expand}:{ }); }catch(e){ return `<div class="card error">${esc(e.message)}</div>`; }
    const mod=getMod(key); const canArc = isAdmin() && rec.diarsipkan!==undefined;
    let extra='';
    if(key==='usulan_perubahan'){
      const st=rec.status; const mine = rec.pemohon===me().id;
      extra = `<div class="card" style="margin-top:8px"><h3>Aksi Usulan</h3>${isAdmin() && st==='Menunggu'?`<label>Nilai usulan (JSON, untuk "Ubah lalu setujui")</label><textarea id="uNilai" rows="4">${esc(typeof rec.nilai_usulan==='string'?rec.nilai_usulan:JSON.stringify(rec.nilai_usulan||{},null,2))}</textarea><div class="row" style="margin-top:8px"><button class="btn" id="uApprove">Setujui</button><button class="btn" id="uApproveEdit">Ubah lalu Setujui</button><button class="btn" id="uReject">Tolak</button></div>`:''}${mine && st==='Menunggu'?`<div class="row" style="margin-top:8px"><button class="btn" id="uWithdraw">Tarik Usulan Saya</button></div>`:''}<div id="uMsg" class="muted"></div></div>`;
    }
    if(key==='layanan_gangguan' && rec && rec.id){
      const diambil=!!rec.ditugaskan_ke;
      const saya=diambil && rec.ditugaskan_ke===me().id;
      extra += `<div class="card" style="margin-top:8px"><h3>Tindak Lanjut</h3><p class="muted" style="margin-top:-2px">Gangguan adalah notice. Teknisi mengambil tugas lewat tombol di bawah; Perbaikan dibuat otomatis dan muncul di menu Perbaikan.</p><div class="row">${isTeknisi() && !diambil ? `<button class="btn btn-primary" id="ambilGangguan">Ambil Tugas</button>`:''}${saya?'<span class="badge">Tugas diambil Anda</span>':''}<button class="btn" id="buatPerbaikanDariGangguan">Buka/Buat Perbaikan</button></div></div>`;
    }
    if((key==='pemasangan' || key==='perbaikan') && rec && rec.id && (isAdmin() || isTeknisi())){
      await loadCache();
      const devIds = Array.isArray(rec.perangkat) ? rec.perangkat : (rec.perangkat ? [rec.perangkat] : []);
      if(devIds.length){
        const rows = devIds.map(did=>{
          const d = (state.cache.perangkat||[]).find(x=>String(x.id)===String(did)) || {};
          const label = `${d.nama||'Perangkat'}${d.sn_serial?(' · SN '+d.sn_serial):''}${d.kondisi?(' · '+d.kondisi):''}`;
          return `<div class="row" style="justify-content:space-between;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid var(--border)"><span>${esc(label)}</span><button class="btn btn-ghost" data-cabut="${esc(did)}">Cabut</button></div>`;
        }).join('');
        extra += `<div class="card" style="margin-top:8px"><h3>Perangkat Terkait</h3><p class="muted" style="margin-top:-2px">Cabut perangkat jika sudah dilepas dari pelanggan.</p>${rows}</div>`;
      }
    }
    if(key==='pemasangan' && !isAdmin() && rec && rec.id){
      const pelOpts = (state.cache.pelanggan||[]).filter(p=>!p.diarsipkan).map(p=>`<option value="${esc(p.id)}" ${String(rec.pelanggan||'')===String(p.id)?'selected':''}>${esc(p.nama||p.id)}</option>`).join('');
      extra += `<div class="card" style="margin-top:8px"><h3>Usulkan Perubahan Pelanggan</h3><p class="muted" style="margin-top:-2px">Nama pelanggan ditentukan oleh admin. Jika perlu diubah, kirim usulan dan tunggu persetujuan admin.</p>
        <label for="usulPelanggan">Pelanggan yang diusulkan</label>
        <select id="usulPelanggan"><option value="">-- Pilih pelanggan --</option>${pelOpts}</select>
        <div class="row" style="margin-top:10px"><button class="btn btn-primary" type="button" id="kirimUsulPelanggan">Kirim Usulan</button></div>
        <div id="usulPelangganMsg" class="muted" style="margin-top:8px"></div>
      </div>`;
    }
    if(key==='users' && isAdmin()){
      try{
        const [g,p,rp] = await Promise.all([
          pb.collection('layanan_gangguan').getList(1,50,{filter:taskPartnerFilter('layanan_gangguan',id)}),
          pb.collection('pemasangan').getList(1,50,{filter:taskPartnerFilter('pemasangan',id)}),
          pb.collection('perbaikan').getList(1,50,{filter:taskPartnerFilter('perbaikan',id)})
        ]);
        const rows = [
          ...g.items.map(x=>({modul:'Gangguan', id:x.id, status:x.status, info:x.keluhan||''})),
          ...p.items.map(x=>({modul:'Pemasangan', id:x.id, status:x.status, info:''})),
          ...rp.items.map(x=>({modul:'Perbaikan', id:x.id, status:x.status, info:x.tindakan||''}))
        ];
        const techOptions = (state.cache.users||[]).filter(u=>u.id!==id && u.aktif!==false).map(u=>`<option value="${esc(u.id)}">${esc(u.nama||u.email||u.id)} (${esc(u.role||'')})</option>`).join('');
        extra += `<div class="card" style="margin-top:8px"><h3>Penugasan Aktif</h3><p class="muted">Sebelum menonaktifkan teknisi, pindahkan atau kosongkan penugasan berikut (sesuai aturan).</p>
        ${rows.length?`<div class="row" style="margin:8px 0"><label style="margin:0">Pindahkan semua ke</label><select id="reassignTo" style="max-width:260px"><option value="">-- pilih teknisi --</option>${techOptions}</select><button class="btn" id="bulkReassign">Pindahkan Semua</button><button class="btn" id="bulkClear">Kosongkan Semua</button></div>`:''}
        ${rows.length?`<div class="table-wrap"><table><thead><tr><th>Modul</th><th>ID</th><th>Status</th><th>Info</th><th>Aksi</th></tr></thead><tbody>${rows.map(t=>`<tr><td>${esc(t.modul)}</td><td>${esc(t.id.slice(0,8))}</td><td>${esc(t.status||'')}</td><td>${esc(String(t.info).slice(0,50))}</td><td><button class="btn" data-open="${t.modul==='Gangguan'?'layanan_gangguan':t.modul==='Pemasangan'?'pemasangan':'perbaikan'}:${t.id}">Buka</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="muted">Tidak ada penugasan aktif.</div>'}</div>`;
      }catch(e){ extra += `<div class="card"><div class="error">${esc(e.message)}</div></div>`; }
    }
    if(key==='pelanggan'){
      try{
        await loadCache();
        let histItems = [];
        try{
          const hr = await pb.collection('riwayat_pemasangan_perangkat').getList(1, 300, {filter:`pelanggan = "${id}"`, sort:'tanggal_pasang,dibuat_pada', expand:'perangkat,pemasangan,perbaikan'});
          histItems = (hr.items||[]).slice().sort((a,b)=>new Date(a.tanggal_pasang||a.dibuat_pada||0)-new Date(b.tanggal_pasang||b.dibuat_pada||0));
        }catch(_){ histItems = []; }

        const devName = (it)=>{
          const d = (it && it.expand && it.expand.perangkat) ? it.expand.perangkat : (state.cache.perangkat||[]).find(x=>String(x.id)===String(it.perangkat));
          if(!d) return String(it.perangkat||'-');
          return `${d.nama||'-'}${d.tipe?(' ('+d.tipe+')'):''}${d.sn_serial?(' SN:'+d.sn_serial):''}`;
        };

        if(histItems.length){
          const first = histItems.find(x=>String(x.jenis)==='Pemasangan Pertama') || histItems[0];
          const aktif = histItems.filter(x=>String(x.status)==='Aktif');
          const firstDev = first ? devName(first) : '-';
          const firstDate = first ? witaDisplay(first.tanggal_pasang) : '-';
          const curTxt = aktif.length ? aktif.map(devName).map(esc).join(', ') : '<span class="muted">Belum ada perangkat aktif</span>';
          const summary = `<div class="card" style="margin-top:8px"><h3>Ringkasan Pemasangan Pelanggan</h3>
            <div class="row" style="gap:12px;flex-wrap:wrap">
              <div style="flex:1;min-width:220px"><div class="muted" style="font-size:.85rem">Pemasangan Pertama</div><div><b>${esc(firstDate)}</b></div><div>${esc(firstDev)}</div></div>
              <div style="flex:1;min-width:220px"><div class="muted" style="font-size:.85rem">Perangkat Saat Ini (Aktif)</div><div>${curTxt}</div></div>
            </div></div>`;

          const canCabut = isAdmin() || isTeknisi();
          const rows = histItems.map((it,idx)=>{
            const srcCol = it.pemasangan ? 'pemasangan' : (it.perbaikan ? 'perbaikan' : '');
            const srcId = it.pemasangan || it.perbaikan || '';
            const srcBtn = srcCol && srcId ? `<button class="btn btn-ghost" data-open="${esc(srcCol)}:${esc(srcId)}">Buka</button>` : '<span class="muted">-</span>';
            const dilepas = it.tanggal_dilepas ? esc(witaDisplay(it.tanggal_dilepas)) : '<span class="muted">-</span>';
            const jenisBadge = String(it.jenis)==='Pemasangan Pertama' ? '<span class="badge">Pemasangan Pertama</span>' : `<span class="badge">${esc(it.jenis||'Penggantian')}</span>`;
            const statusBadge = String(it.status)==='Aktif' ? '<span class="badge ok">Aktif</span>' : `<span class="badge">${esc(it.status||'-')}</span>`;
            const dev = (it.expand && it.expand.perangkat) ? it.expand.perangkat : (state.cache.perangkat||[]).find(x=>String(x.id)===String(it.perangkat));
            const cabutBtn = canCabut && String(it.status)==='Aktif' && it.perangkat && String(dev.kondisi||'')!=='Cabutan'
              ? ` <button class="btn btn-ghost" data-cabut="${esc(it.perangkat)}">Cabut</button>` : '';
            return `<tr><td>${idx+1}</td><td>${esc(witaDisplay(it.tanggal_pasang))}</td><td>${dilepas}</td><td>${jenisBadge}</td><td>${statusBadge}</td><td>${esc(devName(it))}${cabutBtn}</td><td>${srcBtn}</td></tr>`;
          }).join('');
          extra += `${summary}<div class="card" style="margin-top:8px"><h3>Riwayat Pemasangan & Pergantian Perangkat</h3><p class="muted" style="margin-top:-2px">Seluruh riwayat pemasangan perangkat pelanggan ini tercatat (pertama dan setiap pergantian). Perangkat aktif dapat dicabut langsung lewat tombol Cabut.</p><div class="table-wrap"><table><thead><tr><th>#</th><th>Tanggal Pasang</th><th>Tanggal Dilepas</th><th>Jenis</th><th>Status</th><th>Perangkat</th><th>Sumber</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
        } else {
          // fallback dari data pemasangan (kompatibilitas)
          const r = await pb.collection('pemasangan').getList(1, 200, {filter:`pelanggan = "${id}"`, sort:'tanggal,dibuat_pada'});
          const items = (r.items||[]).slice().sort((a,b)=>new Date(a.tanggal||a.dibuat_pada||0)-new Date(b.tanggal||b.dibuat_pada||0));
          const devNameById = (did)=>{
            const d = (state.cache.perangkat||[]).find(x=>String(x.id)===String(did));
            if(!d) return String(did||'-');
            return `${d.nama||'-'}${d.tipe?(' ('+d.tipe+')'):''}${d.sn_serial?(' SN:'+d.sn_serial):''}`;
          };
          const canCabut = isAdmin() || isTeknisi();
          const rows = items.map((it,idx)=>{
            const devs = Array.isArray(it.perangkat)?it.perangkat:(it.perangkat?[it.perangkat]:[]);
            const devTxt = devs.length ? devs.map(did=>{
              const d = (state.cache.perangkat||[]).find(x=>String(x.id)===String(did));
              const cabutBtn = canCabut && d && String(d.kondisi||'')!=='Cabutan' ? ` <button class="btn btn-ghost" data-cabut="${esc(did)}">Cabut</button>` : '';
              return esc(devNameById(did)) + cabutBtn;
            }).join(', ') : '<span class="muted">-</span>';
            const mark = idx===0 ? ' <span class="badge">Pemasangan Pertama</span>' : ` <span class="muted">(ke-${idx+1})</span>`;
            return `<tr><td>${idx+1}${mark}</td><td>${esc(witaDisplay(it.tanggal||it.dibuat_pada))}</td><td>${esc(it.status||'-')}</td><td>${devTxt}</td><td><button class="btn btn-ghost" data-open="pemasangan:${esc(it.id)}">Buka</button></td></tr>`;
          }).join('');
          extra += `<div class="card" style="margin-top:8px"><h3>Riwayat Pemasangan Perangkat</h3><p class="muted" style="margin-top:-2px">Riwayat dari data pemasangan (riwayat eksplisit belum tersedia).</p>${items.length?`<div class="table-wrap"><table><thead><tr><th>#</th><th>Tanggal</th><th>Status</th><th>Perangkat</th><th>Aksi</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<div class="muted">Belum ada riwayat pemasangan untuk pelanggan ini.</div>'}</div>`;
        }
      }catch(e){ extra += `<div class="card" style="margin-top:8px"><h3>Riwayat Pemasangan Perangkat</h3><div class="error">${esc(e.message||'Gagal memuat riwayat pemasangan')}</div></div>`; }
    }
    if(key==='inventaris_perangkat'){
      try{
        await loadCache();
        let histItems = [];
        try{
          const hr = await pb.collection('riwayat_pemasangan_perangkat').getList(1, 300, {filter:`perangkat = "${id}"`, sort:'tanggal_pasang,dibuat_pada', expand:'pelanggan,pemasangan,perbaikan'});
          histItems = (hr.items||[]).slice().sort((a,b)=>new Date(a.tanggal_pasang||a.dibuat_pada||0)-new Date(b.tanggal_pasang||b.dibuat_pada||0));
        }catch(_){ histItems = []; }

        if(histItems.length){
          const rows = histItems.map((it,idx)=>{
            const pel = expandName(it,'pelanggan') || nameOf(state.cache.pelanggan, it.pelanggan, it.pelanggan||'-');
            const srcCol = it.pemasangan ? 'pemasangan' : (it.perbaikan ? 'perbaikan' : '');
            const srcId = it.pemasangan || it.perbaikan || '';
            const srcBtn = srcCol && srcId ? `<button class="btn btn-ghost" data-open="${esc(srcCol)}:${esc(srcId)}">Buka</button>` : '<span class="muted">-</span>';
            const dilepas = it.tanggal_dilepas ? esc(witaDisplay(it.tanggal_dilepas)) : '<span class="muted">-</span>';
            const jenisBadge = String(it.jenis)==='Pemasangan Pertama' ? '<span class="badge">Pemasangan Pertama</span>' : `<span class="badge">${esc(it.jenis||'Penggantian')}</span>`;
            const statusBadge = String(it.status)==='Aktif' ? '<span class="badge ok">Aktif</span>' : `<span class="badge">${esc(it.status||'-')}</span>`;
            return `<tr><td>${idx+1}</td><td>${esc(witaDisplay(it.tanggal_pasang))}</td><td>${dilepas}</td><td>${jenisBadge}</td><td>${statusBadge}</td><td>${esc(pel||'-')}</td><td>${srcBtn}</td></tr>`;
          }).join('');
          extra += `<div class="card" style="margin-top:8px"><h3>Riwayat Pemasangan/Pemakaian Perangkat</h3><p class="muted" style="margin-top:-2px">Riwayat pemasangan dan pergantian perangkat ini pada pelanggan (tercatat otomatis).</p><div class="table-wrap"><table><thead><tr><th>#</th><th>Tanggal Pasang</th><th>Tanggal Dilepas</th><th>Jenis</th><th>Status</th><th>Pelanggan</th><th>Sumber</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
        } else {
          // fallback dari data tugas
          const [rp, rr] = await Promise.all([
            pb.collection('pemasangan').getList(1,200,{sort:'-tanggal,-dibuat_pada', expand:'pelanggan'}),
            pb.collection('perbaikan').getList(1,200,{sort:'-tanggal,-dibuat_pada', expand:'pelanggan'})
          ]);
          const hasDev = (it)=>{ const d=Array.isArray(it.perangkat)?it.perangkat:(it.perangkat?[it.perangkat]:[]); return d.map(String).includes(String(id)); };
          const list = []
            .concat((rp.items||[]).filter(hasDev).map(it=>({modul:'Pemasangan', col:'pemasangan', tanggal:it.tanggal||it.dibuat_pada, status:it.status, pelanggan: expandName(it,'pelanggan')||nameOf(state.cache.pelanggan,it.pelanggan,it.pelanggan||'-'), rid:it.id})))
            .concat((rr.items||[]).filter(hasDev).map(it=>({modul:'Perbaikan', col:'perbaikan', tanggal:it.tanggal||it.dibuat_pada, status:it.status, pelanggan: expandName(it,'pelanggan')||nameOf(state.cache.pelanggan,it.pelanggan,it.pelanggan||'-'), rid:it.id})))
            .sort((a,b)=>new Date(a.tanggal||0)-new Date(b.tanggal||0));
          const rows = list.map((it,idx)=>`<tr><td>${idx+1}</td><td>${esc(witaDisplay(it.tanggal))}</td><td>${esc(it.modul)}</td><td>${esc(it.pelanggan||'-')}</td><td>${esc(it.status||'-')}</td><td><button class="btn btn-ghost" data-open="${esc(it.col)}:${esc(it.rid)}">Buka</button></td></tr>`).join('');
          extra += `<div class="card" style="margin-top:8px"><h3>Riwayat Pemasangan/Pemakaian Perangkat</h3><p class="muted" style="margin-top:-2px">Riwayat dari data tugas (riwayat eksplisit belum tersedia).</p>${list.length?`<div class="table-wrap"><table><thead><tr><th>#</th><th>Tanggal</th><th>Modul</th><th>Pelanggan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<div class="muted">Belum ada riwayat pemasangan/pemakaian untuk perangkat ini.</div>'}</div>`;
        }
      }catch(e){ extra += `<div class="card" style="margin-top:8px"><h3>Riwayat Pemasangan/Pemakaian Perangkat</h3><div class="error">${esc(e.message||'Gagal memuat riwayat perangkat')}</div></div>`; }
    }
    let comments='';
    if(mod && mod.task){
      let cm=[]; try{ cm=(await pb.collection('komentar_tugas').getList(1,50,{filter:`modul_referensi = "${key}" && referensi_id = "${id}"`, sort:'dibuat_pada'})).items; }catch{}
      comments = `<div class="card"><h3>Komentar Tugas</h3><div>${cm.map(c=>`<div class="card"><div>${esc(c.isi)}</div>${c.foto?`<div style="margin-top:6px"><a href="${esc(pb.fileUrl(c,c.foto))}" target="_blank" rel="noopener"><img src="${esc(pb.fileUrl(c,c.foto))}" alt="foto" style="max-width:180px;border:1px solid var(--border);border-radius:8px"></a></div>`:''}<div class="muted">${esc(nameOf(state.cache.users,c.pengirim,c.pengirim))} · ${esc(witaDisplay(c.dibuat_pada))}</div></div>`).join('')||'<div class="muted">Belum ada komentar.</div>'}</div>
        <form id="commentForm" novalidate><label>Tambah komentar</label><textarea name="isi" placeholder="Tulis komentar..." required></textarea><label>Foto (opsional, otomatis dikompres)</label><input type="file" name="foto" accept="image/jpeg,image/png,image/webp"><div style="margin-top:8px"><button class="btn btn-primary" type="submit">Kirim Komentar</button></div></form></div>`;
    }
    const photoFields = ['foto_rumah','foto_perangkat','foto_sebelum','foto_sesudah','foto'];
    const photos = photoFields.filter(f=>rec[f]).map(f=>`<div style="margin:6px 0"><div class="muted">${esc(f)}</div><a href="${esc(pb.fileUrl(rec, rec[f]))}" target="_blank" rel="noopener"><img src="${esc(pb.fileUrl(rec, rec[f]))}" alt="${esc(f)}" style="max-width:220px;border:1px solid var(--border);border-radius:8px"></a></div>`).join('');
    // Kartu info terformat untuk data master utama
    function infoCard(fields){
      const rows = fields.filter(([,v])=>v!=null&&v!=='').map(([l,v,href])=>{
        const val = href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(v)}</a>` : esc(v);
        return `<tr><td class="muted" style="white-space:nowrap;padding:4px 10px 4px 0;vertical-align:top">${esc(l)}</td><td style="padding:4px 0;word-break:break-all">${val}</td></tr>`;
      }).join('');
      return rows ? `<table style="width:100%;border-collapse:collapse;margin-bottom:8px">${rows}</table>` : '';
    }
    let infoHtml = '';
    if(key === 'pelanggan'){
      const tek = nameOf(state.cache.users, rec.teknisi, rec.teknisi||'-');
      const statusBadge = rec.diarsipkan ? ' <span class="badge low">Nonaktif</span>' : ' <span class="badge">Aktif</span>';
      const mapsLink = rec.link_maps ? `<a href="${esc(rec.link_maps)}" target="_blank" rel="noopener">${esc(rec.link_maps)}</a>` : '-';
      const lokasi = rec.keterangan_lokasi ? esc(rec.keterangan_lokasi) : '-';
      infoHtml = `<div style="margin-bottom:12px">
        <table style="width:100%;border-collapse:collapse">
          <tr><td class="muted" style="padding:6px 10px 6px 0;white-space:nowrap;vertical-align:top">Nama</td><td style="padding:6px 0"><b>${esc(rec.nama||'-')}</b> ${statusBadge}</td></tr>
          <tr><td class="muted" style="padding:6px 10px 6px 0;white-space:nowrap;vertical-align:top">No/WA</td><td style="padding:6px 0">${esc(rec.nowa||'-')}</td></tr>
          <tr><td class="muted" style="padding:6px 10px 6px 0;white-space:nowrap;vertical-align:top">SN</td><td style="padding:6px 0">${esc(rec.sn_perangkat||'-')}</td></tr>
          <tr><td class="muted" style="padding:6px 10px 6px 0;white-space:nowrap;vertical-align:top">Koneksi</td><td style="padding:6px 0">${esc(rec.koneksi||'-')}</td></tr>
          <tr><td class="muted" style="padding:6px 10px 6px 0;white-space:nowrap;vertical-align:top">VLAN</td><td style="padding:6px 0">${esc(rec.vlan||'-')}</td></tr>
          <tr><td class="muted" style="padding:6px 10px 6px 0;white-space:nowrap;vertical-align:top">Teknisi</td><td style="padding:6px 0">${esc(tek !== rec.teknisi ? tek : (rec.teknisi||'-'))}</td></tr>
          <tr><td class="muted" style="padding:6px 10px 6px 0;white-space:nowrap;vertical-align:top">Lokasi</td><td style="padding:6px 0">${lokasi}<div style="margin-top:4px">${mapsLink}</div></td></tr>
        </table>
        <div class="muted" style="font-size:.82rem;margin-top:8px">Dibuat: ${esc(witaDisplay(rec.dibuat_pada))} · Diperbarui: ${esc(witaDisplay(rec.diubah_pada))}</div>
      </div>`;
    } else if(key === 'inventaris_perangkat'){
      const kondisiBadge = {'Baik':'<span class="badge">Baik</span>','Terpasang':'<span class="badge low">Terpasang</span>','Rusak':'<span class="badge low">Rusak</span>','Nonaktif':'<span class="badge">Nonaktif</span>','Cabutan':'<span class="badge">Cabutan</span>'};
      infoHtml = `<div style="margin-bottom:12px">${infoCard([
        ['No. Inv', rec.no_inv],
        ['Nama', rec.nama],
        ['Tipe', rec.tipe],
        ['SN/Serial', rec.sn_serial],
        ['Kondisi', kondisiBadge[rec.kondisi]||rec.kondisi],
        ['Lokasi/Pemegang', rec.lokasi_pemegang],
        ['Keterangan', rec.keterangan],
        ['Dibuat', witaDisplay(rec.dibuat_pada)],
      ])}</div>`;
    } else if(key === 'inventaris_non_perangkat'){
      const low = rec.stok_minimum!=null && Number(rec.stok)<=Number(rec.stok_minimum);
      infoHtml = `<div style="margin-bottom:12px">${infoCard([
        ['Nama Barang', rec.nama_barang],
        ['Satuan', rec.satuan],
        ['Stok Saat Ini', String(rec.stok??'-') + (low?' <span class="badge low">menipis</span>':'')],
        ['Stok Minimum', rec.stok_minimum!=null?String(rec.stok_minimum):''],
        ['Keterangan', rec.keterangan],
      ])}</div>`;
    } else if(key === 'layanan_gangguan'){
      const pel = expandName(rec,'pelanggan') || nameOf(state.cache.pelanggan, rec.pelanggan, rec.pelanggan||'-');
      const tek = nameOf(state.cache.users, rec.ditugaskan_ke, rec.ditugaskan_ke||'-');
      const pend = expandName(rec,'teknisi_pendamping') || nameOf(state.cache.users, rec.teknisi_pendamping, rec.teknisi_pendamping||'-');
      infoHtml = `<div style="margin-bottom:12px">${infoCard([
        ['Pelanggan', pel],
        ['Keluhan', rec.keluhan],
        ['Status', rec.status],
        ['Ditugaskan ke', tek],
        ['Teknisi Pendamping', pend],
        ['Dibuat', witaDisplay(rec.dibuat_pada)],
        ['Diperbarui', witaDisplay(rec.diubah_pada)],
      ])}</div>`;
    } else if(key === 'perbaikan'){
      const pel = expandName(rec,'pelanggan') || nameOf(state.cache.pelanggan, rec.pelanggan, rec.pelanggan||'-');
      const tek = nameOf(state.cache.users, rec.teknisi, rec.teknisi||'-');
      const pend = expandName(rec,'teknisi_pendamping') || nameOf(state.cache.users, rec.teknisi_pendamping, rec.teknisi_pendamping||'-');
      infoHtml = `<div style="margin-bottom:12px">${infoCard([
        ['Pelanggan', pel],
        ['Gangguan', rec.gangguan || '-'],
        ['Tanggal', String(rec.tanggal||'').slice(0,10)],
        ['Teknisi', tek],
        ['Teknisi Pendamping', pend],
        ['Status', rec.status],
        ['Tindakan', rec.tindakan],
        ['Dibuat', witaDisplay(rec.dibuat_pada)],
      ])}</div>`;
    } else if(key === 'pemasangan'){
      const pel = expandName(rec,'pelanggan') || nameOf(state.cache.pelanggan, rec.pelanggan, rec.pelanggan||'-');
      const tek = nameOf(state.cache.users, rec.ditugaskan_ke, rec.ditugaskan_ke||'-');
      const pend = expandName(rec,'teknisi_pendamping') || nameOf(state.cache.users, rec.teknisi_pendamping, rec.teknisi_pendamping||'-');
      infoHtml = `<div style="margin-bottom:12px">${infoCard([
        ['Pelanggan', pel],
        ['Tanggal', String(rec.tanggal||'').slice(0,10)],
        ['Status', rec.status],
        ['Ditugaskan ke', tek],
        ['Teknisi Pendamping', pend],
        ['Dibuat', witaDisplay(rec.dibuat_pada)],
      ])}</div>`;
    } else {
      infoHtml = `<pre style="white-space:pre-wrap">${esc(JSON.stringify(rec,null,2))}</pre>`;
    }

    const canCabut = key==='inventaris_perangkat' && rec && rec.kondisi !== 'Cabutan' && (isAdmin() || isTeknisi());
    const canCetak = ['pemasangan','perbaikan'].includes(key) && rec && rec.id;
    return `<div class="card"><div class="row" style="justify-content:space-between"><h2>Detail ${esc(mod?mod.label:key)}</h2><div><button class="btn" id="backBtn">Kembali</button> ${canCetak?`<button class="btn" id="cetakBtn">Cetak Nota</button>`:''} ${canCabut?`<button class="btn" id="cabutBtn" style="border-color:#c2410c;color:#c2410c">Cabut Mesin</button>`:''} ${canArc?`<button class="btn" id="arcBtn">${rec.diarsipkan?'Pulihkan':'Arsipkan'}</button>`:''}</div></div>
      ${photos?`<div class="row" style="align-items:flex-start">${photos}</div>`:''}
      ${infoHtml}
      <h3>Ubah</h3>${(['pelanggan','inventaris_perangkat','inventaris_non_perangkat'].includes(key) && !isAdmin())?'<p class="muted">Perubahan data master akan dikirim sebagai usulan persetujuan admin (file foto tidak dikirim lewat usulan).</p>':''}<form id="editForm" novalidate>${editorForm(key,rec)}</form>${extra}</div>${comments}`;
  }

  function expandName(it, field, fallback){
    try{
      const ex = it && it.expand && it.expand[field];
      if(!ex) return null;
      if(Array.isArray(ex)) return ex.map(x=>x&&(x.nama||x.nama_barang||x.email||x.keluhan||x.id)).filter(Boolean).join(', ');
      return ex.nama || ex.nama_barang || ex.email || ex.keluhan || ex.id || null;
    }catch(e){ return null; }
  }
  function cell(key,c,it){
    if(c==='stok' && key==='inventaris_non_perangkat'){ const low = it.stok_minimum!=null && Number(it.stok)<=Number(it.stok_minimum); return `${esc(it.stok)} ${low?'<span class="badge low">menipis</span>':''}`; }
    let v=it[c]; if(v==null||v==='') return '<span class="muted">-</span>';
    if(typeof v === 'boolean' || c==='aktif' || c==='diarsipkan') return (v===true||v==='true')?'Ya':'Tidak';
    if(['pelanggan'].includes(c)) return esc(expandName(it,c) || nameOf(state.cache.pelanggan,v,v));
    if(['teknisi','teknisi_pendamping','ditugaskan_ke','pemohon','peninjau','aktor','dicatat_oleh','pengirim','penerima'].includes(c)) return esc(expandName(it,c) || nameOf(state.cache.users,v,v));
    if(c==='barang') return esc(expandName(it,c) || nameOf(state.cache.barang,v,v));
    if(key==='absen_hadir' && c==='tanggal') return esc(witaDateOnly(v));
    if(key==='absen_hadir' && c==='jam_masuk') return esc(witaTimeOnly(v)) || '<span class="muted">-</span>';
    if(c.includes('tanggal')||c==='waktu'||c==='jam_masuk'||c==='dibaca_pada'||c==='dibuat_pada'||c==='diubah_pada'||c==='diarsipkan_pada'||c==='diputuskan') return esc(witaDisplay(v));
    if(typeof v === 'object') return esc(JSON.stringify(v));
    return esc(String(v).slice(0,80));
  }
  function canCreate(key){ if(key==='riwayat') return false; if(key==='pengaturan'||key==='pengumuman') return isAdmin(); return true; }

  function select(name,label,items,valFn,labelFn,selected){ return `<label>${esc(label)}</label><select name="${esc(name)}"><option value="">-</option>${items.map(i=>`<option value="${esc(valFn(i))}" ${String(selected||'')===String(valFn(i))?'selected':''}>${esc(labelFn(i))}</option>`).join('')}</select>`; }
  function multiSelect(name,label,items,valFn,labelFn,selected,searchable){
    const sel = Array.isArray(selected)? selected.map(String) : (selected?[String(selected)]:[]);
    const search = searchable ? `<input type="text" class="ms-search" placeholder="Cari nama, tipe, atau SN..." autocomplete="off" style="margin:4px 0 6px">` : '';
    const hint = searchable ? `<div class="muted" style="font-size:.8rem;margin-top:4px">Ketik untuk mencari perangkat (mis. SN). Pilihan yang sudah dipilih tetap tersimpan.</div>` : '';
    return `<div class="multi-select-wrap" ${searchable?'data-searchable="1"':''}><label>${esc(label)} (bisa pilih lebih dari satu)</label>${search}<select name="${esc(name)}" multiple size="6">${items.map(i=>{ const v=String(valFn(i)); return `<option value="${esc(v)}" ${sel.includes(v)?'selected':''}>${esc(labelFn(i))}</option>`; }).join('')}</select>${hint}</div>`;
  }
  // Partner hanya dapat diatur admin atau teknisi utama yang memegang tugas.
  function partnerFieldHtml(key,rec){
    const fld='teknisi_pendamping';
    const primary=rec.teknisi || rec.ditugaskan_ke || '';
    const canSet=isAdmin() || (isTeknisi() && (key==='perbaikan' || (!!rec.id && primary===me().id)));
    const nama=expandName(rec,fld) || nameOf(state.cache.users, rec[fld], rec[fld]||'-');
    if(!canSet) return `<label>Teknisi Pendamping</label><input type="text" value="${esc(nama)}" disabled><input type="hidden" name="${fld}" value="${esc(rec[fld]||'')}">`;
    const opts=(state.cache.users||[]).filter(u=>u.role==='teknisi' && u.aktif!==false && u.id!==primary);
    return select(fld,'Teknisi Pendamping (opsional)',opts,u=>u.id,u=>u.nama||u.email,rec[fld]);
  }
  function fileInput(name,label){ return `<label>${esc(label)} (JPG/PNG/WebP, maks 10MB, otomatis dikompres)</label><input name="${esc(name)}" type="file" accept="image/jpeg,image/png,image/webp">`; }
  function editorForm(key,rec={}){
    const inp=(n,l,t='text',vals=null,ro=false,suggest=null)=>{
      const raw=rec[n];
      const v=raw==null?'':(typeof raw==='object'?JSON.stringify(raw,null,2):raw);
      if(vals) return `<label>${esc(l)}</label><select name="${esc(n)}" ${ro?'disabled':''}>${vals.map(o=>`<option value="${esc(o)}" ${String(v)===o?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
      if(t==='textarea') return `<label>${esc(l)}</label><textarea name="${esc(n)}" ${ro?'readonly':''}>${esc(v)}</textarea>`;
      const listId = suggest && suggest.length ? `dl-${esc(n)}-${Math.random().toString(36).slice(2,7)}` : '';
      const listAttr = listId ? ` list="${listId}"` : '';
      const datalist = listId ? `<datalist id="${listId}">${suggest.map(s=>`<option value="${esc(s)}"></option>`).join('')}</datalist>` : '';
      return `<label>${esc(l)}</label><input name="${esc(n)}" type="${esc(t)}" value="${esc(String(v))}"${listAttr} ${ro?'readonly':''}>${datalist}`;
    };
    const users=state.cache.users||[]; const pels=state.cache.pelanggan||[]; const barang=state.cache.barang||[]; const gang=(state.cache.gangguan||[]);
    const perangkat=state.cache.perangkat||[];
    const jenisMutasi = isAdmin() ? ['Pengadaan','Pemakaian','Penyesuaian'] : ['Pengadaan','Pemakaian'];
    const deviceLabel = p=>`${p.nama||'-'} ${p.tipe?('('+p.tipe+')'):''} [${p.kondisi||'-'}${p.lokasi_pemegang?' @ '+p.lokasi_pemegang:''}] ${p.sn_serial?('SN:'+p.sn_serial):''}`.trim();
    const uniq = (arr, field)=>[...new Set(arr.map(x=>String(x[field]||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    const namaSuggestions = uniq(perangkat,'nama');
    const tipeSuggestions = uniq(perangkat,'tipe');
    const barangNamaSuggestions = uniq(barang,'nama_barang');
    const barangPilihOptions = (state.cache.barang||[]).filter(b=>!b.diarsipkan).slice().sort((a,b)=>String(a.nama_barang||'').localeCompare(String(b.nama_barang||''),'id'));
    const materialRow = (idx,it={},locked=false)=>{
      const opts = (state.cache.barang||[]).filter(b=>!b.diarsipkan).map(b=>`<option value="${esc(b.id)}" ${String(it.barang||'')===String(b.id)?'selected':''}>${esc((b.nama_barang||'-')+' ('+(b.satuan||'-')+') stok:'+ (b.stok??0))}</option>`).join('');
      return `<div class="row material-row" data-idx="${idx}" style="gap:6px;align-items:flex-end;margin:6px 0;${locked?'opacity:.8':''}">
        <div style="flex:2;min-width:180px"><label style="margin:0 0 4px">Barang</label><select class="mat-barang" ${locked?'disabled':''}><option value="">Pilih barang</option>${opts}</select></div>
        <div style="flex:1;min-width:100px"><label style="margin:0 0 4px">Jumlah</label><input class="mat-jumlah" type="number" min="0" step="any" value="${esc(String(it.jumlah||''))}" ${locked?'readonly':''}></div>
        <div style="flex:2;min-width:140px"><label style="margin:0 0 4px">Ket (opsional)</label><input class="mat-ket" type="text" value="${esc(String(it.keterangan||''))}" ${locked?'readonly':''}></div>
        ${locked?'':`<div><button type="button" class="btn mat-remove">Hapus</button></div>`}
      </div>`;
    };
    window.__materialRow = materialRow;
    const materialEditor = (recData)=>{
      const items = Array.isArray(recData.material_pemakaian) ? recData.material_pemakaian : (typeof recData.material_pemakaian==='string' ? (()=>{try{return JSON.parse(recData.material_pemakaian||'[]')}catch{return []}})() : []);
      const locked = !!recData.material_tercatat;
      const note = locked ? '<div class="muted" style="margin:4px 0">Material sudah tercatat otomatis saat status Selesai (tidak dapat diubah).</div>' : '<div class="muted" style="margin:4px 0">Pilih material dan jumlah. Pemakaian stok dicatat otomatis saat tugas disimpan dengan status Selesai, sekali saja. Tugas yang selesai tanpa material masih bisa ditambahi material kemudian.</div>';
      const rows = items.map((it,i)=>materialRow(i,it,locked)).join('');
      return `<div class="card" style="margin-top:8px;padding:12px" id="materialBox"><label>Material Non-Perangkat (pemakaian)</label>${note}<div id="materialRows">${rows||(!locked?materialRow(0,{},false):'')}</div>${locked?'':`<div style="margin-top:6px"><button type="button" class="btn" id="addMaterialRow">+ Tambah Material</button></div>`}<input type="hidden" name="material_pemakaian" id="materialPemakaian" value="${esc(JSON.stringify(items||[]))}"></div>`;
    };
    const pelangganField = (selected, withQuickAdd=false)=>{
      const sel = select('pelanggan','Pelanggan',pels,p=>p.id,p=>p.nama,selected);
      if(!withQuickAdd) return sel;
      return `<div class="pelanggan-picker" data-quick-pelanggan="1">${sel}
        <div style="margin-top:6px"><button type="button" class="btn btn-ghost" data-action="toggle-quick-pelanggan" style="height:32px;padding:0 10px;font-size:12px">+ Tambah Pelanggan Baru</button></div>
        <div class="quick-pelanggan card" style="display:none;margin-top:8px;padding:12px;box-shadow:none;background:var(--bg-surface-alt)">
          <div class="muted" style="margin-bottom:8px;font-size:.85rem">Belum ada di daftar? Tambah pelanggan baru di sini, lalu otomatis dipilih.</div>
          <label>Nama Pelanggan</label><input type="text" data-qpel="nama" placeholder="Nama pelanggan">
          <label>Nomor HP/WA</label><input type="text" data-qpel="nowa" placeholder="Contoh: 0812...">
          <div class="quick-pel-msg field-error" style="display:none;margin-top:8px"></div>
          <div class="row" style="margin-top:10px"><button type="button" class="btn btn-primary" data-action="save-quick-pelanggan">Simpan & Pilih</button><button type="button" class="btn btn-ghost" data-action="cancel-quick-pelanggan">Batal</button></div>
        </div>
      </div>`;
    };
    const map={
      pelanggan:[inp('nama','Nama'),inp('nowa','Nomor HP/WA','tel'),inp('sn_perangkat','SN'),inp('koneksi','Koneksi'),inp('vlan','VLAN'),select('teknisi','Teknisi (opsional)',users,u=>u.id,u=>u.nama||u.email,rec.teknisi),inp('link_maps','Link Maps'),inp('keterangan_lokasi','Keterangan Lokasi','textarea'),fileInput('foto_rumah','Foto Rumah')],
      layanan_gangguan:[pelangganField(rec.pelanggan,true),inp('keluhan','Keluhan','textarea'),inp('status','Status','select',['Baru','Ditindaklanjuti']), isAdmin()?select('ditugaskan_ke','Ditugaskan ke (admin, opsional)',users,u=>u.id,u=>u.nama||u.email,rec.ditugaskan_ke):`<label>Ditugaskan ke</label><input type="text" value="${esc(nameOf(users, rec.ditugaskan_ke, rec.ditugaskan_ke||'-'))}" disabled><input type="hidden" name="ditugaskan_ke" value="${esc(rec.ditugaskan_ke||'')}">`,partnerFieldHtml('layanan_gangguan',rec)],
      perbaikan:[select('gangguan','Gangguan (opsional)',gang,g=>g.id,g=>g.keluhan?.slice(0,40)||g.id,rec.gangguan),pelangganField(rec.pelanggan,true),inp('tanggal','Tanggal','date'), isAdmin()?select('teknisi','Teknisi',users,u=>u.id,u=>u.nama||u.email,rec.teknisi):`<label>Teknisi</label><input type="text" value="${esc(nameOf(users, rec.teknisi, rec.teknisi||'-'))}" disabled><input type="hidden" name="teknisi" value="${esc(rec.teknisi||'')}">`, partnerFieldHtml('perbaikan',rec), inp('tindakan','Tindakan','textarea'),inp('status','Status','select',['Belum ditindak','Diproses','Selesai']),multiSelect('perangkat','Perangkat terkait',perangkat.filter(p=>!p.diarsipkan && p.kondisi!=='Nonaktif'),p=>p.id,deviceLabel, rec.perangkat,true),materialEditor(rec),fileInput('foto_sebelum','Foto Sebelum'),fileInput('foto_sesudah','Foto Sesudah')],
      pemasangan:[
        (isAdmin() || !(rec && rec.id))
          ? pelangganField(rec.pelanggan,true)
          : `<label>Pelanggan</label><input type="text" value="${esc(expandName(rec,'pelanggan') || nameOf(pels, rec.pelanggan, rec.pelanggan||'-'))}" disabled><input type="hidden" name="pelanggan" value="${esc(rec.pelanggan||'')}"><div class="muted" style="font-size:.82rem;margin-top:4px">Pelanggan ditentukan oleh admin. Jika perlu diubah, ajukan usulan perubahan di bawah.</div>`,
        inp('tanggal','Tanggal','date'),
        inp('status','Status','select',['Menunggu','Dikerjakan','Selesai']),
        isAdmin()?select('ditugaskan_ke','Ditugaskan ke (admin)',users,u=>u.id,u=>u.nama||u.email,rec.ditugaskan_ke):`<label>Ditugaskan ke</label><input type="text" value="${esc(nameOf(users, rec.ditugaskan_ke, rec.ditugaskan_ke||'-'))}" disabled><input type="hidden" name="ditugaskan_ke" value="${esc(rec.ditugaskan_ke||'')}">`,
        partnerFieldHtml('pemasangan',rec),
        multiSelect('perangkat','Perangkat dipasang/terkait',perangkat.filter(p=>!p.diarsipkan && p.kondisi!=='Nonaktif' && p.kondisi!=='Rusak'),p=>p.id,deviceLabel, rec.perangkat,true),
        materialEditor(rec)
      ],
      absen_hadir:[select('teknisi','Teknisi',users,u=>u.id,u=>u.nama||u.email,rec.teknisi||me().id),inp('tanggal','Tanggal','date'),inp('jam_masuk','Jam Masuk'),inp('keterangan','Keterangan','select',['Hadir','Izin','Sakit']),inp('alasan','Alasan','textarea'),inp('metode','Metode','select',['Admin','Mandiri','QR','Tugas'])],
      inventaris_perangkat:(()=>{
        const now = new Date(Date.now()+8*3600000);
        const bln = now.getUTCMonth()+1;
        const thn = now.getUTCFullYear();
        const noSeri = esc(rec.no_seri_inv||'');
        const noInvVal = esc(rec.no_inv||'');
        const preview = rec.no_inv ? esc(rec.no_inv) : (rec.no_seri_inv ? esc(`INV.ST ${bln}/${thn}/${rec.no_seri_inv}`) : '-');
        return [inp('nama','Nama','text',null,false,namaSuggestions),inp('tipe','Tipe','text',null,false,tipeSuggestions),inp('sn_serial','SN/Serial'),
          `<div class="card" style="padding:12px;margin:8px 0;background:var(--bg-surface-alt);box-shadow:none"><div class="muted" style="font-size:.82rem;margin-bottom:6px">Nomor Inventaris (otomatis)</div><div style="font-weight:600" id="noInvPreview">${preview}</div><div class="muted" style="font-size:.8rem;margin-top:4px">Format: INV.ST (BULAN)/(TAHUN)/(NO.SERI) — bulan & tahun otomatis WITA.</div></div>`,
          `<label for="no_seri_inv">No. Seri Mesin (manual)</label><input id="no_seri_inv" name="no_seri_inv" type="text" value="${noSeri}" placeholder="contoh: 95"><div class="muted" style="font-size:.8rem;margin-top:4px">Isi nomor seri manual. No. Inventaris akan dibuat otomatis.</div>`,
          `<input type="hidden" name="no_inv" value="${noInvVal}">`,
          inp('kondisi','Kondisi','select',['Baik','Terpasang','Rusak','Nonaktif','Cabutan']),inp('lokasi_pemegang','Lokasi/Pemegang'),inp('keterangan','Keterangan','textarea'),fileInput('foto_perangkat','Foto Perangkat')];
      })(),
      inventaris_non_perangkat:(()=>{
        const curNama = String(rec.nama_barang||'').trim();
        const matched = barangPilihOptions.find(b=>String(b.nama_barang||'').trim().toLowerCase()===curNama.toLowerCase());
        const pickVal = matched ? String(matched.nama_barang||'') : (curNama ? '__new__' : '');
        const showInput = pickVal==='__new__' || pickVal==='';
        const opts = [`<option value="">-- Pilih barang yang sudah ada --</option>`]
          .concat(barangPilihOptions.map(b=>`<option value="${esc(String(b.nama_barang||''))}" ${pickVal===String(b.nama_barang||'')?'selected':''}>${esc(String(b.nama_barang||'-') + (b.satuan?(' ('+b.satuan+')'):'') )}</option>`))
          .concat([`<option value="__new__" ${pickVal==='__new__'?'selected':''}>+ Barang baru (ketik nama)...</option>`])
          .join('');
        const dropdown = `<label for="namaBarangSelect">Pilih Barang</label><select id="namaBarangSelect" name="nama_barang_pilih">${opts}</select><div class="muted" style="font-size:.82rem;margin:4px 0 0">Pilih dari daftar untuk mengisi cepat, atau pilih "Barang baru" untuk mengetik nama baru.</div>`;
        const nameInput = `<div id="namaBarangInputWrap" style="${showInput?'':'display:none'}"><label>Nama Barang</label><input name="nama_barang" type="text" value="${esc(curNama)}" placeholder="Ketik nama barang"></div>`;
        const nameHiddenHint = (!showInput) ? `<input type="hidden" id="namaBarangReadonlyHelper" value="1">` : '';
        return [dropdown, nameInput + nameHiddenHint, inp('satuan','Satuan'), inp('stok','Stok (otomatis, lewat mutasi)','number',null,true), inp('stok_minimum','Stok Minimum','number'), inp('keterangan','Keterangan','textarea')];
      })(),
      mutasi_inventaris:[select('barang','Barang',barang,b=>b.id,b=>`${b.nama_barang} (${b.satuan})`,rec.barang),inp('jenis','Jenis','select',jenisMutasi),inp('jumlah','Jumlah / selisih (Penyesuaian = selisih, bukan stok akhir)','number'),inp('tanggal','Tanggal','date'),inp('arah_penyesuaian','Arah Penyesuaian (Tambah/Kurang selisih)','select',['','Tambah','Kurang']),inp('referensi_modul','Ref Modul','select',['-','Perbaikan','Pemasangan']),inp('referensi_id','Ref ID'),inp('keterangan','Keterangan','textarea')],
      usulan_perubahan:[inp('modul','Modul (koleksi)'),inp('record_id','Record ID'),inp('nilai_usulan','Nilai Usulan (JSON)','textarea'),inp('status','Status','select',['Menunggu','Disetujui','Ditolak','Ditarik']),inp('alasan_tolak','Alasan Tolak','textarea')],
      users:[inp('nama','Nama'),inp('email','Email','email'),inp('telepon','Telepon'),inp('role','Role','select',['admin','teknisi']),`<label>Aktif</label><select name="aktif"><option value="true" ${String(rec.aktif)!=='false'?'selected':''}>true</option><option value="false" ${String(rec.aktif)==='false'?'selected':''}>false</option></select>`, (rec && rec.id ? `<label>Password baru (kosongkan jika tidak diubah, min 8)</label><input name="password" type="password" minlength="8" autocomplete="new-password"><label>Konfirmasi Password</label><input name="passwordConfirm" type="password" minlength="8" autocomplete="new-password">` : `<label>Password (min 8)</label><input name="password" type="password" minlength="8" autocomplete="new-password" required><label>Konfirmasi Password</label><input name="passwordConfirm" type="password" minlength="8" autocomplete="new-password" required>`)],
            pengaturan:[inp('kunci','Kunci'),inp('nilai','Nilai (JSON/teks)','textarea')],
    };
    let note='';
    if(key==='mutasi_inventaris') note='<p class="muted">Stok sebelum/sesudah dihitung otomatis. Untuk Penyesuaian, isi <b>selisih</b>: sistem 10 dan hasil hitung 8 berarti Kurang 2, bukan 8.</p>';
    if(key==='inventaris_non_perangkat') note='<p class="muted">Stok awal 0. Stok hanya bertambah lewat Mutasi Inventaris jenis Pengadaan.</p>';
    if(key==='layanan_gangguan') note='<p class="muted">Gangguan dicatat sebagai <b>notice/laporan</b>. Teknisi mengambil tugas dari menu Gangguan; setelah diambil, <b>Perbaikan</b> dibuat otomatis.</p>';
    if(key==='pemasangan' || key==='perbaikan') note='<p class="muted">Saat status Selesai, perangkat terpilih otomatis menjadi Terpasang di lokasi pelanggan. Perangkat yang sudah terpasang di pelanggan lain akan ditolak.</p>';
    if(key==='pengaturan') note='<p class="muted">Isi <b>Nilai</b> dalam format JSON. Contoh: angka <code>30</code>, teks <code>"23:59"</code>. Perubahan kunci sistem dapat memengaruhi perilaku aplikasi.</p>';
    return note+(map[key]||[]).join('')+`<div class="form-actions" style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-primary" type="submit">Simpan</button></div>`;
  }

  function syncMaterialEditor(){
    const box = $('#materialBox'); if(!box) return;
    const rows = $$('.material-row', box);
    const items = [];
    rows.forEach(r=>{
      const barang = r.querySelector('.mat-barang') ? r.querySelector('.mat-barang').value : '';
      const jumlah = r.querySelector('.mat-jumlah') ? Number(r.querySelector('.mat-jumlah').value||0) : 0;
      const ket = r.querySelector('.mat-ket') ? r.querySelector('.mat-ket').value : '';
      if(barang && jumlah>0) items.push({barang, jumlah, keterangan: ket});
    });
    const hidden = $('#materialPemakaian');
    if(hidden) hidden.value = JSON.stringify(items);
  }
  function initMaterialEditor(){
    const box = $('#materialBox'); if(!box) return;
    const rowsWrap = $('#materialRows');
    const addBtn = $('#addMaterialRow');
    const bindMaterialRowEvents = ()=>{
      $$('.mat-remove', box).forEach(btn=>btn.onclick=()=>{ const row = btn.closest('.material-row'); if(row){ row.remove(); syncMaterialEditor(); } });
      $$('.mat-barang, .mat-jumlah, .mat-ket', box).forEach(el=>{
        el.onchange = syncMaterialEditor;
        el.oninput = syncMaterialEditor;
      });
      const form = $('#editForm') || $('#newForm');
      if(form && !form.__matSync){ form.__matSync=true; form.addEventListener('submit', syncMaterialEditor, true); }
    };
    if(addBtn && window.__materialRow){
      addBtn.onclick = ()=>{ if(!rowsWrap) return; const div=document.createElement('div'); div.innerHTML = window.__materialRow(Date.now(),{},false); rowsWrap.appendChild(div.firstElementChild); bindMaterialRowEvents(); syncMaterialEditor(); };
    }
    bindMaterialRowEvents();
    syncMaterialEditor();
  }
  function initBarangNameHelper(form, key){
    if(!form || key!=='inventaris_non_perangkat') return;
    const nama = fieldEl(form,'nama_barang');
    const satuan = fieldEl(form,'satuan');
    const pilih = form.querySelector('#namaBarangSelect');
    const wrap = form.querySelector('#namaBarangInputWrap');
    if(!nama || nama.__barangHelper) return;
    nama.__barangHelper = true;

    const findMatch = (val)=>{
      const v = String(val||'').trim().toLowerCase();
      if(!v) return null;
      return (state.cache.barang||[]).find(b=>String(b.nama_barang||'').trim().toLowerCase()===v);
    };
    const fillSatuan = (match, force=false)=>{
      if(!match || !satuan) return;
      if(force || !String(satuan.value||'').trim()) satuan.value = match.satuan || '';
    };
    const syncFromSelect = ()=>{
      if(!pilih) return;
      const v = String(pilih.value||'');
      if(v === '__new__'){
        if(wrap) wrap.style.display='';
        nama.readOnly = false;
        if(!String(nama.value||'').trim() || findMatch(nama.value)) nama.value = '';
        try{ nama.focus(); }catch(e){}
        return;
      }
      if(v){
        nama.value = v;
        if(wrap) wrap.style.display='none';
        nama.readOnly = true;
        clearFieldError(nama);
        fillSatuan(findMatch(v), false);
        return;
      }
      // empty selection
      if(wrap) wrap.style.display='';
      nama.readOnly = false;
      if(!String(nama.value||'').trim()) { /* keep */ }
    };

    if(pilih){
      pilih.addEventListener('change', syncFromSelect);
      // initialize state based on current selection/value
      syncFromSelect();
    }

    nama.addEventListener('change', ()=>{ const m=findMatch(nama.value); if(m) fillSatuan(m,false); });
    nama.addEventListener('blur', ()=>{ const m=findMatch(nama.value); if(m) fillSatuan(m,false); });
  }

  function initQuickPelanggan(form){
    if(!form) return;
    const pickers = form.querySelectorAll('[data-quick-pelanggan="1"]');
    pickers.forEach(picker=>{
      if(picker.__quickPelangganInit) return;
      picker.__quickPelangganInit = true;
      const box = picker.querySelector('.quick-pelanggan');
      const toggleBtn = picker.querySelector('[data-action="toggle-quick-pelanggan"]');
      const saveBtn = picker.querySelector('[data-action="save-quick-pelanggan"]');
      const cancelBtn = picker.querySelector('[data-action="cancel-quick-pelanggan"]');
      const namaEl = picker.querySelector('[data-qpel="nama"]');
      const nowaEl = picker.querySelector('[data-qpel="nowa"]');
      const msgEl = picker.querySelector('.quick-pel-msg');
      const selectEl = picker.querySelector('select[name="pelanggan"]');
      const showMsg = (msg)=>{ if(!msgEl) return; msgEl.textContent=msg||''; msgEl.style.display = msg ? 'block' : 'none'; };
      const toggle = (show)=>{
        if(!box) return;
        box.style.display = show ? 'block' : 'none';
        showMsg('');
        if(show && namaEl) try{ namaEl.focus(); }catch(e){}
      };
      toggleBtn && (toggleBtn.onclick=()=>toggle(box && box.style.display==='none'));
      cancelBtn && (cancelBtn.onclick=()=>{ if(namaEl) namaEl.value=''; if(nowaEl) nowaEl.value=''; toggle(false); });
      saveBtn && (saveBtn.onclick=async()=>{
        const nama = String(namaEl?namaEl.value:'').trim();
        const nowa = String(nowaEl?nowaEl.value:'').trim();
        if(!nama){ showMsg('Nama pelanggan belum diisi.'); if(namaEl) namaEl.focus(); return; }
        if(!nowa){ showMsg('Nomor HP/WA pelanggan belum diisi.'); if(nowaEl) nowaEl.focus(); return; }
        const orig = saveBtn.textContent;
        saveBtn.disabled = true; saveBtn.textContent = 'Menyimpan...';
        try{
          const created = await pb.collection('pelanggan').create({ nama, nowa });
          state.cache.pelanggan = state.cache.pelanggan || [];
          state.cache.pelanggan.push(created);
          if(selectEl){
            const opt = document.createElement('option');
            opt.value = created.id;
            opt.textContent = created.nama || created.id;
            selectEl.appendChild(opt);
            selectEl.value = created.id;
            clearFieldError(selectEl);
          }
          if(namaEl) namaEl.value=''; if(nowaEl) nowaEl.value='';
          toggle(false);
          toast('Pelanggan baru ditambahkan dan dipilih');
        }catch(e){
          const list = serverFieldErrors(e);
          if(list.length) showMsg(list.map(x=>x.msg).join('; '));
          else showMsg((e && e.message) || 'Gagal menambah pelanggan.');
        }finally{
          saveBtn.disabled = false; saveBtn.textContent = orig;
        }
      });
    });
  }

  function initTaskDateHelpers(form, key){
    if(!form) return;
    if(key === 'pemasangan' || key === 'perbaikan'){
      const statusEl = fieldEl(form,'status');
      const tanggalEl = fieldEl(form,'tanggal');
      if(!statusEl || !tanggalEl || statusEl.__autoTanggal) return;
      statusEl.__autoTanggal = true;
      const apply = ()=>{ if(String(statusEl.value)==='Selesai') tanggalEl.value = todayWita(); };
      statusEl.addEventListener('change', apply);
      // if form already shows Selesai (e.g. user opened to finish), ensure date is today on next save intent
    }
  }

  function initSearchableMultiSelect(form){
    if(!form) return;
    form.querySelectorAll('.multi-select-wrap[data-searchable="1"]').forEach(wrap=>{
      if(wrap.__msInit) return;
      wrap.__msInit = true;
      const input = wrap.querySelector('.ms-search');
      const select = wrap.querySelector('select[multiple]');
      if(!input || !select) return;
      const filter = ()=>{
        const q = String(input.value||'').toLowerCase().trim();
        Array.from(select.options).forEach(opt=>{
          const text = String(opt.textContent||'').toLowerCase();
          const match = !q || text.includes(q);
          opt.hidden = !match && !opt.selected;
        });
      };
      input.addEventListener('input', filter);
      filter();
    });
  }

  function printInvoice(key, rec){
    const escH = (s)=>String(s==null?'':s).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
    const pel = rec.expand && rec.expand.pelanggan ? rec.expand.pelanggan : (state.cache.pelanggan||[]).find(p=>p.id===rec.pelanggan) || {};
    const tekId = key==='perbaikan' ? rec.teknisi : rec.ditugaskan_ke;
    const tek = rec.expand && (rec.expand.teknisi || rec.expand.ditugaskan_ke) ? (rec.expand.teknisi||rec.expand.ditugaskan_ke) : (state.cache.users||[]).find(u=>u.id===tekId) || {};
    const pendId = rec.teknisi_pendamping || '';
    const pend = rec.expand && rec.expand.teknisi_pendamping ? rec.expand.teknisi_pendamping : (state.cache.users||[]).find(u=>u.id===pendId) || {};
    const devs = Array.isArray(rec.expand&&rec.expand.perangkat) ? rec.expand.perangkat : (Array.isArray(rec.perangkat)?rec.perangkat:[]).map(id=>(state.cache.perangkat||[]).find(p=>p.id===id)||{id});
    let mats = [];
    try { mats = typeof rec.material_pemakaian==='string' ? JSON.parse(rec.material_pemakaian||'[]') : (Array.isArray(rec.material_pemakaian)?rec.material_pemakaian:[]); } catch(_){ mats=[]; }
    const matRows = (mats||[]).map(m=>{
      const b = (state.cache.barang||[]).find(x=>x.id===m.barang) || {};
      const nm = b.nama_barang || m.barang || '-';
      const sat = b.satuan || '';
      return `<tr><td>${escH(nm)}</td><td style="text-align:right">${escH(m.jumlah||0)} ${escH(sat)}</td><td>${escH(m.keterangan||'')}</td></tr>`;
    }).join('');
    const devRows = (devs||[]).map(d=>{
      const nm = d.nama || d.id || '-';
      const sn = d.sn_serial || d.sn || '';
      const tipe = d.tipe || '';
      return `<tr><td>${escH(nm)}</td><td>${escH(tipe)}</td><td>${escH(sn)}</td></tr>`;
    }).join('');
    const judul = key==='pemasangan' ? 'NOTA PEMASANGAN' : 'NOTA PERBAIKAN';
    const tgl = String(rec.tanggal||rec.selesai_pada||rec.dibuat_pada||'').slice(0,10);
    const noNota = (key==='pemasangan'?'PSG':'PRB') + '-' + String(rec.id||'').slice(-8).toUpperCase();
    const tindakan = key==='perbaikan' ? (rec.tindakan||'-') : (rec.keterangan||'-');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escH(judul)} ${escH(noNota)}</title>
      <style>
        :root{--ink:#16243a;--muted:#64748b;--line:#dbe4ef;--accent:#0891b2;--soft:#f5f9fc}
        *{box-sizing:border-box}
        body{font-family:Inter,Arial,sans-serif;color:var(--ink);margin:0;padding:28px;font-size:12.5px;line-height:1.55;background:#fff}
        .nota{max-width:820px;margin:0 auto}
        .header{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:3px solid var(--accent);padding-bottom:14px;margin-bottom:18px}
        .brand{font-size:22px;font-weight:800;letter-spacing:-.03em;color:var(--accent)}
        .muted{color:var(--muted)}
        .meta{text-align:right;display:grid;gap:2px}.meta b{font-size:15px}
        table{width:100%;border-collapse:separate;border-spacing:0;margin:6px 0 12px;border:1px solid var(--line);border-radius:8px;overflow:hidden}
        th,td{border-bottom:1px solid var(--line);padding:8px 10px;vertical-align:top}
        th{background:var(--soft);text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
        tr:last-child td{border-bottom:none}
        .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px}
        .box{border:1px solid var(--line);border-radius:9px;padding:12px 14px;background:var(--soft)}
        .box b{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--accent);margin-bottom:6px}
        .sign{display:grid;grid-template-columns:1fr 1fr;gap:32px;margin-top:40px;text-align:center}
        .sign .line{margin-top:52px;border-top:1px solid #94a3b8;padding-top:6px;font-weight:600}
        .no-print{display:flex;justify-content:flex-end;max-width:820px;margin:0 auto 16px}
        .no-print button{border:0;border-radius:9px;background:linear-gradient(135deg,#22d3ee,#10b981);color:#04212b;font-weight:700;padding:9px 16px;cursor:pointer;box-shadow:0 8px 18px -10px rgba(8,145,178,.8)}
        @media print{ .no-print{display:none!important} body{padding:0} }
      </style></head><body>
      <div class="no-print"><button onclick="window.print()">Cetak / Simpan PDF</button></div>
      <div class="nota">
      <div class="header"><div><div class="brand" style="display:flex;align-items:center;gap:8px">${state.logoUrl?`<img src="${escH(state.logoUrl)}" alt="Logo" style="max-height:34px;max-width:130px;object-fit:contain">`:''}<span>MalaHotspot</span></div><div class="muted">Nota Pekerjaan</div></div><div class="meta"><b>${escH(judul)}</b><div>No: ${escH(noNota)}</div><div>Tanggal: ${escH(tgl)}</div><div>Status: ${escH(rec.status||'-')}</div></div></div>
      <div class="grid">
        <div class="box"><b>Pelanggan</b><div>Nama: ${escH(pel.nama||'-')}</div><div>No/WA: ${escH(pel.nowa||'-')}</div><div>SN: ${escH(pel.sn_perangkat||'-')}</div><div>Koneksi: ${escH(pel.koneksi||'-')} ${pel.vlan?(' / VLAN '+escH(pel.vlan)):''}</div><div>Lokasi: ${escH(pel.keterangan_lokasi||'-')}</div></div>
        <div class="box"><b>Pekerjaan</b><div>Teknisi: ${escH(tek.nama||tek.email||'-')}</div><div>Teknisi Pendamping: ${escH(pend.nama||pend.email||'-')}</div><div>Tanggal: ${escH(tgl)}</div><div>Status: ${escH(rec.status||'-')}</div>${key==='perbaikan' && rec.gangguan ? `<div>Ref. Gangguan: ${escH((rec.expand&&rec.expand.gangguan&&rec.expand.gangguan.keluhan)||rec.gangguan)}</div>`:''}</div>
      </div>
      <div class="box" style="margin-bottom:12px"><b>${key==='perbaikan'?'Tindakan':'Keterangan'}</b><div style="margin-top:4px;white-space:pre-wrap">${escH(tindakan)}</div></div>
      <h4>Perangkat</h4>
      <table><thead><tr><th>Perangkat</th><th>Tipe</th><th>SN/Serial</th></tr></thead><tbody>${devRows || '<tr><td colspan="3" class="muted">-</td></tr>'}</tbody></table>
      <h4>Material / Pemakaian</h4>
      <table><thead><tr><th>Barang</th><th style="width:120px">Jumlah</th><th>Keterangan</th></tr></thead><tbody>${matRows || '<tr><td colspan="3" class="muted">-</td></tr>'}</tbody></table>
      <div class="sign"><div><div>Pelanggan</div><div class="line">${escH(pel.nama||'')}</div></div><div><div>Teknisi</div><div class="line">${escH(tek.nama||tek.email||'')}</div></div></div>
      </div>
      <script>window.onload=()=>{ setTimeout(()=>{ try{window.print()}catch(e){} }, 250); };</script>
      </body></html>`;
    const w = window.open('', '_blank');
    if(!w){ toast('Popup diblokir. Izinkan popup untuk mencetak nota.', {type:'error'}); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  async function cabutDevice(id){
    if(!id) return;
    if(!confirm('Cabut mesin ini? Status akan menjadi Cabutan, lokasi menjadi Kantor, dan riwayat pemasangan aktif akan ditutup.')) return;
    try{
      await pb.request('/api/perangkat/'+encodeURIComponent(id)+'/cabut',{method:'POST'});
      toast('Perangkat berhasil dicabut');
      state.cache={}; render();
    }catch(e){ toast(errorText(e),{type:'error'}); }
  }

  async function ambilGangguan(id){
    if(!id) return;
    if(!confirm('Ambil gangguan ini sebagai tugas? Status menjadi Ditindaklanjuti dan Perbaikan dibuat otomatis.')) return;
    try{
      const r=await pb.request('/api/gangguan/'+encodeURIComponent(id)+'/ambil',{method:'POST'});
      toast('Tugas diambil. Perbaikan otomatis dibuat.');
      state.cache={};
      if(r && r.perbaikan){ state.view='perbaikan'; state.detail=r.perbaikan; }
      else { state.view='layanan_gangguan'; state.detail=id; }
      render();
    }catch(e){ toast(errorText(e),{type:'error'}); }
  }

  function initInvNoHelper(form){
    if(!form) return;
    const seri = form.querySelector('[name="no_seri_inv"]');
    const noInv = form.querySelector('[name="no_inv"]');
    const preview = form.querySelector('#noInvPreview');
    if(!seri) return;
    const update = ()=>{
      const v = String(seri.value||'').trim();
      if(!v){
        if(preview) preview.textContent = '-';
        if(noInv) noInv.value = '';
        return;
      }
      let month='', year='';
      const cur = String(noInv?noInv.value:'').match(/INV\.?\s*ST\s*(\d{1,2})\s*\/\s*(\d{4})\s*\/\s*(.+)$/i);
      if(cur){ month=cur[1]; year=cur[2]; }
      if(!month||!year){ const now=new Date(Date.now()+8*3600000); month=String(now.getUTCMonth()+1); year=String(now.getUTCFullYear()); }
      const composed = `INV.ST ${month}/${year}/${v}`;
      if(preview) preview.textContent = composed;
      if(noInv) noInv.value = composed;
    };
    seri.addEventListener('input', update);
    update();
  }

  async function bindActions(){
    const doSearch=()=>{ if(!$('#searchBox')) return; state.search=$('#searchBox').value.trim();state.page=1;render(); };
    $('#btnSearch')&&($('#btnSearch').onclick=doSearch);
    $('#searchBox')&&($('#searchBox').onkeydown=(e)=>{ if(e.key==='Enter'){ e.preventDefault(); doSearch(); } });
    const pwForm=$('#profilPasswordForm');
    if(pwForm) attachValidation(pwForm,'users',false);
    pwForm&&(pwForm.onsubmit=async(ev)=>{
      ev.preventDefault();
      if(!validateAndShow(pwForm,'users',false)) return;
      const fd=new FormData(pwForm);
      await withSubmitState(pwForm,pwForm.querySelector('button[type="submit"]'),async()=>{
        try{
          await pb.collection('users').update(me().id,{oldPassword:fd.get('oldPassword'), password:fd.get('password'), passwordConfirm:fd.get('passwordConfirm')});
          pwForm.reset(); clearFormErrors(pwForm);
          toast('Kata sandi berhasil diubah');
          setTimeout(()=>{ try{ render(); }catch(e){} },300);
        }catch(e){ handleSubmitError(e,pwForm); }
      });
    });
    const nmForm=$('#profilNamaForm');
    nmForm&&(nmForm.onsubmit=async(ev)=>{
      ev.preventDefault();
      const el=fieldEl(nmForm,'nama'); const val=el?String(el.value||'').trim():'';
      clearFormErrors(nmForm);
      let pesan='';
      if(!val) pesan='Nama belum diisi.';
      else if(val.length<3) pesan='Nama minimal 3 karakter.';
      else if(val===String(me().nama||'')) pesan='Nama tidak berubah.';
      if(pesan){
        if(el) showFieldError(el,pesan);
        showFormAlert(nmForm,[pesan]);
        if(el) focusField(el);
        toast(pesan,{type:'error'});
        return;
      }
      await withSubmitState(nmForm,nmForm.querySelector('button[type="submit"]'),async()=>{
        try{
          await pb.collection('usulan_perubahan').create({modul:'users',record_id:me().id,nilai_usulan:{nama:val,username:val},status:'Menunggu',pemohon:me().id});
          toast('Usulan nama dikirim. Menunggu persetujuan admin.');
          render();
        }catch(e){ handleSubmitError(e,nmForm); }
      });
    });
    $('#prevPage')&&($('#prevPage').onclick=()=>{state.page=Math.max(1,(state.page||1)-1);render();});
    $('#nextPage')&&($('#nextPage').onclick=()=>{state.page=(state.page||1)+1;render();});
    $('#aktifOnly')&&($('#aktifOnly').onchange=(e)=>{state.filterAktif=e.target.checked;state.page=1;render();});
    $('#rekapSort')&&($('#rekapSort').onchange=(e)=>{state.rekapSort=e.target.value;render();});
    $('#rekapBulan')&&($('#rekapBulan').onchange=(e)=>{ const v=e.target.value; if(window.RekapBulanan && window.RekapBulanan.isMonth(v)){ state.rekapBulan=v; render(); } });
    $('#rekapPrev')&&($('#rekapPrev').onclick=()=>{ state.rekapBulan=window.RekapBulanan.shiftMonth(state.rekapBulan||window.RekapBulanan.currentMonthWita(),-1); render(); });
    $('#rekapNext')&&($('#rekapNext').onclick=()=>{ state.rekapBulan=window.RekapBulanan.shiftMonth(state.rekapBulan||window.RekapBulanan.currentMonthWita(),1); render(); });
    $('#rekapNow')&&($('#rekapNow').onclick=()=>{ state.rekapBulan=window.RekapBulanan.currentMonthWita(); render(); });
    $('#cetakRekap')&&($('#cetakRekap').onclick=()=>{ try{ window.print(); }catch(e){ toast('Browser tidak mendukung cetak otomatis.',{type:'error'}); } });
    $('#kondisiFilter')&&($('#kondisiFilter').onchange=(e)=>{state.kondisiFilter=e.target.value||'';state.page=1;render();});
    $$('[data-open]').forEach(b=>b.onclick=()=>{const [k,id]=b.dataset.open.split(':'); state.detail=id; state.view=k; render();});
    $$('[data-new]').forEach(b=>b.onclick=()=>openNew(b.dataset.new));
    $('#backBtn')&&($('#backBtn').onclick=()=>{state.detail=null; render();});
    $('#arcBtn')&&($('#arcBtn').onclick=async()=>{ try{ const k=state.view,id=state.detail; const rec=await pb.collection(k).getOne(id); const to=!rec.diarsipkan; if(!confirm(to?'Arsipkan/nonaktifkan data ini?':'Pulihkan data ini?')) return; await pb.collection(k).update(id,{diarsipkan:to, diarsipkan_pada: to? new Date().toISOString():null, diarsipkan_oleh: to? me().id:null}); toast(to?'Data dinonaktifkan':'Data dipulihkan'); render(); }catch(e){toast(errorText(e),{type:'error'});} });
    $('#cabutBtn')&&($('#cabutBtn').onclick=()=>cabutDevice(state.detail));
    $$('[data-cabut]').forEach(b=>b.onclick=()=>cabutDevice(b.dataset.cabut));
    $('#cetakBtn')&&($('#cetakBtn').onclick=async()=>{ try{ const k=state.view,id=state.detail; const rec=await pb.collection(k).getOne(id,{expand:'pelanggan,teknisi,ditugaskan_ke,teknisi_pendamping,perangkat,gangguan'}); printInvoice(k, rec); }catch(e){toast(errorText(e),{type:'error'});} });
    $('#ambilGangguan')&&($('#ambilGangguan').onclick=()=>ambilGangguan(state.detail));
    $$('[data-ambil-gangguan]').forEach(b=>b.onclick=()=>ambilGangguan(b.dataset.ambilGangguan));
    $('#buatPerbaikanDariGangguan')&&($('#buatPerbaikanDariGangguan').onclick=async()=>{ try{
      const id=state.detail;
      const ada=await pb.collection('perbaikan').getList(1,1,{filter:`gangguan = "${id}" && diarsipkan = false`});
      if(ada.items && ada.items.length){ state.view='perbaikan'; state.detail=ada.items[0].id; render(); return; }
      const rec=await pb.collection('layanan_gangguan').getOne(id);
      state.newPrefill={key:'perbaikan', data:{gangguan:id, pelanggan:rec.pelanggan||'', tindakan: rec.keluhan ? `Tindak lanjut gangguan: ${rec.keluhan}` : ''}};
      await openNew('perbaikan');
    }catch(e){toast(errorText(e),{type:'error'});} });
    initMaterialEditor();
    initBarangNameHelper($('#editForm')||$('#newForm'), state.view);
    initQuickPelanggan($('#editForm')||$('#newForm'));
    initTaskDateHelpers($('#editForm')||$('#newForm'), state.view);
    initSearchableMultiSelect($('#editForm')||$('#newForm'));
    initInvNoHelper($('#editForm')||$('#newForm'));
    const editForm=$('#editForm');
    if(editForm) attachValidation(editForm,state.view,false);
    editForm&&(editForm.onsubmit=async(ev)=>{
      ev.preventDefault();
      const form=ev.target;
      const key=state.view, id=state.detail;
      if(!validateAndShow(form,key,false)) return;
      const submitBtn=form.querySelector('button[type="submit"]');
      await withSubmitState(form,submitBtn,async()=>{
        try{
          const fd = new FormData(form);
          const body = await formBody(key, fd);
          const master = ['pelanggan','inventaris_perangkat','inventaris_non_perangkat'];
          if(master.includes(key) && !isAdmin()){
            // submit proposal with changed fields only
            const rec = await pb.collection(key).getOne(id);
            const nilai={};
            for(const [k,v] of fd.entries()){
              if(['password','passwordConfirm'].includes(k)) continue;
              const cur = rec[k];
              let nv = v;
              if(v instanceof File){ continue; } // file changes not via usulan
              if(['jumlah','stok','stok_minimum','stok_sebelum','stok_sesudah'].includes(k)) nv = v===''?null:Number(v);
              const curNorm = (cur===null||cur===undefined)?'':(typeof cur==='object'?JSON.stringify(cur):String(cur));
              const nvNorm = (nv===null||nv===undefined)?'':(typeof nv==='object'?JSON.stringify(nv):String(nv));
              if(curNorm !== nvNorm && nvNorm !== '') nilai[k]=nv;
              else if(curNorm !== nvNorm && nvNorm === '' && curNorm !== '') nilai[k]=nv;
            }
            if(Object.keys(nilai).length===0){ toast('Tidak ada perubahan untuk diusulkan'); return; }
            await pb.collection('usulan_perubahan').create({modul:key, record_id:id, nilai_usulan:nilai, status:'Menunggu', pemohon:me().id});
            toast('Usulan perubahan dikirim untuk persetujuan admin');
            state.detail=null; state.cache={}; render();
            return;
          }
          await pb.collection(key).update(id, body);
          toast('Perubahan berhasil disimpan'); state.cache={}; state.detail=null; render();
        }catch(e){ handleSubmitError(e,form); }
      });
    });
    const commentForm=$('#commentForm');
    if(commentForm) attachValidation(commentForm,'komentar_tugas',true);
    commentForm&&(commentForm.onsubmit=async(ev)=>{ ev.preventDefault(); const form=ev.target; if(!validateAndShow(form,'komentar_tugas',true)) return; const submitBtn=form.querySelector('button[type="submit"]'); await withSubmitState(form,submitBtn,async()=>{ try{ const fd=new FormData(form); fd.set('modul_referensi',state.view); fd.set('referensi_id',state.detail); fd.set('pengirim',me().id); await compressFormDataFiles(fd); await pb.collection('komentar_tugas').create(fd); toast('Komentar terkirim'); render(); }catch(e){handleSubmitError(e,form);} }); });
    const annForm=$('#annForm');
    if(annForm) attachValidation(annForm,'pengumuman',true);
    annForm&&(annForm.onsubmit=async(ev)=>{ ev.preventDefault(); const form=ev.target; if(!validateAndShow(form,'pengumuman',true)) return; const submitBtn=form.querySelector('button[type="submit"]'); await withSubmitState(form,submitBtn,async()=>{ try{ const fd=new FormData(form); fd.set('pembuat',me().id); fd.set('diarsipkan','false'); await compressFormDataFiles(fd); await pb.collection('pengumuman').create(fd); toast('Pengumuman berhasil dibuat'); render(); }catch(e){handleSubmitError(e,form);} }); });
    $$('[data-ann-arc]').forEach(b=>b.onclick=async()=>{ const [id,ar]=b.dataset.annArc.split(':'); try{ await pb.collection('pengumuman').update(id,{diarsipkan: ar!=='1'}); toast('Diperbarui'); render(); }catch(e){toast(errorText(e),{type:'error'});} });
    const msgForm=$('#msgForm');
    if(msgForm) attachValidation(msgForm,'pesan_langsung',true);
    msgForm&&(msgForm.onsubmit=async(ev)=>{ ev.preventDefault(); const form=ev.target; if(!validateAndShow(form,'pesan_langsung',true)) return; const submitBtn=form.querySelector('button[type="submit"]'); await withSubmitState(form,submitBtn,async()=>{ try{ const fd=new FormData(form); fd.set('pengirim',me().id); const ids=[me().id,fd.get('penerima')].filter(Boolean).sort(); fd.set('percakapan',ids.join('__')); await compressFormDataFiles(fd); await pb.collection('pesan_langsung').create(fd); toast('Pesan terkirim'); render(); }catch(e){handleSubmitError(e,form);} }); });
    const izinForm=$('#izinForm');
    if(izinForm) attachValidation(izinForm,'absen_izin',true);
    izinForm&&(izinForm.onsubmit=async(ev)=>{ ev.preventDefault(); const form=ev.target; if(!validateAndShow(form,'absen_izin',true)) return; const submitBtn=form.querySelector('button[type="submit"]'); await withSubmitState(form,submitBtn,async()=>{ try{ const fd=new FormData(form); await pb.collection('absen_hadir').create({teknisi:me().id, tanggal:fd.get('tanggal') || todayWita(), keterangan:fd.get('keterangan'), alasan:fd.get('alasan'), metode:'Mandiri', dicatat_oleh:me().id, jam_masuk:new Date().toISOString()}); toast('Izin/Sakit berhasil dicatat'); }catch(e){handleSubmitError(e,form);} }); });
    $('#genQr')&&($('#genQr').onclick=loadQr); $('#refreshToday')&&($('#refreshToday').onclick=loadTodayAbs); $('#scanQrBtn')&&($('#scanQrBtn').onclick=scanQr); if($('#todayAbs')) loadTodayAbs();
    $('#enableBrowserNotif')&&($('#enableBrowserNotif').onclick=async()=>{ const ok=await ensureNotifyPermission(); toast(ok?'Notifikasi browser aktif':'Izin notifikasi ditolak/tidak tersedia'); });
    $('#syncSheetsNow')&&($('#syncSheetsNow').onclick=async()=>{
      const btn=$('#syncSheetsNow'); const msg=$('#syncSheetsMsg');
      if(msg){ msg.textContent='Menyinkronkan...'; msg.className='muted'; }
      const orig=btn?btn.textContent:'Sinkronkan Sekarang';
      if(btn){ btn.disabled=true; btn.textContent='Menyinkronkan...'; }
      try{
        const r=await pb.request('/api/sheets/sync',{method:'POST'});
        const info = (r && r.message) ? r.message : (r && r.skipped ? 'Tidak ada data baru untuk dikirim.' : `Sinkron berhasil (${(r&&r.modules)||0} modul).`);
        toast(info);
        if(msg){ msg.textContent=info; msg.className='ok'; }
        setTimeout(()=>{ try{ render(); }catch(e){} }, 400);
      }catch(e){
        const errMsg = (e && e.data && (e.data.message||e.data.detail)) || errorText(e) || 'Gagal sinkron ke Google Sheets.';
        toast(errMsg,{type:'error'});
        if(msg){ msg.textContent=errMsg; msg.className='error'; }
      }finally{
        if(btn){ btn.disabled=false; btn.textContent=orig; }
      }
    });
    $('#uApprove')&&($('#uApprove').onclick=async()=>{ try{ await pb.request(`/api/usulan/${state.detail}/decide`,{method:'POST',body:{action:'setujui'}}); toast('Usulan disetujui'); render(); }catch(e){toast(errorText(e),{type:'error'});} });
    $('#uApproveEdit')&&($('#uApproveEdit').onclick=async()=>{ const field=$('#uNilai'); try{ let nilai={}; try{ nilai=JSON.parse(field.value||'{}'); }catch(_){ showFieldError(field,'Nilai usulan harus berupa JSON yang valid.'); focusField(field); toast('Nilai usulan bukan JSON yang valid',{type:'error'}); return; } clearFieldError(field); await pb.request(`/api/usulan/${state.detail}/decide`,{method:'POST',body:{action:'ubah_setujui', nilai_usulan:nilai}}); toast('Usulan diubah & disetujui'); render(); }catch(e){toast(errorText(e),{type:'error'});} });
    $('#uReject')&&($('#uReject').onclick=async()=>{ const alasan=prompt('Alasan tolak:')||''; try{ await pb.request(`/api/usulan/${state.detail}/decide`,{method:'POST',body:{action:'tolak', alasan_tolak:alasan}}); toast('Usulan ditolak'); render(); }catch(e){toast(errorText(e),{type:'error'});} });
    $('#uWithdraw')&&($('#uWithdraw').onclick=async()=>{ try{ await pb.request(`/api/usulan/${state.detail}/withdraw`,{method:'POST'}); toast('Usulan ditarik'); render(); }catch(e){toast(errorText(e),{type:'error'});} });
    $('#kirimUsulPelanggan')&&($('#kirimUsulPelanggan').onclick=async()=>{
      const sel=$('#usulPelanggan'); const msg=$('#usulPelangganMsg');
      const val=sel?String(sel.value||''):'';
      if(msg) msg.textContent='';
      if(!val){ if(msg) msg.innerHTML='<span class="error">Pilih pelanggan yang diusulkan terlebih dahulu.</span>'; toast('Pilih pelanggan yang diusulkan',{type:'error'}); return; }
      try{
        const recNow=await pb.collection('pemasangan').getOne(state.detail);
        if(String(val)===String(recNow.pelanggan||'')){ if(msg) msg.innerHTML='<span class="error">Pelanggan yang dipilih sama dengan pelanggan saat ini.</span>'; return; }
        await pb.collection('usulan_perubahan').create({modul:'pemasangan', record_id: state.detail, nilai_usulan:{pelanggan: val}, status:'Menunggu', pemohon: me().id});
        toast('Usulan perubahan pelanggan dikirim, menunggu persetujuan admin');
        if(msg) msg.innerHTML='<span class="ok">Usulan perubahan pelanggan berhasil dikirim dan menunggu persetujuan admin.</span>';
      }catch(e){ if(msg) msg.innerHTML=`<span class="error">${esc(errorText(e))}</span>`; toast(errorText(e)||'Gagal mengirim usulan',{type:'error'}); }
    });
    $('#clearRiwayat')&&($('#clearRiwayat').onclick=async()=>{
      const sel=$('#clearRiwayatRange');
      const range=sel?sel.value:'all';
      const labelMap={ '1h':'1 jam terakhir', '24h':'24 jam terakhir', '7d':'7 hari terakhir', '4w':'4 minggu terakhir', '30d':'30 hari terakhir', 'all':'sepanjang waktu (semua riwayat)' };
      const label=labelMap[range]||range;
      if(!confirm(`Hapus riwayat untuk rentang ${label}? Tindakan ini tidak dapat dibatalkan.`)) return;
      try{
        const r=await pb.request('/api/riwayat/clear',{method:'POST',body:{range}});
        toast(`Riwayat dibersihkan (${(r&&r.deleted)||0} data dihapus, ${label})`);
        render();
      }catch(e){ toast(errorText(e)||'Gagal menghapus riwayat',{type:'error'}); }
    });
    $('#bukaPanduanInstalasi')&&($('#bukaPanduanInstalasi').onclick=()=>{
      const guide=$('#installGuide'); if(!guide) return;
      guide.open=true;
      try{ guide.scrollIntoView({behavior:'smooth',block:'start'}); }catch(e){}
    });
    const salinApps=$('#salinAppsScript');
    if(salinApps) salinApps.onclick=async()=>{
      const teks=String(window.MALAHOTSPOT_APPS_SCRIPT||'').replace(/\r\n/g,'\n').trim();
      if(!teks){ toast('Kode Apps Script belum tersedia. Muat ulang halaman (Ctrl+F5).',{type:'error'}); return; }
      const ok=await salinTeks(teks);
      toast(ok?'Kode Apps Script disalin. Tempel ke Code.gs.':'Gagal menyalin. Pilih teks di kotak kode lalu salin manual.',{type:ok?'info':'error'});
    };
    const pengaturanForm=$('#pengaturanForm');
    if(pengaturanForm){
      pengaturanForm.onsubmit=async(ev)=>{
        ev.preventDefault();
        const form=ev.target;
        const submitBtn=form.querySelector('button[type="submit"]');
        const intervalQr=Math.round(Number($('#set_interval_qr').value));
        const jamTutup=String($('#set_jam_tutup').value||'').trim();
        const intervalSheets=Math.round(Number($('#set_interval_sheets').value));
        const retensi=Math.round(Number($('#set_retensi').value));
        const jamMulaiLembur=String($('#set_jam_mulai_lembur')?$('#set_jam_mulai_lembur').value:'17:00'||'17:00').trim();
        const jamBatasSiang=String($('#set_batas_siang')?$('#set_batas_siang').value:'12:00'||'12:00').trim();
        const sheetsUrl=String($('#set_sheets_url')?$('#set_sheets_url').value:'').trim();
        const sheetsToken=String($('#set_sheets_token')?$('#set_sheets_token').value:'').trim();

        clearFormErrors(form);
        const errs=[];
        if(!(intervalQr>=5)) errs.push({el:$('#set_interval_qr'), msg:'Masa berlaku kode QR minimal 5 detik.'});
        if(!/^\d{2}:\d{2}$/.test(jamTutup)) errs.push({el:$('#set_jam_tutup'), msg:'Batas akhir absen harus berupa jam yang valid (contoh 23:59).'});
        if(!(intervalSheets>=1)) errs.push({el:$('#set_interval_sheets'), msg:'Interval sinkron minimal 1 menit.'});
        if(!(retensi>=0) || isNaN(retensi)) errs.push({el:$('#set_retensi'), msg:'Lama simpan riwayat harus 0 (nonaktif) atau lebih.'});
        if(!/^\d{2}:\d{2}$/.test(jamMulaiLembur)) errs.push({el:$('#set_jam_mulai_lembur'), msg:'Jam mulai lembur harus berupa jam yang valid (contoh 17:00).'});
        if(!/^\d{2}:\d{2}$/.test(jamBatasSiang)) errs.push({el:$('#set_batas_siang'), msg:'Batas Pagi/Siang harus berupa jam yang valid (contoh 12:00).'});
        if(sheetsUrl && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(sheetsUrl)) errs.push({el:$('#set_sheets_url'), msg:'URL Apps Script harus berupa URL deployment /exec dari script.google.com.'});
        if(sheetsToken && sheetsToken.length < 8) errs.push({el:$('#set_sheets_token'), msg:'Token webhook minimal 8 karakter.'});
        if(errs.length){
          errs.forEach(er=>showFieldError(er.el,er.msg));
          showFormAlert(form, errs.map(er=>er.msg));
          focusField(errs[0].el);
          toast('Belum bisa disimpan: '+errs[0].msg,{type:'error'});
          return;
        }

        await withSubmitState(form,submitBtn,async()=>{
          try{
            const map=await getPengaturanMap();
            const upsert=async(kunci,nilai)=>{
              const rec=map[kunci];
              if(rec && rec.id) await pb.collection('pengaturan').update(rec.id,{kunci,nilai});
              else await pb.collection('pengaturan').create({kunci,nilai});
            };
            await upsert('interval_qr', intervalQr);
            await upsert('jam_tutup_absen', jamTutup);
            await upsert('jam_batas_siang', jamBatasSiang);
            await upsert('interval_sinkron_sheets', intervalSheets);
            await upsert('retensi_riwayat_hari', retensi);
            await upsert('jam_mulai_lembur', jamMulaiLembur);
            const rahasiaSekarang=await getSecretMap();
            const upsertRahasia=async(kunci,nilai)=>{
              if(!nilai) return; // kosong = pertahankan nilai lama / fallback .env
              const rec=rahasiaSekarang[kunci];
              if(rec && rec.id) await pb.collection('pengaturan_rahasia').update(rec.id,{kunci,nilai});
              else await pb.collection('pengaturan_rahasia').create({kunci,nilai});
            };
            await upsertRahasia('sheets_webhook_url', sheetsUrl);
            await upsertRahasia('sheets_webhook_token', sheetsToken);
            toast('Pengaturan berhasil disimpan');
            render();
          }catch(e){ handleSubmitError(e,form); }
        });
      };
    }
    const logoForm=$('#logoForm');
    if(logoForm){
      logoForm.onsubmit=async(ev)=>{
        ev.preventDefault();
        const input=logoForm.querySelector('input[name="logo"]');
        const file=input && input.files && input.files[0];
        clearFormErrors(logoForm);
        if(!file){ showFieldError(input,'Pilih file logo terlebih dahulu.'); return; }
        if(!/^image\/(jpeg|png|webp)$/i.test(file.type||'')){ showFieldError(input,'Format logo harus JPG, PNG, atau WebP.'); return; }
        if(file.size > 15*1024*1024){ showFieldError(input,'Ukuran file sebelum kompresi maksimal 15MB.'); return; }
        const btn=logoForm.querySelector('button[type="submit"]');
        await withSubmitState(logoForm,btn,async()=>{
          try{
            const compressed = await compressImageFile(file,{maxW:512,maxH:512,maxBytes:1024*1024,quality:0.85});
            const fd=new FormData();
            fd.set('logo', compressed, compressed.name);
            const rec=await getLogoRecord();
            if(rec && rec.id) await pb.collection('gambar_logo').update(rec.id,fd);
            else await pb.collection('gambar_logo').create(fd);
            await refreshLogo();
            toast('Logo berhasil disimpan');
            render();
          }catch(e){ handleSubmitError(e,logoForm); }
        });
      };
      const hapusLogo=$('#hapusLogo');
      if(hapusLogo) hapusLogo.onclick=async()=>{
        if(!confirm('Hapus logo? Tampilan akan kembali ke logo bawaan.')) return;
        try{
          const rec=await getLogoRecord();
          if(rec && rec.id) await pb.collection('gambar_logo').update(rec.id,{logo:null});
          await refreshLogo();
          toast('Logo dihapus');
          render();
        }catch(e){ toast(errorText(e)||'Gagal menghapus logo',{type:'error'}); }
      };
    }
    $('#bulkClear')&&($('#bulkClear').onclick=async()=>{
      if(!confirm('Kosongkan semua penugasan aktif user ini?')) return;
      const uid = state.detail;
      try{
        const [g,p,rp] = await Promise.all([
          pb.collection('layanan_gangguan').getList(1,200,{filter:taskPartnerFilter('layanan_gangguan',uid)}),
          pb.collection('pemasangan').getList(1,200,{filter:taskPartnerFilter('pemasangan',uid)}),
          pb.collection('perbaikan').getList(1,200,{filter:taskPartnerFilter('perbaikan',uid)})
        ]);
        for(const [col,items] of [['layanan_gangguan',g.items],['pemasangan',p.items],['perbaikan',rp.items]]){
          for(const x of items){
            const patch={};
            if(col==='perbaikan' ? x.teknisi===uid : x.ditugaskan_ke===uid) patch[col==='perbaikan'?'teknisi':'ditugaskan_ke']=null;
            if(x.teknisi_pendamping===uid) patch.teknisi_pendamping=null;
            if(Object.keys(patch).length) await pb.collection(col).update(x.id,patch);
          }
        }
        toast('Semua penugasan dikosongkan');
        render();
      }catch(e){ toast(errorText(e)||'Gagal mengosongkan',{type:'error'}); }
    });
    $('#bulkReassign')&&($('#bulkReassign').onclick=async()=>{
      const to = $('#reassignTo') ? $('#reassignTo').value : '';
      if(!to){ toast('Pilih teknisi tujuan'); return; }
      if(!confirm('Pindahkan semua penugasan aktif ke teknisi terpilih?')) return;
      const uid = state.detail;
      try{
        const [g,p,rp] = await Promise.all([
          pb.collection('layanan_gangguan').getList(1,200,{filter:taskPartnerFilter('layanan_gangguan',uid)}),
          pb.collection('pemasangan').getList(1,200,{filter:taskPartnerFilter('pemasangan',uid)}),
          pb.collection('perbaikan').getList(1,200,{filter:taskPartnerFilter('perbaikan',uid)})
        ]);
        for(const [col,items] of [['layanan_gangguan',g.items],['pemasangan',p.items],['perbaikan',rp.items]]){
          for(const x of items){
            const patch={};
            if(col==='perbaikan' ? x.teknisi===uid : x.ditugaskan_ke===uid) patch[col==='perbaikan'?'teknisi':'ditugaskan_ke']=to;
            if(x.teknisi_pendamping===uid) patch.teknisi_pendamping=to;
            if(Object.keys(patch).length) await pb.collection(col).update(x.id,patch);
          }
        }
        toast('Semua penugasan dipindahkan');
        render();
      }catch(e){ toast(errorText(e)||'Gagal memindahkan',{type:'error'}); }
    });
  }

  function prefillNewForm(key,form){
    if(!form) return;
    const today=todayWita();
    const setVal=(name,val,force=false)=>{ const el=fieldEl(form,name); if(el && (force || !el.value)) el.value=val; };
    if(['pemasangan','perbaikan','mutasi_inventaris','absen_hadir'].includes(key)) setVal('tanggal',today);
    const pre = state.newPrefill && state.newPrefill.key===key ? state.newPrefill.data : null;
    if(pre){
      Object.entries(pre).forEach(([k,v])=>{ if(v!=null) setVal(k,v,true); });
      state.newPrefill = null;
    }
  }
  async function openNew(key){
    state.detail=null; state.view=key; await render();
    const div=document.createElement('div'); div.className='card'; div.id='newRecordCard';
    div.innerHTML=`<div class="row" style="justify-content:space-between;align-items:center;margin-bottom:8px"><h3 style="margin:0">Tambah ${esc(getMod(key)?.label||key)}</h3><span class="muted" style="font-size:.85rem">Tanda * wajib diisi</span></div><form id="newForm" novalidate>${editorForm(key,{})}</form>`;
    $('.container').prepend(div);
    const form=$('#newForm');
    const actions=form ? form.querySelector('.form-actions') : null;
    if(actions){
      const cancel=document.createElement('button'); cancel.type='button'; cancel.className='btn btn-ghost'; cancel.id='cancelNew'; cancel.textContent='Batal';
      actions.appendChild(cancel);
      cancel.onclick=()=>div.remove();
    }
    try{ div.scrollIntoView({behavior:'smooth',block:'start'}); }catch(e){}
    prefillNewForm(key,form);
    initMaterialEditor();
    initBarangNameHelper(form,key);
    initQuickPelanggan(form);
    initTaskDateHelpers(form,key);
    initSearchableMultiSelect(form);
    initInvNoHelper(form);
    attachValidation(form,key,true);
    const submitBtn=form ? form.querySelector('button[type="submit"]') : null;
    form.onsubmit=async(ev)=>{ ev.preventDefault(); const f=ev.target; if(!validateAndShow(f,key,true)) return; await withSubmitState(f,submitBtn,async()=>{ try{ const fd=new FormData(f); await pb.collection(key).create(await formBody(key,fd,true)); toast('Data berhasil ditambahkan'); state.cache={}; render(); }catch(e){handleSubmitError(e,f);} }); };
  }

  function errorText(e){
    const list=serverFieldErrors(e);
    if(list.length) return [...new Set(list.map(x=>x.msg))].join('; ');
    return (e && e.message) || (e && String(e)) || 'Gagal';
  }

  async function compressImageFile(file, opts={}){
    const maxW = opts.maxW || 1600;
    const maxH = opts.maxH || 1600;
    const maxBytes = opts.maxBytes || (2 * 1024 * 1024);
    const qualityStart = opts.quality || 0.82;
    if(!file || !(file instanceof File) || !/^image\/(jpeg|png|webp)$/i.test(file.type||'')) return file;
    // Skip tiny files already within reasonable bounds? Still try to resize large dimensions.
    const loadBitmap = async ()=>{
      if(window.createImageBitmap){
        try{ return await createImageBitmap(file); }catch(e){}
      }
      const url = URL.createObjectURL(file);
      try{
        const img = await new Promise((resolve,reject)=>{ const i=new Image(); i.onload=()=>resolve(i); i.onerror=reject; i.src=url; });
        return img;
      } finally { try{ URL.revokeObjectURL(url); }catch(e){} }
    };

    const bmp = await loadBitmap();
    const srcW = bmp.width || bmp.naturalWidth || 0;
    const srcH = bmp.height || bmp.naturalHeight || 0;
    if(!srcW || !srcH){ if(bmp.close) try{bmp.close()}catch(e){}; return file; }

    const ratio = Math.min(1, maxW / srcW, maxH / srcH);
    const dstW = Math.max(1, Math.round(srcW * ratio));
    const dstH = Math.max(1, Math.round(srcH * ratio));

    // If already small enough and not oversized, keep original
    if(ratio === 1 && file.size <= maxBytes) { if(bmp.close) try{bmp.close()}catch(e){}; return file; }

    const canvas = document.createElement('canvas');
    canvas.width = dstW; canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    if(!ctx){ if(bmp.close) try{bmp.close()}catch(e){}; return file; }
    ctx.drawImage(bmp, 0, 0, dstW, dstH);
    if(bmp.close) try{bmp.close()}catch(e){}

    // Prefer JPEG for photos to save size; keep WebP as WebP; PNG -> JPEG unless transparency likely not needed? Photos: JPEG is fine.
    let outType = 'image/jpeg';
    if(/image\/webp/i.test(file.type)) outType = 'image/webp';
    // For PNG, use JPEG too (most uploads are photos) to get compression; but if very small keep as png
    if(/image\/png/i.test(file.type)) outType = 'image/jpeg';

    const toBlob = (type, quality)=> new Promise(resolve=> canvas.toBlob(resolve, type, quality));
    let quality = qualityStart;
    let blob = await toBlob(outType, quality);
    // try reducing quality/size until under maxBytes (a few attempts)
    let tries = 0;
    while(blob && blob.size > maxBytes && tries < 6){
      tries++;
      if(quality > 0.45){ quality = Math.max(0.45, quality - 0.12); }
      else {
        // shrink dimensions further
        const scale = 0.85;
        const nw = Math.max(1, Math.round(canvas.width * scale));
        const nh = Math.max(1, Math.round(canvas.height * scale));
        if(nw === canvas.width && nh === canvas.height) break;
        const c2 = document.createElement('canvas'); c2.width=nw; c2.height=nh;
        const c2ctx=c2.getContext('2d'); if(!c2ctx) break;
        c2ctx.drawImage(canvas,0,0,nw,nh);
        canvas.width=nw; canvas.height=nh;
        ctx.clearRect(0,0,nw,nh);
        ctx.drawImage(c2,0,0);
      }
      blob = await toBlob(outType, quality);
    }
    if(!blob) return file;
    // if compression made it bigger somehow (rare for small PNG->JPEG cases), keep original when original is ok
    if(blob.size >= file.size && file.size <= maxBytes && ratio === 1) return file;

    const ext = outType === 'image/webp' ? 'webp' : 'jpg';
    const baseName = String(file.name||'foto').replace(/\.[^.]+$/, '') || 'foto';
    const newName = `${baseName}.${ext}`;
    return new File([blob], newName, { type: outType, lastModified: Date.now() });
  }

  async function compressFormDataFiles(fd){
    if(!fd || typeof fd.entries !== 'function') return fd;
    const entries = Array.from(fd.entries());
    for(const [k,v] of entries){
      if(v instanceof File && v.size > 0 && /^image\/(jpeg|png|webp)$/i.test(v.type||'')){
        const compressed = await compressImageFile(v);
        if(compressed !== v){
          // replace: FormData has no direct replace for single among multiples; use set for this simple case
          // but there can be multiple values for same key? photo fields are single file inputs.
          fd.set(k, compressed, compressed.name);
        } else if(compressed.size > 2*1024*1024){
          throw new Error(`Ukuran foto "${v.name}" masih terlalu besar setelah kompresi. Coba foto lain.`);
        }
      }
    }
    return fd;
  }

  async function formBody(key, fd, isNew=false){
    await compressFormDataFiles(fd);
    let hasFile=false; for(const [k,v] of fd.entries()){ if(v instanceof File && v.size>0){ hasFile=true; if(v.size>2*1024*1024) throw new Error('Ukuran foto maksimal 2MB setelah kompresi'); } }
    const body = hasFile ? fd : {};
    const set=(k,v)=>{ if(hasFile) body.set(k,v); else body[k]=v; };
    const multiKeys = ['perangkat'];
    if(!hasFile){
      const seenMulti = new Set();
      for(const [k,v] of fd.entries()){
        if(k==='nama_barang_pilih') continue;
        if(multiKeys.includes(k)){
          seenMulti.add(k);
          body[k] = fd.getAll(k).filter(x=>x!=='');
          continue;
        }
        if(v instanceof File){ if(v.size>0){ /* should have triggered hasFile, but be safe */ } continue; }
        if(v==='') continue;
        if(['jumlah','stok','stok_minimum','stok_sebelum','stok_sesudah'].includes(k)) body[k]=Number(v);
        else if(k==='nilai_usulan'||k==='nilai'||k==='material_pemakaian'){ try{body[k]=JSON.parse(v|| (k==='material_pemakaian'?'[]':v));}catch{body[k]= (k==='material_pemakaian'?[]:v);} }
        else body[k]=v;
      }
      multiKeys.forEach(k=>{ if(seenMulti.has(k) || fd.has(k) || ['pemasangan','perbaikan'].includes(key)) { if(!(k in body)) body[k]=[]; } });
    } else {
      // normalize numbers/json and multi in FormData
      if(fd.has('nama_barang_pilih')) body.delete('nama_barang_pilih');
      multiKeys.forEach(k=>{
        if(fd.has(k) || ['pemasangan','perbaikan'].includes(key)){
          const vals = fd.getAll(k).filter(x=>x!=='');
          body.delete(k);
          vals.forEach(v=>body.append(k, v));
        }
      });
      for(const [k,v] of Array.from(fd.entries())){
        if(k==='nama_barang_pilih') { body.delete(k); continue; }
        if(multiKeys.includes(k)) continue;
        if(v instanceof File) continue;
        if(v===''){ body.delete(k); continue; }
        if(['jumlah','stok','stok_minimum','stok_sebelum','stok_sesudah'].includes(k)) body.set(k, String(Number(v)));
      }
    }
    if(key==='mutasi_inventaris' && isNew){ set('dicatat_oleh', me().id); }
    if(key==='absen_hadir' && isNew){ if(!fd.get('teknisi')) set('teknisi', me().id); set('dicatat_oleh', me().id); if(!fd.get('jam_masuk')) set('jam_masuk', new Date().toISOString()); if(!fd.get('tanggal')) set('tanggal', todayWita()); }
    if(key==='pesan_langsung' && isNew){ set('pengirim', me().id); const ids=[me().id, fd.get('penerima')].filter(Boolean).sort(); set('percakapan', ids.join('__')); }
    if(key==='pengumuman' && isNew){ set('pembuat', me().id); if(!hasFile) body.diarsipkan=false; else body.set('diarsipkan','false'); }
    if(key==='usulan_perubahan' && isNew){ set('pemohon', me().id); set('status', 'Menunggu'); }
    if(key==='users'){
      const aktif = fd.get('aktif');
      if(!hasFile){ body.aktif = (aktif === 'true' || aktif === true); if(!body.password){ delete body.password; delete body.passwordConfirm; } }
      else { body.set('aktif', String(aktif === 'true')); if(!fd.get('password')){ body.delete('password'); body.delete('passwordConfirm'); } }
    }
    return body;
  }

  let qrTimer=null, todayTimer=null;
  async function loadQr(){
    try{
      const d=await pb.request('/api/absen/qr');
      $('#qrInfo').textContent=`Berlaku ~${d.expires_in}s`;
      $('#qrBox').innerHTML=`<div class="card" style="text-align:center"><div id="qrImg" style="display:inline-block;padding:8px;background:#fff"></div><div class="muted" style="margin-top:6px;word-break:break-all;font-size:.75rem">${esc(d.token)}</div></div>`;
      try{ $('#qrImg').innerHTML=''; new QRCode($('#qrImg'), {text:d.token, width:220, height:220}); }catch(_){ }
      clearTimeout(qrTimer); qrTimer=setTimeout(()=>{ if(state.view==='qr_absen' && isAdmin()) loadQr(); }, Math.max(5,(d.expires_in||30))*1000);
    }catch(e){ toast(errorText(e),{type:'error'}); }
  }
  async function loadTodayAbs(){ try{ const d=await pb.request('/api/absen/today'); $('#todayAbs').innerHTML = d.items.length? `<div class="table-wrap"><table><tr><th>Teknisi</th><th>Ket</th><th>Metode</th><th>Jam (WITA)</th></tr>${d.items.map(i=>`<tr><td>${esc(nameOf(state.cache.users,i.teknisi,i.teknisi))}</td><td>${esc(i.keterangan)}</td><td>${esc(i.metode)}</td><td>${esc(witaTimeOnly(i.jam_masuk))}${i.jam_masuk?' WITA':''}</td></tr>`).join('')}</table></div>`:'<div class="muted">Belum ada absen hari ini.</div>'; }catch(e){ $('#todayAbs') && ($('#todayAbs').innerHTML=`<div class="muted">${esc(e.message)}</div>`); } clearTimeout(todayTimer); if(state.view==='qr_absen' && isAdmin()) todayTimer=setTimeout(loadTodayAbs,10000); }
  async function scanQr(){ const video=$('#qrVideo'), msg=$('#scanMsg'); msg.textContent=''; if(!('BarcodeDetector' in window) || !navigator.mediaDevices){ msg.textContent='BarcodeDetector/kamera tidak tersedia. Gunakan kamera HP.'; return; } try{ const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}); video.srcObject=stream; video.style.display='block'; await video.play(); const det=new BarcodeDetector({formats:['qr_code']}); const tick=async()=>{ if(video.readyState>=2){ const codes=await det.detect(video); if(codes&&codes[0]){ const token=codes[0].rawValue; stream.getTracks().forEach(t=>t.stop()); video.style.display='none'; try{ await pb.request('/api/absen/scan',{method:'POST',body:{token}}); toast('Absen QR berhasil'); msg.textContent='Absen tercatat.'; }catch(e){ toast(e.message); msg.textContent=e.message; } return; } } requestAnimationFrame(tick); }; requestAnimationFrame(tick); }catch(e){ msg.textContent='Gagal akses kamera: '+e.message; } }

  // Realtime notifications + polling fallback
  let lastPoll = Date.now();
  let rtRenderTimer = null;
  function scheduleRender(delay=400){
    if(rtRenderTimer) return;
    // avoid interrupting form typing: only auto-refresh list/detail views without active focus in inputs, or delay
    rtRenderTimer = setTimeout(()=>{ rtRenderTimer=null; try{ render(); }catch(e){} }, delay);
  }
  async function startRealtime(){
    try{
      const subs = ['layanan_gangguan/*','pemasangan/*','perbaikan/*','usulan_perubahan/*','komentar_tugas/*','pesan_langsung/*','pengumuman/*'];
      await pb.realtimeInit(subs, (ev)=>{
        try{
          if(!ev || !ev.action) return;
          const col = (ev.record && (ev.record.collectionName||ev.record.collectionId)) || (ev.topic||'').split('/')[0] || '';
          const uid = me() && me().id;
          const r = ev.record || {};
          if(r.pengirim===uid || r.pemohon===uid || r.pembuat===uid) return;

          if(col==='pesan_langsung'){
            // only recipient cares; sender filtered above
            if(r.penerima===uid || r.pengirim===uid || (r.percakapan||'').includes(uid)){
              toast('Pesan baru diperbarui', {browser:true, onclick:()=>{state.view='pesan'; state.detail=null; clearNotif('pesan'); render();}});
              if(state.view==='pesan') { scheduleRender(); } else { addNotif('pesan'); }
            }
          } else if(col==='pengumuman'){
            toast('Pengumuman baru/diperbarui', {browser:true, onclick:()=>{state.view='pengumuman'; state.detail=null; clearNotif('pengumuman'); render();}});
            if(state.view==='pengumuman') { scheduleRender(); } else { addNotif('pengumuman'); }
          } else if(col==='komentar_tugas'){
            toast('Komentar tugas diperbarui', {browser:true, onclick:()=>{ if(r.modul_referensi && r.referensi_id){ state.view=r.modul_referensi; state.detail=r.referensi_id; clearNotif(r.modul_referensi); } render(); }});
            const modKey = r.modul_referensi;
            if(state.view===modKey && state.detail===r.referensi_id) scheduleRender();
            else {
              const keys = [];
              if(modKey) keys.push(modKey);
              keys.push('tugas_saya');
              addNotif(keys);
            }
          } else if(['layanan_gangguan','pemasangan','perbaikan','usulan_perubahan'].includes(col)){
            toast('Pembaruan: '+col.replace(/_/g,' '), {browser:true, onclick:()=>{ state.view=col; state.detail=r.id||state.detail; clearNotif(col); render(); }});
            if(state.view===col || state.view==='dashboard' || state.view==='tugas_saya') scheduleRender();
            else addNotif([col, 'tugas_saya']);
          }
        }catch(e){}
      });
    }catch{}
    setInterval(async()=>{ try{ await pollNotifications(); }catch{} }, 15000);
  }
  async function pollNotifications(){
    if(!pb.isValid) return;
    const since = new Date(lastPoll - 8000).toISOString();
    lastPoll = Date.now();
    let needsRender = false;
    try{
      const uid=me().id;
      const ann = await pb.collection('pengumuman').getList(1,5,{filter:`diarsipkan = false && dibuat_pada >= "${since}"`, sort:'-dibuat_pada'});
      ann.items.forEach(a=>{ if(a.pembuat!==uid){ toast('Pengumuman baru', {browser:true, onclick:()=>{state.view='pengumuman'; state.detail=null; clearNotif('pengumuman'); render();}}); if(state.view==='pengumuman') needsRender=true; else addNotif('pengumuman'); } });
      const msgs = await pb.collection('pesan_langsung').getList(1,5,{filter:`penerima = "${uid}" && dibuat_pada >= "${since}"`, sort:'-dibuat_pada'});
      if(msgs.items && msgs.items.length){ toast('Pesan baru diterima', {browser:true, onclick:()=>{state.view='pesan'; state.detail=null; clearNotif('pesan'); render();}}); if(state.view==='pesan') needsRender=true; else addNotif('pesan'); }
      if(needsRender) scheduleRender(300);
    }catch{}
  }

  applyTheme();
  render(); startRealtime();
})();
