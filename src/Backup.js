/**
 * Backup harian otomatis (salinan spreadsheet master + sistem ke folder backup terpisah),
 * retensi yang bisa diatur, dan restore oleh Admin (tercatat di audit log).
 */
function backupFolder_() {
  return DriveApp.getFolderById(requireProp_(PROP.BACKUP_FOLDER_ID));
}

function runBackup_(user, kind) {
  kind = kind || 'Otomatis';
  var stamp = Utilities.formatDate(now_(), APP.TZ, 'yyyy-MM-dd HHmm');
  var folder = backupFolder_();
  var id = 'BKP-' + Utilities.formatDate(now_(), APP.TZ, 'yyyyMMddHHmmss');
  var name = 'My AEI – BACKUP ' + stamp + ' (' + kind + ')';
  var rec = { backup_id: id, waktu: nowStr_(), jenis: kind, file_master_id: '', file_sistem_id: '', nama_file: name, dibuat_oleh: user ? user.email : 'system', status: 'Gagal' };
  try {
    SpreadsheetApp.flush();
    rec.file_master_id = DriveApp.getFileById(requireProp_(PROP.MASTER_ID)).makeCopy(name + ' – MASTER', folder).getId();
    rec.file_sistem_id = DriveApp.getFileById(requireProp_(PROP.SYSTEM_ID)).makeCopy(name + ' – SISTEM', folder).getId();
    rec.status = 'Berhasil';
  } catch (e) {
    rec.status = 'Gagal: ' + String(e.message).slice(0, 200);
    logError_('BACKUP', 'Backup gagal', e.message);
  }
  appendObj_(systemSs_(), 'BACKUPS', rec);
  activity_(rec.dibuat_oleh, 'BACKUP', { id: id, jenis: kind, status: rec.status });
  if (rec.status !== 'Berhasil') throw appError_('BACKUP', 'Backup gagal: ' + rec.status);
  return rec;
}

/** Hapus (pindah ke Trash) backup otomatis yang melewati masa retensi. */
function applyRetention_() {
  var days = Number(getSettings_().backup_retensi_hari) || SETTING_DEFAULTS.backup_retensi_hari;
  var cutoff = fmtDateTime_(new Date(now_().getTime() - days * 86400000));
  var ss = systemSs_();
  var removed = 0;
  readTable_(ss, 'BACKUPS').rows.forEach(function (r) {
    if (r.jenis !== 'Otomatis' || r.status !== 'Berhasil' || String(r.waktu) >= cutoff) return;
    [r.file_master_id, r.file_sistem_id].forEach(function (fid) {
      if (!fid) return;
      try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) { /* file sudah tidak ada */ }
    });
    r.status = 'Dihapus (retensi ' + days + ' hari)';
    updateObj_(ss, 'BACKUPS', r._row, r);
    removed++;
  });
  if (removed) activity_('system', 'BACKUP_RETENSI', removed + ' backup dihapus');
  return removed;
}

/** Handler trigger harian. */
function scheduledBackup() {
  try {
    runBackup_(null, 'Otomatis');
    applyRetention_();
  } catch (e) {
    logError_('BACKUP', 'Backup terjadwal gagal', e.message);
  }
}

function listBackups_(user) {
  requirePerm_(user, 'ADMIN', 'view');
  return listLog_('BACKUPS', null, 200);
}

/**
 * Restore seluruh tab master dari backup. Hanya ADMIN.
 * Pengaman: konfirmasi = ID backup, struktur backup harus cocok dengan data mapping,
 * dan backup "Pra-restore" dibuat otomatis sebelum data ditimpa.
 */
function restoreBackup_(user, backupId, confirmText) {
  if (user.role !== 'ADMIN') throw appError_('FORBIDDEN', 'Restore hanya bisa dilakukan Admin.');
  if (confirmText !== backupId) throw appError_('VALIDATION', 'Ketik ID backup persis untuk konfirmasi restore.');
  var b = readTable_(systemSs_(), 'BACKUPS').rows.filter(function (r) { return r.backup_id === backupId; })[0];
  if (!b || b.status !== 'Berhasil') throw appError_('NOT_FOUND', 'Backup ' + backupId + ' tidak ditemukan atau tidak valid.');
  var src = SpreadsheetApp.openById(b.file_master_id);
  var tabs = Object.keys(MASTER_SCHEMA);
  tabs.forEach(function (tab) {
    var sh = src.getSheetByName(tab);
    if (!sh || !headersEqual_(readHeaders_(sh, 1), MASTER_SCHEMA[tab])) {
      throw appError_('STRUCTURE', 'Backup tidak bisa dipakai: struktur tab ' + tab + ' di backup tidak sesuai data mapping saat ini.');
    }
  });
  var pre = runBackup_(user, 'Pra-restore');
  return withLock_(function () {
    var master = masterSs_();
    var summary = {};
    tabs.forEach(function (tab) {
      var from = src.getSheetByName(tab);
      var to = master.getSheetByName(tab);
      var width = MASTER_SCHEMA[tab].length;
      var beforeRows = Math.max(0, to.getLastRow() - 1);
      if (to.getLastRow() > 1) to.getRange(2, 1, to.getLastRow() - 1, Math.max(width, to.getLastColumn())).clearContent();
      var n = Math.max(0, from.getLastRow() - 1);
      if (n) to.getRange(2, 1, n, width).setValues(from.getRange(2, 1, n, width).getValues());
      summary[tab] = { sebelum: beforeRows, sesudah: n };
    });
    getSettings_._cache = null;
    audit_(user, 'MASTER (semua tab)', backupId, '', 'RESTORE dari ' + backupId + ' (backup pra-restore: ' + pre.backup_id + ')', { baris: 'lihat backup ' + pre.backup_id }, summary);
    activity_(user.email, 'RESTORE', { dari: backupId, pra_restore: pre.backup_id, ringkasan: summary });
    return { restored_from: backupId, pre_restore_backup: pre.backup_id, summary: summary };
  });
}
