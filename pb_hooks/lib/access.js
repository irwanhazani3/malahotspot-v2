// Modul helper akses tugas — di-require DI DALAM callback hook.

module.exports = {
  canAccessTask: function(app, auth, modul, refId){
    if(!auth) return false;
    if(auth.getString('role') === 'admin') return true;
    try{
      const { isParticipant } = require('./task_partner.js');
      const rec = app.findRecordById(modul, refId);
      return isParticipant(rec, modul, auth.id);
    }catch(e){ return false; }
  }
};
