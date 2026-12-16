/**
 * Audit log (siapa, kapan, aksi, data sebelum & sesudah), riwayat aktivitas sistem, riwayat error.
 * Semua disimpan di spreadsheet SISTEM (bukan master) dan hanya ditambah (append-only) oleh aplikasi.
 */
function audit_(user, tab, id, kodeCabang, action, before, after) {
  appendObj_(systemSs_(), 'AUDIT_LOG', {
    waktu: nowStr_(),
    user: user ? user.email : 'system',
    tab: tab,
    id_baris: id || '',
    kode_cabang: kodeCabang || '',
    aksi: action,
    data_sebelum: before ? JSON.stringify(stripInternal_(before)) : '',
    data_sesudah: after ? JSON.stringify(stripInternal_(after)) : ''
  });
}

function activity_(userEmail, action, detail) {
  try {
    appendObj_(systemSs_(), 'ACTIVITY_LOG', {
      waktu: nowStr_(), user: userEmail || 'system', aksi: action,
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail || '')
    });
  } catch (e) {
    console.error('Gagal menulis activity log: ' + e.message);
  }
}

/**
 * Catat error. Jika masih ada error OPEN untuk sumber + jenis yang sama, baris itu
 * diperbarui (jumlah_kejadian +1) agar riwayat tidak dibanjiri duplikat.
 */
function logError_(sourceId, kind, message) {
  try {
    var ss = systemSs_();
    var t = readTable_(ss, 'ERROR_LOG');
    for (var i = t.rows.length - 1; i >= 0; i--) {
      var r = t.rows[i];
      if (r.source_id === sourceId && r.jenis === kind && r.status === 'Open') {
        r.waktu = nowStr_();
        r.pesan = String(message).slice(0, 1000);
        r.jumlah_kejadian = Number(r.jumlah_kejadian || 1) + 1;
        updateObj_(ss, 'ERROR_LOG', r._row, r);
        return r.error_id;
      }
    }
    var id = 'ERR-' + Utilities.formatDate(now_(), APP.TZ, 'yyyyMMddHHmmss') + '-' + Utilities.getUuid().slice(0, 4);
    appendObj_(ss, 'ERROR_LOG', {
      error_id: id, waktu: nowStr_(), source_id: sourceId, jenis: kind, pesan: String(message).slice(0, 1000),
      status: 'Open', jumlah_kejadian: 1, diselesaikan_oleh: '', diselesaikan_pada: '', catatan: ''
    });
    return id;
  } catch (e) {
    console.error('Gagal menulis error log: ' + e.message + ' | error asli: ' + message);
    return null;
  }
}

function resolveError_(user, errorId, note) {
  if (!note || String(note).trim().length < 5) throw appError_('VALIDATION', 'Catatan penyelesaian wajib diisi (min. 5 karakter).');
  return withLock_(function () {
    var ss = systemSs_();
    var t = readTable_(ss, 'ERROR_LOG');
    var r = t.rows.filter(function (x) { return x.error_id === errorId; })[0];
    if (!r) throw appError_('NOT_FOUND', 'Error ' + errorId + ' tidak ditemukan.');
    if (r.status !== 'Open') throw appError_('VALIDATION', 'Error ini sudah ditandai selesai.');
    var before = JSON.parse(JSON.stringify(r));
    r.status = 'Selesai';
    r.diselesaikan_oleh = user.email;
    r.diselesaikan_pada = nowStr_();
    r.catatan = String(note).trim().slice(0, 1000);
    updateObj_(ss, 'ERROR_LOG', r._row, r);
    audit_(user, 'ERROR_LOG', errorId, '', 'RESOLVE_ERROR', before, r);
    activity_(user.email, 'TANDAI_ERROR_SELESAI', errorId);
    return stripInternal_(r);
  });
}

function listLog_(tab, filter, limit) {
  var t = readTable_(systemSs_(), tab);
  var rows = t.rows;
  if (filter) rows = rows.filter(filter);
  rows = rows.slice(-(limit || 500)).reverse();
  return rows.map(stripInternal_);
}
