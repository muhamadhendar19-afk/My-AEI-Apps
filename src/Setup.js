/**
 * Setup – dijalankan SEKALI oleh pemilik spreadsheet dari editor Apps Script (Run > setup).
 * 1. Menyimpan ID master di Script Properties.
 * 2. Membuat spreadsheet sistem "My AEI – System DB" (auth, log, status sync, backup).
 * 3. Membuat folder backup "My AEI – Backups".
 * 4. Membuat pepper password acak.
 * 5. Mendaftarkan akun pemilik sebagai ADMIN (jika belum ada di USERS) + password sementara (lihat Execution log).
 * 6. Memasang trigger sync & backup terjadwal.
 */
var DEFAULT_MASTER_ID_ = '12lAHTS93z1-z4Xw8CLZhE1Bm5B7gFzhfgbAZFhU66qE';

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty(PROP.MASTER_ID)) props.setProperty(PROP.MASTER_ID, DEFAULT_MASTER_ID_);
  var master = SpreadsheetApp.openById(props.getProperty(PROP.MASTER_ID));

  // Validasi struktur master sebelum apa pun.
  var problems = [];
  Object.keys(MASTER_SCHEMA).forEach(function (tab) {
    var sh = master.getSheetByName(tab);
    if (!sh) problems.push('Tab ' + tab + ' tidak ada');
    else if (!headersEqual_(readHeaders_(sh, 1), MASTER_SCHEMA[tab])) problems.push('Header tab ' + tab + ' tidak sesuai data mapping');
  });
  if (problems.length) throw new Error('Struktur master tidak sesuai: ' + problems.join('; '));

  if (!props.getProperty(PROP.PEPPER)) {
    props.setProperty(PROP.PEPPER, Utilities.getUuid() + Utilities.getUuid());
  }

  if (!props.getProperty(PROP.SYSTEM_ID)) {
    var sys = SpreadsheetApp.create('My AEI – System DB');
    sys.setSpreadsheetTimeZone(APP.TZ);
    var first = sys.getSheets()[0];
    Object.keys(SYSTEM_SCHEMA).forEach(function (tab, i) {
      var sh = i === 0 ? first.setName(tab) : sys.insertSheet(tab);
      sh.getRange(1, 1, 1, SYSTEM_SCHEMA[tab].length).setValues([SYSTEM_SCHEMA[tab]])
        .setFontWeight('bold').setFontColor('#FFFFFF').setBackground('#102B4E');
      sh.setFrozenRows(1);
    });
    props.setProperty(PROP.SYSTEM_ID, sys.getId());
    // Spreadsheet sistem ditaruh di folder yang sama dengan master.
    try {
      var parent = DriveApp.getFileById(master.getId()).getParents();
      if (parent.hasNext()) DriveApp.getFileById(sys.getId()).moveTo(parent.next());
    } catch (e) { /* tetap di root Drive */ }
  }

  if (!props.getProperty(PROP.BACKUP_FOLDER_ID)) {
    var folder = DriveApp.createFolder('My AEI – Backups');
    props.setProperty(PROP.BACKUP_FOLDER_ID, folder.getId());
  }

  var ownerEmail = String(Session.getEffectiveUser().getEmail()).toLowerCase();
  var users = readTable_(masterSs_(), 'USERS');
  var me = users.rows.filter(function (u) { return String(u.email).trim().toLowerCase() === ownerEmail; })[0];
  var system = { email: ownerEmail, role: 'ADMIN' };
  if (!me) {
    var rec = {
      user_id: nextUserId_(users.rows), nama: 'Admin Sistem', email: ownerEmail, role: 'ADMIN', wilayah: '',
      kode_cabang: '', status: 'Aktif', dibuat_oleh: 'setup', dibuat_pada: nowStr_(), diubah_oleh: '', diubah_pada: ''
    };
    appendObj_(masterSs_(), 'USERS', rec);
    audit_(system, 'USERS', rec.user_id, '', 'CREATE (setup: admin awal)', null, rec);
  }
  if (!findAuth_(ownerEmail)) {
    var pw = generateTempPassword_();
    setPassword_(ownerEmail, pw, true);
    Logger.log('Akun admin: ' + ownerEmail + ' | Password sementara: ' + pw + '  (wajib diganti saat login pertama)');
  } else {
    Logger.log('Akun admin ' + ownerEmail + ' sudah punya password. Gunakan resetAdminPassword() jika lupa.');
  }

  installTriggers_();
  activity_(ownerEmail, 'SETUP', 'Setup selesai');
  runSync_(null, null, 'sync');
  Logger.log('Setup selesai. System DB: ' + props.getProperty(PROP.SYSTEM_ID) + ' | Folder backup: ' + props.getProperty(PROP.BACKUP_FOLDER_ID));
}

/** Darurat: reset password admin pemilik (jalankan dari editor). */
function resetAdminPassword() {
  var email = String(Session.getEffectiveUser().getEmail()).toLowerCase();
  var u = findUser_(email);
  if (!u || u.role !== 'ADMIN') throw new Error('Akun pemilik bukan ADMIN aktif di tab USERS.');
  var pw = generateTempPassword_();
  setPassword_(email, pw, true);
  activity_(email, 'RESET_PASSWORD', 'via editor (resetAdminPassword)');
  Logger.log('Password sementara baru untuk ' + email + ': ' + pw);
}

/** Pasang ulang trigger sesuai SETTINGS (dipanggil setup & saat pengaturan diubah). */
function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    var h = t.getHandlerFunction();
    if (h === 'scheduledSync' || h === 'scheduledBackup') ScriptApp.deleteTrigger(t);
  });
  var s = getSettings_();
  var mins = Number(s.sync_interval_menit) || 30;
  var tb = ScriptApp.newTrigger('scheduledSync').timeBased();
  if (mins < 60) tb.everyMinutes(mins).create();
  else if (mins >= 1440) tb.everyDays(1).create();
  else tb.everyHours(Math.round(mins / 60)).create();
  var hour = Number(String(s.backup_jam || '01:00').split(':')[0]) || 1;
  ScriptApp.newTrigger('scheduledBackup').timeBased().everyDays(1).atHour(hour).inTimezone(APP.TZ).create();
}
