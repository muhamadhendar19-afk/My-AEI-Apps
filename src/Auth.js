/**
 * Autentikasi: email terdaftar (tab USERS) + password.
 * Password di-hash PBKDF2-HMAC-SHA256 (salt acak per user + pepper di Script Properties).
 * Sesi disimpan server-side (CacheService) dan kedaluwarsa otomatis jika tidak aktif.
 */
function bytesOf_(s) {
  return Utilities.newBlob(String(s)).getBytes();
}

function pbkdf2_(password, saltB64, iterations) {
  var key = bytesOf_(password + (prop_(PROP.PEPPER) || ''));
  var salt = Utilities.base64Decode(saltB64);
  var u = Utilities.computeHmacSha256Signature(salt.concat([0, 0, 0, 1]), key);
  var t = u.slice();
  for (var i = 1; i < iterations; i++) {
    u = Utilities.computeHmacSha256Signature(u, key);
    for (var j = 0; j < t.length; j++) t[j] = t[j] ^ u[j];
  }
  return Utilities.base64Encode(t);
}

function newSalt_() {
  var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var b = [];
  for (var k = 0; k + 1 < hex.length; k += 2) { var v = parseInt(hex.substr(k, 2), 16); b.push(v > 127 ? v - 256 : v); }
  return Utilities.base64Encode(b);
}

function safeEqual_(a, b) {
  a = String(a); b = String(b);
  var diff = a.length ^ b.length;
  for (var i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function validatePasswordPolicy_(pw, email) {
  pw = String(pw || '');
  if (pw.length < APP.MIN_PASSWORD_LEN) throw appError_('VALIDATION', 'Password minimal ' + APP.MIN_PASSWORD_LEN + ' karakter.');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) throw appError_('VALIDATION', 'Password harus berisi huruf dan angka.');
  if (email && pw.toLowerCase().indexOf(String(email).split('@')[0].toLowerCase()) >= 0) {
    throw appError_('VALIDATION', 'Password tidak boleh mengandung nama email.');
  }
}

function generateTempPassword_() {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz';
  var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var raw = [];
  for (var k = 0; k + 1 < hex.length; k += 2) raw.push(parseInt(hex.substr(k, 2), 16));
  var out = '';
  for (var i = 0; i < 10; i++) out += chars.charAt(raw[i] % chars.length);
  return out + (raw[16] % 10) + (raw[17] % 10) + (raw[18] % 10);
}

/** Ambil user dari tab USERS (master). */
function findUser_(email) {
  email = String(email || '').trim().toLowerCase();
  if (!email) return null;
  var t = readTable_(masterSs_(), 'USERS');
  var r = t.rows.filter(function (x) { return String(x.email).trim().toLowerCase() === email; })[0];
  if (!r) return null;
  return {
    user_id: r.user_id, nama: r.nama, email: email, role: String(r.role).trim().toUpperCase(),
    wilayah: String(r.wilayah || '').trim(),
    kode_cabang: String(r.kode_cabang || '').split(',').map(function (s) { return s.trim().toUpperCase(); }).filter(String),
    status: r.status
  };
}

function findAuth_(email) {
  var t = readTable_(systemSs_(), 'AUTH');
  return t.rows.filter(function (x) { return String(x.email).toLowerCase() === email; })[0] || null;
}

/** Set / reset password (dipakai Admin & ganti password). */
function setPassword_(email, password, mustChange) {
  email = String(email).toLowerCase();
  var salt = newSalt_();
  var rec = {
    email: email, password_hash: pbkdf2_(password, salt, APP.PBKDF2_ITERATIONS), salt: salt,
    iterasi: APP.PBKDF2_ITERATIONS, gagal_login: 0, terkunci_sampai: '',
    wajib_ganti_password: !!mustChange, password_diubah_pada: nowStr_()
  };
  var existing = findAuth_(email);
  if (existing) updateObj_(systemSs_(), 'AUTH', existing._row, rec);
  else appendObj_(systemSs_(), 'AUTH', rec);
}

var LOGIN_FAIL_MSG_ = 'Email atau password salah.';

function login_(email, password) {
  email = String(email || '').trim().toLowerCase();
  if (!email || !password) throw appError_('AUTH', 'Email dan password wajib diisi.');
  return withLock_(function () {
    var user = findUser_(email);
    var auth = user ? findAuth_(email) : null;
    if (!user || !auth) {
      activity_(email, 'LOGIN_GAGAL', 'Email tidak terdaftar / belum punya password');
      throw appError_('AUTH', LOGIN_FAIL_MSG_);
    }
    if (String(user.status) !== 'Aktif') {
      activity_(email, 'LOGIN_GAGAL', 'Akun nonaktif');
      throw appError_('AUTH', 'Akun Anda tidak aktif. Hubungi Admin.');
    }
    if (auth.terkunci_sampai && String(auth.terkunci_sampai) > nowStr_()) {
      activity_(email, 'LOGIN_GAGAL', 'Akun terkunci');
      throw appError_('AUTH', 'Akun terkunci sementara karena terlalu banyak percobaan gagal. Coba lagi setelah ' +
        auth.terkunci_sampai + ' WIB atau hubungi Admin.');
    }
    var ok = safeEqual_(pbkdf2_(password, auth.salt, Number(auth.iterasi) || APP.PBKDF2_ITERATIONS), auth.password_hash);
    if (!ok) {
      auth.gagal_login = Number(auth.gagal_login || 0) + 1;
      if (auth.gagal_login >= APP.MAX_LOGIN_FAIL) {
        auth.terkunci_sampai = fmtDateTime_(new Date(now_().getTime() + APP.LOCK_MINUTES * 60000));
        auth.gagal_login = 0;
      }
      updateObj_(systemSs_(), 'AUTH', auth._row, auth);
      activity_(email, 'LOGIN_GAGAL', 'Password salah');
      throw appError_('AUTH', LOGIN_FAIL_MSG_);
    }
    auth.gagal_login = 0;
    auth.terkunci_sampai = '';
    updateObj_(systemSs_(), 'AUTH', auth._row, auth);

    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    var t = now_().getTime();
    putSession_(token, { email: email, created: t, last: t });
    activity_(email, 'LOGIN', 'Login berhasil');
    return { token: token, user: publicUser_(user), mustChangePassword: auth.wajib_ganti_password === true || auth.wajib_ganti_password === 'TRUE' };
  });
}

function idleMinutes_() {
  return Number(getSettings_().sesi_idle_menit) || SETTING_DEFAULTS.sesi_idle_menit;
}

function putSession_(token, sess) {
  var ttl = Math.min(21600, Math.max(60, idleMinutes_() * 60));
  CacheService.getScriptCache().put('sess_' + token, JSON.stringify(sess), ttl);
}

/** Validasi token pada SETIAP panggilan API. Mengembalikan user terbaru dari tab USERS. */
function authenticate_(token) {
  if (!token || !/^[a-f0-9]{64}$/.test(String(token))) throw appError_('SESSION', 'Sesi tidak valid. Silakan login kembali.');
  var cache = CacheService.getScriptCache();
  var raw = cache.get('sess_' + token);
  if (!raw) throw appError_('SESSION', 'Sesi berakhir karena tidak aktif. Silakan login kembali.');
  var sess = JSON.parse(raw);
  var t = now_().getTime();
  if (t - sess.last > idleMinutes_() * 60000 || t - sess.created > APP.SESSION_MAX_HOURS * 3600000) {
    cache.remove('sess_' + token);
    throw appError_('SESSION', 'Sesi berakhir. Silakan login kembali.');
  }
  var user = findUser_(sess.email);
  if (!user || String(user.status) !== 'Aktif' || !ROLES[user.role]) {
    cache.remove('sess_' + token);
    throw appError_('SESSION', 'Akun tidak aktif atau role tidak valid. Hubungi Admin.');
  }
  sess.last = t;
  putSession_(token, sess);
  user._token = token;
  return user;
}

function logout_(token) {
  var raw = CacheService.getScriptCache().get('sess_' + token);
  CacheService.getScriptCache().remove('sess_' + token);
  if (raw) activity_(JSON.parse(raw).email, 'LOGOUT', '');
}

function changePassword_(user, oldPw, newPw) {
  validatePasswordPolicy_(newPw, user.email);
  if (oldPw === newPw) throw appError_('VALIDATION', 'Password baru harus berbeda dari password lama.');
  return withLock_(function () {
    var auth = findAuth_(user.email);
    if (!auth || !safeEqual_(pbkdf2_(oldPw, auth.salt, Number(auth.iterasi) || APP.PBKDF2_ITERATIONS), auth.password_hash)) {
      throw appError_('AUTH', 'Password lama salah.');
    }
    setPassword_(user.email, newPw, false);
    activity_(user.email, 'GANTI_PASSWORD', '');
    return true;
  });
}

function mustChangePassword_(email) {
  var a = findAuth_(email);
  return !!a && (a.wajib_ganti_password === true || a.wajib_ganti_password === 'TRUE');
}

function publicUser_(u) {
  return { nama: u.nama, email: u.email, role: u.role, wilayah: u.wilayah, kode_cabang: u.kode_cabang };
}
