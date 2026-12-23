/**
 * ============================================================================
 * SR Kit (Stroke Rehabilitation Kit) - Database Utilities
 * Google Apps Script Helper untuk CRUD ke Google Sheets
 * ============================================================================
 * Target Spreadsheet Default: 11gMbrT-6yk8JDL5aVMuRMCxqu7NflFZo9PDQzJX5m6o
 * Tabel:
 * 1. DailyLogs  : Riwayat latihan harian real dari alat SR-KIT & evaluasi
 * 2. Patients   : Data pasien rehabilitasi stroke (default 1 pasien aktif)
 * 3. Users      : Akun Perawat & Pasien (scope patientId)
 */

var DEFAULT_SPREADSHEET_ID = '11gMbrT-6yk8JDL5aVMuRMCxqu7NflFZo9PDQzJX5m6o';
var APP_TIMEZONE = 'Asia/Jakarta';
var SESSION_TTL_SECONDS = 21600; // 6 jam

var SHEET_NAMES = {
  USERS: 'Users',
  PATIENTS: 'Patients',
  DAILY_LOGS: 'DailyLogs',
  DEVICES: 'Devices'
};

/**
 * Mendapatkan instance Spreadsheet target.
 * Prioritas: Script Property 'SPREADSHEET_ID' -> DEFAULT_SPREADSHEET_ID -> ActiveSpreadsheet.
 */
function getDb() {
  var propId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  var targetId = propId || DEFAULT_SPREADSHEET_ID;
  if (targetId) {
    return SpreadsheetApp.openById(targetId);
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * Helper: Metadata ringkas Spreadsheet untuk endpoint ping & verifikasi koneksi
 */
function getDatabaseMeta() {
  var ss = getDb();
  if (!ss) return null;
  return {
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    timeZone: ss.getSpreadsheetTimeZone(),
    sheets: ss.getSheets().map(function(s) {
      return { name: s.getName(), sheetId: s.getSheetId(), rows: s.getLastRow() };
    })
  };
}

/**
 * Helper: Deteksi sesi otomatis (Pagi/Siang/Sore) berdasarkan jam WIB saat ini
 */
function getCurrentSessionWib() {
  var hour = Number(Utilities.formatDate(new Date(), APP_TIMEZONE, 'HH'));
  if (hour < 11) return 'Pagi';
  if (hour < 15) return 'Siang';
  return 'Sore';
}

function padZero(num, width) {
  var s = String(num);
  while (s.length < width) {
    s = '0' + s;
  }
  return s;
}

/**
 * Helper: Generate ID unik berbasis nilai angka terbesar pada kolom ID (aman jika baris dihapus)
 */
function getNextPrefixedId(sheet, prefix, baseOffset, minDigits) {
  var lastRow = sheet.getLastRow();
  var maxNum = baseOffset;
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      var raw = String(ids[i][0] || '').trim();
      if (raw.indexOf(prefix) === 0) {
        var parsed = parseInt(raw.substring(prefix.length), 10);
        if (!isNaN(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }
  }
  var nextVal = maxNum + 1;
  return prefix + (minDigits ? padZero(nextVal, minDigits) : String(nextVal));
}

/**
 * Helper: Normalisasi tanggal ke format string 'yyyy-MM-dd' WIB agar aman dari geser UTC
 */
function formatDateFieldWib(val) {
  if (!val) {
    return Utilities.formatDate(new Date(), APP_TIMEZONE, 'yyyy-MM-dd');
  }
  if (val instanceof Date) {
    return Utilities.formatDate(val, APP_TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s) && s.indexOf('T') === -1) {
    return s.substring(0, 10);
  }
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, APP_TIMEZONE, 'yyyy-MM-dd');
  }
  return s;
}

/**
 * Inisialisasi Database: Membuat Sheet dan Kolom Header secara otomatis jika kosong.
 * Default awal memakai 1 pasien real utama (tanpa data log dummy) siap menerima data alat SR-KIT.
 */
function initDatabase() {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getDb();
    if (!ss) {
      throw new Error('Spreadsheet tidak ditemukan. Pastikan ID Spreadsheet valid.');
    }

    try {
      if (ss.getSpreadsheetTimeZone() !== APP_TIMEZONE) {
        ss.setSpreadsheetTimeZone(APP_TIMEZONE);
      }
    } catch (tzErr) {
      // Abaikan bila izin edit metadata terbatas
    }

    var defaultSheet1 = ss.getSheetByName('Sheet1');
    if (defaultSheet1 && !ss.getSheetByName(SHEET_NAMES.DAILY_LOGS) && defaultSheet1.getLastRow() <= 1) {
      var firstRowVal = defaultSheet1.getLastRow() === 1 ? String(defaultSheet1.getRange(1, 1).getValue() || '').trim() : '';
      if (defaultSheet1.getLastRow() === 0 || firstRowVal === '') {
        defaultSheet1.setName(SHEET_NAMES.DAILY_LOGS);
      }
    }

    // 1. Inisialisasi Tabel DailyLogs (18 kolom: kompatibel A..I + metrik alat J..R)
    var logSheet = getOrCreateSheet(ss, SHEET_NAMES.DAILY_LOGS);
    var logHeaders = [
      'id', 'patientId', 'date', 'session', 'durationMinutes', 'romPercentage',
      'notes', 'recordedBy', 'createdAt',
      'peakRomDeg', 'complianceScore', 'fleksiReps', 'ekstensiReps',
      'abduksiReps', 'aduksiReps', 'rotasiReps', 'watchBattery', 'source'
    ];
    if (logSheet.getLastRow() === 0) {
      logSheet.appendRow(logHeaders);
      styleHeaderRow(logSheet);
    }

    // 2. Inisialisasi Tabel Patients (Default 1 pasien utama real)
    var patientSheet = getOrCreateSheet(ss, SHEET_NAMES.PATIENTS);
    if (patientSheet.getLastRow() === 0) {
      var patientHeaders = ['id', 'name', 'age', 'gender', 'strokeCategory', 'doctorInCharge', 'exerciseStatus', 'targetRom', 'createdAt'];
      patientSheet.appendRow(patientHeaders);
      styleHeaderRow(patientSheet);

      var nowPstIso = new Date().toISOString();
      var seedPatients = [
        ['PST-001', 'Pasien Uji SR-Kit 01', 58, 'Laki-laki', 'Sedang', 'dr. Farhan Malik, Sp.S', 'Aktif', 85, nowPstIso]
      ];
      patientSheet.getRange(2, 1, seedPatients.length, patientHeaders.length).setValues(seedPatients);
    }

    // 3. Inisialisasi Tabel Users (2 Role: Perawat + Pasien PST-001)
    var userSheet = getOrCreateSheet(ss, SHEET_NAMES.USERS);
    if (userSheet.getLastRow() === 0) {
      var userHeaders = ['id', 'name', 'email', 'password', 'role', 'avatar', 'createdAt', 'patientId'];
      userSheet.appendRow(userHeaders);
      styleHeaderRow(userSheet);

      var nowUsrIso = new Date().toISOString();
      var seedUsers = [
        ['USR-001', 'Ns. Siti Rahayu, S.Kep', 'perawat@srkit.med', 'perawat123', 'Perawat', '', nowUsrIso, ''],
        ['USR-002', 'Pasien Uji SR-Kit 01', 'pasien@srkit.med', '123456', 'Pasien', '', nowUsrIso, 'PST-001']
      ];
      userSheet.getRange(2, 1, seedUsers.length, userHeaders.length).setValues(seedUsers);
    }

    // 4. Inisialisasi Tabel Devices (Registri Alat Bersama Multi-Pasien)
    ensureDevicesSheet(ss);

    return {
      success: true,
      message: 'Database SR Kit terverifikasi pada Spreadsheet "' + ss.getName() + '".',
      meta: getDatabaseMeta()
    };
  } finally {
    lock.releaseLock();
  }
}

function getOrCreateSheet(spreadsheet, name) {
  var sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
  }
  return sheet;
}

function styleHeaderRow(sheet) {
  var headerRange = sheet.getRange(1, 1, 1, sheet.getLastColumn());
  headerRange.setBackground('#0F5C59');
  headerRange.setFontColor('#ffffff');
  headerRange.setFontWeight('bold');
  sheet.setFrozenRows(1);
}

/**
 * Helper: Mengonversi data Sheet menjadi Array of Objects dengan normalisasi Date WIB
 */
function sheetToObjects(sheetName) {
  var ss = getDb();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 2) return [];

  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  var rows = data.slice(1);

  return rows.map(function(row) {
    var obj = {};
    headers.forEach(function(header, idx) {
      var val = row[idx];
      if (val instanceof Date) {
        if (header === 'date') {
          val = Utilities.formatDate(val, APP_TIMEZONE, 'yyyy-MM-dd');
        } else {
          val = val.toISOString();
        }
      }
      obj[header] = val;
    });
    return obj;
  });
}

/**
 * ============================================================================
 * FUNGSI AUTH & SESSION TOKEN (RBAC 2 ROLE: PERAWAT VS PASIEN)
 * ============================================================================
 */

function createSessionToken(userObj) {
  var token = Utilities.getUuid().replace(/-/g, '');
  var cache = CacheService.getScriptCache();
  cache.put('srkit_sess_' + token, JSON.stringify({
    userId: String(userObj.id || ''),
    name: String(userObj.name || ''),
    role: String(userObj.role || ''),
    patientId: String(userObj.patientId || '')
  }), SESSION_TTL_SECONDS);
  return token;
}

function validateSessionToken(token) {
  if (!token) return null;
  var cache = CacheService.getScriptCache();
  var raw = cache.get('srkit_sess_' + String(token).trim());
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function authenticateQrPatient(patientId) {
  var pid = String(patientId || '').trim();
  if (!pid) return null;
  var patient = getPatientById(pid);
  if (!patient) return null;
  var userPayload = {
    id: 'QR-' + String(patient.id),
    name: String(patient.name || patient.id),
    email: '',
    role: 'Pasien',
    avatar: '',
    patientId: String(patient.id),
    qrAccess: true
  };
  userPayload.sessionToken = createSessionToken(userPayload);
  return userPayload;
}

function invalidateSessionToken(token) {
  if (!token) return;
  CacheService.getScriptCache().remove('srkit_sess_' + String(token).trim());
}

/**
 * Autentikasi user: mendukung login pakai email ATAU ID Pasien (mis. 'PST-001') + password/PIN.
 */
function authenticateUser(identifier, password) {
  var users = sheetToObjects(SHEET_NAMES.USERS);
  var normId = String(identifier || '').trim().toLowerCase();
  var suppliedPass = String(password || '');

  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    var emailMatch = String(u.email || '').trim().toLowerCase() === normId;
    var patientIdMatch = u.patientId && String(u.patientId).trim().toLowerCase() === normId;

    if ((emailMatch || patientIdMatch) && String(u.password || '') === suppliedPass) {
      var normRole = String(u.role || '').trim().toLowerCase() === 'pasien' ? 'Pasien' : 'Perawat';
      var userPayload = {
        id: String(u.id || ''),
        name: String(u.name || ''),
        email: String(u.email || ''),
        role: normRole,
        avatar: String(u.avatar || ''),
        patientId: String(u.patientId || '').trim()
      };
      userPayload.sessionToken = createSessionToken(userPayload);
      return userPayload;
    }
  }
  return null;
}

/**
 * ============================================================================
 * FUNGSI CRUD: AKUN PERAWAT (Sheet Users, non-Pasien)
 * ============================================================================
 */

function getStaffUsers() {
  var users = sheetToObjects(SHEET_NAMES.USERS);
  var result = [];
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (String(u.role || '').trim().toLowerCase() === 'pasien') continue;
    result.push({
      id: String(u.id || ''),
      name: String(u.name || ''),
      email: String(u.email || ''),
      role: 'Perawat',
      createdAt: String(u.createdAt || '')
    });
  }
  return result;
}

function insertStaffUser(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var name = String(payload.name || '').trim();
    var email = String(payload.email || '').trim().toLowerCase();
    var password = String(payload.password || '');
    var role = 'Perawat';

    if (!name) throw new Error('Nama lengkap perawat wajib diisi.');
    if (!email || email.indexOf('@') === -1 || email.indexOf('.') === -1) {
      throw new Error('Format email perawat tidak valid.');
    }
    if (password.length < 6) {
      throw new Error('Kata sandi minimal 6 karakter.');
    }

    var ss = getDb();
    var userSheet = getOrCreateSheet(ss, SHEET_NAMES.USERS);
    if (userSheet.getLastRow() === 0) {
      var headers = ['id', 'name', 'email', 'password', 'role', 'avatar', 'createdAt', 'patientId'];
      userSheet.appendRow(headers);
      styleHeaderRow(userSheet);
    }

    var existing = sheetToObjects(SHEET_NAMES.USERS);
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i].email || '').trim().toLowerCase() === email) {
        throw new Error('Email "' + email + '" sudah terdaftar.');
      }
    }

    var newId = getNextPrefixedId(userSheet, 'USR-', 0, 3);
    var nowIso = new Date().toISOString();
    userSheet.appendRow([newId, name, email, password, role, '', nowIso, '']);

    return {
      id: newId,
      name: name,
      email: email,
      role: role,
      createdAt: nowIso
    };
  } finally {
    lock.releaseLock();
  }
}

function updateStaffPassword(userId, newPassword) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var targetId = String(userId || '').trim();
    var pw = String(newPassword || '');
    if (!targetId) throw new Error('ID akun wajib disertakan.');
    if (pw.length < 6) throw new Error('Kata sandi baru minimal 6 karakter.');

    var sheet = getDb().getSheetByName(SHEET_NAMES.USERS);
    if (!sheet || sheet.getLastRow() < 2) throw new Error('Tabel Users belum tersedia.');

    var data = sheet.getDataRange().getValues();
    var headers = data[0];
    var idCol = headers.indexOf('id');
    var pwCol = headers.indexOf('password');
    var roleCol = headers.indexOf('role');
    if (idCol === -1 || pwCol === -1 || roleCol === -1) {
      throw new Error('Struktur kolom tabel Users tidak sesuai.');
    }

    for (var i = 1; i < data.length; i++) {
      if (String(data[i][idCol]).trim() === targetId) {
        if (String(data[i][roleCol] || '').trim().toLowerCase() === 'pasien') {
          throw new Error('Gunakan pengelolaan profil pasien untuk mengubah PIN pasien.');
        }
        sheet.getRange(i + 1, pwCol + 1).setValue("'" + pw);
        return { id: targetId, updated: true };
      }
    }
    throw new Error('Akun Perawat tidak ditemukan.');
  } finally {
    lock.releaseLock();
  }
}

function deleteStaffUser(userId, actorUserId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var targetId = String(userId || '').trim();
    if (!targetId) throw new Error('ID akun wajib disertakan.');
    if (actorUserId && targetId === String(actorUserId).trim()) {
      throw new Error('Tidak dapat menghapus akun yang sedang Anda gunakan.');
    }

    var sheet = getDb().getSheetByName(SHEET_NAMES.USERS);
    if (!sheet || sheet.getLastRow() < 2) throw new Error('Tabel Users belum tersedia.');

    var data = sheet.getDataRange().getValues();
    var headers = data[0];
    var idCol = headers.indexOf('id');
    var roleCol = headers.indexOf('role');
    var staffCount = 0;
    var targetRow = -1;

    for (var i = 1; i < data.length; i++) {
      var roleLower = String(data[i][roleCol] || '').trim().toLowerCase();
      if (roleLower !== 'pasien') {
        staffCount++;
        if (String(data[i][idCol]).trim() === targetId) {
          targetRow = i + 1;
        }
      }
    }

    if (targetRow === -1) {
      throw new Error('Akun Perawat tidak ditemukan.');
    }
    if (staffCount <= 1) {
      throw new Error('Minimal harus tersisa 1 akun Perawat.');
    }

    sheet.deleteRow(targetRow);
    return { id: targetId, deleted: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ============================================================================
 * FUNGSI CRUD: PATIENTS
 * ============================================================================
 */

function getAllPatients() {
  return sheetToObjects(SHEET_NAMES.PATIENTS).map(function(p) {
    p.defaultDurationMin = Math.min(60, Math.max(5, Number(p.defaultDurationMin) || 5));
    return p;
  });
}

function ensurePatientsDurationCol(sheet) {
  var lastCol = Math.max(1, sheet.getLastColumn());
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colIdx = headers.indexOf('defaultDurationMin');
  if (colIdx === -1) {
    colIdx = headers.length;
    sheet.getRange(1, colIdx + 1).setValue('defaultDurationMin');
    styleHeaderRow(sheet);
  }
  return colIdx + 1; // 1-indexed
}

function strokeCategoryToProfileNum(cat) {
  var s = String(cat || '').trim().toLowerCase();
  if (s.indexOf('berat') !== -1) return 0;
  if (s.indexOf('ringan') !== -1) return 2;
  return 1;
}

function ensureDevicesSheet(ss) {
  var targetSs = ss || getDb();
  var sheet = getOrCreateSheet(targetSs, SHEET_NAMES.DEVICES);
  if (sheet.getLastRow() === 0) {
    var headers = ['deviceId', 'label', 'assignedPatientId', 'assignedPatientName', 'defaultDurationMin', 'assignedBy', 'assignedAt', 'status'];
    sheet.appendRow(headers);
    styleHeaderRow(sheet);
    var defaultPid = 'PST-001';
    var defaultPname = 'Pasien Uji SR-Kit 01';
    var pList = sheetToObjects(SHEET_NAMES.PATIENTS);
    if (pList.length > 0) {
      defaultPid = String(pList[0].id || defaultPid);
      defaultPname = String(pList[0].name || defaultPname);
    }
    sheet.appendRow(['st-01', 'Station Rehab 01', defaultPid, defaultPname, 5, 'system', new Date().toISOString(), 'Aktif']);
  }
  return sheet;
}

function getAllDevices() {
  ensureDevicesSheet(getDb());
  return sheetToObjects(SHEET_NAMES.DEVICES);
}

function assignDevicePatient(params, actorName) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getDb();
    var sheet = ensureDevicesSheet(ss);
    var deviceId = String(params.deviceId || 'st-01').trim() || 'st-01';
    var patientId = String(params.patientId || '').trim();
    if (!patientId) throw new Error('ID pasien tujuan wajib disertakan.');
    var patient = getPatientById(patientId);
    if (!patient) throw new Error('Pasien ' + patientId + ' tidak ditemukan.');

    var durationMin = Math.min(60, Math.max(5, Number(params.defaultDurationMin) || 5));
    var nowIso = new Date().toISOString();
    var assignedBy = String(actorName || params.assignedBy || 'Perawat').trim();

    var data = sheet.getDataRange().getValues();
    var headers = data[0];
    var rowIdx = -1;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === deviceId) {
        rowIdx = i + 1;
        break;
      }
    }

    var rowValues = [
      deviceId,
      String(params.label || 'Station Rehab 01'),
      String(patient.id),
      String(patient.name),
      durationMin,
      assignedBy,
      nowIso,
      'Aktif'
    ];

    if (rowIdx === -1) {
      sheet.appendRow(rowValues);
    } else {
      sheet.getRange(rowIdx, 1, 1, Math.min(headers.length, rowValues.length)).setValues([rowValues.slice(0, headers.length)]);
    }

    return {
      deviceId: deviceId,
      label: rowValues[1],
      assignedPatientId: String(patient.id),
      assignedPatientName: String(patient.name),
      strokeCategory: String(patient.strokeCategory || 'Sedang'),
      strokeProfile: strokeCategoryToProfileNum(patient.strokeCategory),
      targetRom: Number(patient.targetRom) || 85,
      defaultDurationMin: durationMin,
      assignedBy: assignedBy,
      assignedAt: nowIso,
      status: 'Aktif'
    };
  } finally {
    lock.releaseLock();
  }
}

function updateDeviceDuration(params) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getDb();
    var sheet = ensureDevicesSheet(ss);
    var deviceId = String(params.deviceId || 'st-01').trim() || 'st-01';
    var durationMin = Math.min(60, Math.max(5, Number(params.defaultDurationMin || params.durationMin) || 5));
    var patientId = String(params.patientId || '').trim();

    var data = sheet.getDataRange().getValues();
    var headers = data[0];
    var durCol = headers.indexOf('defaultDurationMin');
    var rowIdx = -1;
    for (var i = 1; i < data.length; i++) {
      if (String(data[i][0]).trim() === deviceId) {
        rowIdx = i + 1;
        break;
      }
    }

    if (rowIdx === -1) {
      var pat = patientId ? getPatientById(patientId) : null;
      sheet.appendRow([
        deviceId,
        'Station Rehab 01',
        pat ? String(pat.id) : (patientId || 'PST-001'),
        pat ? String(pat.name) : (patientId || 'Pasien'),
        durationMin,
        'Station ' + deviceId,
        new Date().toISOString(),
        'Aktif'
      ]);
    } else if (durCol !== -1) {
      sheet.getRange(rowIdx, durCol + 1).setValue(durationMin);
    }

    if (patientId) {
      var pSheet = ss.getSheetByName(SHEET_NAMES.PATIENTS);
      if (pSheet && pSheet.getLastRow() >= 2) {
        var pDurCol = ensurePatientsDurationCol(pSheet);
        var pVals = pSheet.getRange(2, 1, pSheet.getLastRow() - 1, 1).getValues();
        for (var p = 0; p < pVals.length; p++) {
          if (String(pVals[p][0]).trim() === patientId) {
            pSheet.getRange(p + 2, pDurCol).setValue(durationMin);
            break;
          }
        }
      }
    }

    return {
      deviceId: deviceId,
      patientId: patientId,
      defaultDurationMin: durationMin,
      updated: true
    };
  } finally {
    lock.releaseLock();
  }
}

function updateMyTimer(params, session) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var roleLower = String((session && session.role) || '').trim().toLowerCase();
    var targetPatientId = (roleLower === 'pasien')
      ? String((session && session.patientId) || '').trim()
      : String(params.patientId || (session && session.patientId) || '').trim();
    if (!targetPatientId) {
      throw new Error('ID pasien tidak ditemukan untuk mengatur timer.');
    }

    var durationMin = Math.min(60, Math.max(5, Number(params.defaultDurationMin || params.durationMin) || 5));
    var ss = getDb();
    var pSheet = ss.getSheetByName(SHEET_NAMES.PATIENTS);
    if (!pSheet || pSheet.getLastRow() < 2) {
      throw new Error('Tabel Patients belum memiliki data.');
    }

    var pDurCol = ensurePatientsDurationCol(pSheet);
    var pIds = pSheet.getRange(2, 1, pSheet.getLastRow() - 1, 1).getValues();
    var matchedPatient = false;
    for (var i = 0; i < pIds.length; i++) {
      if (String(pIds[i][0]).trim() === targetPatientId) {
        pSheet.getRange(i + 2, pDurCol).setValue(durationMin);
        matchedPatient = true;
        break;
      }
    }
    if (!matchedPatient) {
      throw new Error('Pasien ' + targetPatientId + ' tidak ditemukan.');
    }

    // Ikut perbarui tabel Devices apabila pasien ini sedang aktif di Station
    var dSheet = ensureDevicesSheet(ss);
    var deviceUpdated = false;
    if (dSheet.getLastRow() >= 2) {
      var dData = dSheet.getDataRange().getValues();
      var dHeaders = dData[0];
      var pidCol = dHeaders.indexOf('assignedPatientId');
      var durCol = dHeaders.indexOf('defaultDurationMin');
      if (pidCol !== -1 && durCol !== -1) {
        for (var r = 1; r < dData.length; r++) {
          if (String(dData[r][pidCol]).trim() === targetPatientId) {
            dSheet.getRange(r + 1, durCol + 1).setValue(durationMin);
            deviceUpdated = true;
          }
        }
      }
    }

    return {
      patientId: targetPatientId,
      defaultDurationMin: durationMin,
      deviceUpdated: deviceUpdated,
      updated: true
    };
  } finally {
    lock.releaseLock();
  }
}

function getMqttConfigForSession(sess) {
  var props = PropertiesService.getScriptProperties();
  var deviceId = String(props.getProperty('SRKIT_DEVICE_ID') || 'st-01').trim();
  var wssUrl = String(props.getProperty('SRKIT_MQTT_WSS_URL') || 'wss://7bcf8b89d43c4f4882ffd843fa12e9aa.s1.eu.hivemq.cloud:8884/mqtt').trim();
  var isPatient = String((sess && sess.role) || '').trim().toLowerCase() === 'pasien';

  var rwUser = String(props.getProperty('SRKIT_MQTT_USER') || '').trim();
  var rwPass = String(props.getProperty('SRKIT_MQTT_PASS') || '').trim();
  var ready = Boolean(wssUrl && rwUser && rwPass);
  return {
    enabled: ready,
    needsSetup: !ready,
    canControl: !isPatient,
    canControlTimer: ready,
    wssUrl: wssUrl,
    username: rwUser,
    password: rwPass,
    deviceId: deviceId,
    topicPrefix: 'srkit/' + deviceId
  };
}

function getPatientsLite(limit) {
  var maxCount = Number(limit) || 12;
  var patients = getAllPatients();
  return patients.slice(0, maxCount).map(function(p) {
    return {
      id: String(p.id || ''),
      name: String(p.name || ''),
      targetRom: Number(p.targetRom) || 85,
      strokeCategory: String(p.strokeCategory || ''),
      strokeProfile: strokeCategoryToProfileNum(p.strokeCategory),
      defaultDurationMin: Math.min(60, Math.max(5, Number(p.defaultDurationMin) || 5))
    };
  });
}

function getPatientById(patientId) {
  var patients = sheetToObjects(SHEET_NAMES.PATIENTS);
  for (var i = 0; i < patients.length; i++) {
    if (String(patients[i].id) === String(patientId)) {
      return patients[i];
    }
  }
  return null;
}

function insertPatient(patientData) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getDb();
    var sheet = ss.getSheetByName(SHEET_NAMES.PATIENTS);
    if (!sheet) {
      initDatabase();
      sheet = ss.getSheetByName(SHEET_NAMES.PATIENTS);
    }

    var newId = getNextPrefixedId(sheet, 'PST-', 0, 3);
    var nowIso = new Date().toISOString();
    var row = [
      newId,
      patientData.name || 'Tanpa Nama',
      Number(patientData.age) || 0,
      patientData.gender || 'Laki-laki',
      patientData.strokeCategory || 'Ringan',
      patientData.doctorInCharge || 'dr. Farhan Malik, Sp.S',
      patientData.exerciseStatus || 'Aktif',
      Number(patientData.targetRom) || 85,
      nowIso
    ];

    sheet.appendRow(row);
    var defaultDurMin = Math.min(60, Math.max(5, Number(patientData.defaultDurationMin) || 5));
    sheet.getRange(sheet.getLastRow(), ensurePatientsDurationCol(sheet)).setValue(defaultDurMin);

    // Otomatis buatkan akun login role Pasien di tab Users untuk ID pasien baru
    var userSheet = ss.getSheetByName(SHEET_NAMES.USERS);
    var defaultPin = String(patientData.patientPin || '123456').trim() || '123456';
    var patientEmail = String(patientData.patientEmail || (newId.toLowerCase() + '@srkit.med')).trim();
    if (userSheet) {
      var newUsrId = getNextPrefixedId(userSheet, 'USR-', 0, 3);
      userSheet.appendRow([
        newUsrId,
        row[1],
        patientEmail,
        defaultPin,
        'Pasien',
        '',
        nowIso,
        newId
      ]);
    }

    return {
      id: newId,
      name: row[1],
      age: row[2],
      gender: row[3],
      strokeCategory: row[4],
      strokeProfile: strokeCategoryToProfileNum(row[4]),
      doctorInCharge: row[5],
      exerciseStatus: row[6],
      targetRom: row[7],
      defaultDurationMin: defaultDurMin,
      createdAt: row[8],
      patientEmail: patientEmail,
      patientPin: defaultPin
    };
  } finally {
    lock.releaseLock();
  }
}

function updatePatient(patientData) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getDb();
    var sheet = ss.getSheetByName(SHEET_NAMES.PATIENTS);
    if (!sheet || sheet.getLastRow() < 2) {
      throw new Error('Tabel Patients belum memiliki data.');
    }

    var targetId = String(patientData.id || '').trim();
    var values = sheet.getDataRange().getValues();
    var updated = null;

    for (var i = 1; i < values.length; i++) {
      if (String(values[i][0]).trim() === targetId) {
        var rowNum = i + 1;
        var name = patientData.name !== undefined ? String(patientData.name).trim() : String(values[i][1]);
        var age = patientData.age !== undefined ? Number(patientData.age) : Number(values[i][2]);
        var gender = patientData.gender !== undefined ? String(patientData.gender) : String(values[i][3]);
        var strokeCategory = patientData.strokeCategory !== undefined ? String(patientData.strokeCategory) : String(values[i][4]);
        var doctorInCharge = patientData.doctorInCharge !== undefined ? String(patientData.doctorInCharge) : String(values[i][5]);
        var exerciseStatus = patientData.exerciseStatus !== undefined ? String(patientData.exerciseStatus) : String(values[i][6]);
        var targetRom = patientData.targetRom !== undefined ? Number(patientData.targetRom) : Number(values[i][7]);
        var createdAt = values[i][8];

        var durColIdx = values[0].indexOf('defaultDurationMin');
        var existingDur = (durColIdx !== -1 && Number(values[i][durColIdx]))
          ? Math.min(60, Math.max(5, Number(values[i][durColIdx])))
          : 5;

        sheet.getRange(rowNum, 2, 1, 7).setValues([[name, age, gender, strokeCategory, doctorInCharge, exerciseStatus, targetRom]]);
        updated = {
          id: targetId,
          name: name,
          age: age,
          gender: gender,
          strokeCategory: strokeCategory,
          doctorInCharge: doctorInCharge,
          exerciseStatus: exerciseStatus,
          targetRom: targetRom,
          defaultDurationMin: existingDur,
          createdAt: createdAt
        };

        // Sinkronkan nama akun pasien di tab Users bila ada
        var userSheet = ss.getSheetByName(SHEET_NAMES.USERS);
        if (userSheet && userSheet.getLastRow() >= 2) {
          var uVals = userSheet.getDataRange().getValues();
          var uHeaders = uVals[0];
          var pidColIdx = uHeaders.indexOf('patientId');
          if (pidColIdx !== -1) {
            for (var u = 1; u < uVals.length; u++) {
              if (String(uVals[u][pidColIdx] || '').trim() === targetId) {
                userSheet.getRange(u + 1, 2).setValue(name);
              }
            }
          }
        }
        break;
      }
    }

    if (!updated) {
      throw new Error('Pasien ' + targetId + ' tidak ditemukan.');
    }
    return updated;
  } finally {
    lock.releaseLock();
  }
}

function deletePatient(patientId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var targetId = String(patientId || '').trim();
    if (!targetId) throw new Error('Parameter "id" pasien wajib disertakan.');

    var ss = getDb();
    var devSheet = ss.getSheetByName(SHEET_NAMES.DEVICES);
    if (devSheet && devSheet.getLastRow() >= 2) {
      var dVals = devSheet.getDataRange().getValues();
      var dHeaders = dVals[0];
      var dDevCol = dHeaders.indexOf('deviceId');
      var dPidCol = dHeaders.indexOf('assignedPatientId');
      if (dPidCol !== -1) {
        for (var d = 1; d < dVals.length; d++) {
          if (String(dVals[d][dPidCol] || '').trim() === targetId) {
            var devName = dDevCol !== -1 ? String(dVals[d][dDevCol] || 'st-01') : 'st-01';
            throw new Error('Pasien ' + targetId + ' sedang terpasang pada alat ' + devName + '. Ganti pasien aktif terlebih dahulu.');
          }
        }
      }
    }

    var pSheet = ss.getSheetByName(SHEET_NAMES.PATIENTS);
    if (!pSheet || pSheet.getLastRow() < 2) {
      throw new Error('Tabel Patients belum memiliki data.');
    }
    var pVals = pSheet.getDataRange().getValues();
    var pRow = -1;
    for (var i = 1; i < pVals.length; i++) {
      if (String(pVals[i][0] || '').trim() === targetId) {
        pRow = i + 1;
        break;
      }
    }
    if (pRow === -1) {
      throw new Error('Pasien ' + targetId + ' tidak ditemukan.');
    }
    pSheet.deleteRow(pRow);

    var deletedUsers = 0;
    var uSheet = ss.getSheetByName(SHEET_NAMES.USERS);
    if (uSheet && uSheet.getLastRow() >= 2) {
      var uVals = uSheet.getDataRange().getValues();
      var uHeaders = uVals[0];
      var uRoleCol = uHeaders.indexOf('role');
      var uPidCol = uHeaders.indexOf('patientId');
      if (uPidCol !== -1) {
        for (var u = uVals.length - 1; u >= 1; u--) {
          var isPatRow = uRoleCol === -1 || String(uVals[u][uRoleCol] || '').trim().toLowerCase() === 'pasien';
          if (isPatRow && String(uVals[u][uPidCol] || '').trim() === targetId) {
            uSheet.deleteRow(u + 1);
            deletedUsers++;
          }
        }
      }
    }

    var deletedLogs = 0;
    var lSheet = ss.getSheetByName(SHEET_NAMES.DAILY_LOGS);
    if (lSheet && lSheet.getLastRow() >= 2) {
      var lVals = lSheet.getDataRange().getValues();
      var lPidCol = lVals[0].indexOf('patientId');
      if (lPidCol !== -1) {
        for (var l = lVals.length - 1; l >= 1; l--) {
          if (String(lVals[l][lPidCol] || '').trim() === targetId) {
            lSheet.deleteRow(l + 1);
            deletedLogs++;
          }
        }
      }
    }

    return {
      id: targetId,
      deleted: true,
      deletedUsers: deletedUsers,
      deletedLogs: deletedLogs
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * ============================================================================
 * FUNGSI CRUD: DAILY LOGS, HARDWARE SESSION PUSH & RINGKASAN STATION
 * ============================================================================
 */

function getDailyLogsByPatient(patientId) {
  var allLogs = sheetToObjects(SHEET_NAMES.DAILY_LOGS);
  var patientLogs = allLogs.filter(function(log) {
    return String(log.patientId) === String(patientId);
  });

  patientLogs.sort(function(a, b) {
    var dCmp = String(a.date).localeCompare(String(b.date));
    if (dCmp !== 0) return dCmp;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });

  return patientLogs;
}

var DAILY_AXIS_TARGET = 10;

function resolveTargetDateWib(dateParam, dayOffsetParam) {
  var rawDate = String(dateParam || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return rawDate;
  }
  var offset = Number(dayOffsetParam);
  if (!isNaN(offset) && offset !== 0) {
    var base = new Date();
    base.setTime(base.getTime() + (Math.round(offset) * 86400000));
    return formatDateFieldWib(base);
  }
  return formatDateFieldWib(new Date());
}

function getPatientDailySummary(patientId, dateParam, dayOffsetParam) {
  var logs = getDailyLogsByPatient(patientId);
  var targetDateWib = resolveTargetDateWib(dateParam, dayOffsetParam);
  if (!logs.length) {
    return {
      patientId: String(patientId),
      totalSessions: 0,
      avgRomPct: 0,
      lastRomPct: 0,
      lastPeakRomDeg: 0,
      lastDurMin: 0,
      lastCompliancePct: 0,
      lastDate: '',
      lastSession: '',
      hasData: false,
      todayDate: targetDateWib,
      todayFleksi: 0,
      todayEkstensi: 0,
      todayAbduksi: 0,
      todayAduksi: 0,
      todayRotasi: 0,
      todayCompletedAxes: 0,
      todayFulfilled: false,
      viewSessionCount: 0,
      viewRomPct: 0,
      viewPeakRomDeg: 0,
      viewDurMin: 0
    };
  }

  var romSum = 0;
  var todayFleksi = 0;
  var todayEkstensi = 0;
  var todayAbduksi = 0;
  var todayAduksi = 0;
  var todayRotasi = 0;
  var viewSessionCount = 0;
  var viewRomSum = 0;
  var viewPeakRomDeg = 0;
  var viewDurMin = 0;

  for (var i = 0; i < logs.length; i++) {
    var entry = logs[i];
    var rPct = Number(entry.romPercentage) || 0;
    romSum += rPct;
    if (formatDateFieldWib(entry.date) === targetDateWib) {
      viewSessionCount++;
      viewRomSum += rPct;
      var pk = Number(entry.peakRomDeg) || 0;
      if (pk > viewPeakRomDeg) viewPeakRomDeg = pk;
      viewDurMin += Number(entry.durationMinutes) || 0;
      todayFleksi   += Number(entry.fleksiReps) || 0;
      todayEkstensi += Number(entry.ekstensiReps) || 0;
      todayAbduksi  += Number(entry.abduksiReps) || 0;
      todayAduksi   += Number(entry.aduksiReps) || 0;
      todayRotasi   += Number(entry.rotasiReps) || 0;
    }
  }

  var axes = [todayFleksi, todayEkstensi, todayAbduksi, todayAduksi, todayRotasi];
  var todayCompletedAxes = 0;
  for (var j = 0; j < axes.length; j++) {
    if (axes[j] >= DAILY_AXIS_TARGET) {
      todayCompletedAxes++;
    }
  }
  var todayFulfilled = (todayCompletedAxes === 5);

  var latest = logs[logs.length - 1];

  return {
    patientId: String(patientId),
    totalSessions: logs.length,
    avgRomPct: Math.round(romSum / logs.length),
    lastRomPct: Number(latest.romPercentage) || 0,
    lastPeakRomDeg: Number(latest.peakRomDeg) || 0,
    lastDurMin: Number(latest.durationMinutes) || 0,
    lastCompliancePct: (latest.complianceScore !== '' && latest.complianceScore !== undefined && latest.complianceScore !== null)
      ? Number(latest.complianceScore)
      : (Number(latest.romPercentage) || 0),
    lastDate: formatDateFieldWib(latest.date),
    lastSession: String(latest.session || ''),
    hasData: true,
    todayDate: targetDateWib,
    todayFleksi: todayFleksi,
    todayEkstensi: todayEkstensi,
    todayAbduksi: todayAbduksi,
    todayAduksi: todayAduksi,
    todayRotasi: todayRotasi,
    todayCompletedAxes: todayCompletedAxes,
    todayFulfilled: todayFulfilled,
    viewSessionCount: viewSessionCount,
    viewRomPct: viewSessionCount > 0 ? Math.round(viewRomSum / viewSessionCount) : 0,
    viewPeakRomDeg: viewPeakRomDeg,
    viewDurMin: viewDurMin
  };
}

function insertDailyLog(logData) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ss = getDb();
    var sheet = ss.getSheetByName(SHEET_NAMES.DAILY_LOGS);
    if (!sheet) {
      initDatabase();
      sheet = ss.getSheetByName(SHEET_NAMES.DAILY_LOGS);
    }

    var newId = getNextPrefixedId(sheet, 'LOG-', 1000, 0);
    var dateStr = formatDateFieldWib(logData.date);
    var sessionStr = logData.session || getCurrentSessionWib();
    var createdIso = new Date().toISOString();

    var peakDeg = logData.peakRomDeg !== undefined && logData.peakRomDeg !== '' ? Number(logData.peakRomDeg) : '';
    var compScore = logData.complianceScore !== undefined && logData.complianceScore !== '' ? Number(logData.complianceScore) : '';
    var fReps = logData.fleksiReps !== undefined && logData.fleksiReps !== '' ? Number(logData.fleksiReps) : '';
    var eReps = logData.ekstensiReps !== undefined && logData.ekstensiReps !== '' ? Number(logData.ekstensiReps) : '';
    var abReps = logData.abduksiReps !== undefined && logData.abduksiReps !== '' ? Number(logData.abduksiReps) : '';
    var adReps = logData.aduksiReps !== undefined && logData.aduksiReps !== '' ? Number(logData.aduksiReps) : '';
    var rReps = logData.rotasiReps !== undefined && logData.rotasiReps !== '' ? Number(logData.rotasiReps) : '';
    var bat = logData.watchBattery !== undefined && logData.watchBattery !== '' ? Number(logData.watchBattery) : '';
    var src = String(logData.source || 'Manual Medis');

    var row = [
      newId,
      String(logData.patientId),
      "'" + dateStr,
      sessionStr,
      Number(logData.durationMinutes) || 0,
      Number(logData.romPercentage) || 0,
      logData.notes || '',
      logData.recordedBy || 'Perawat',
      createdIso,
      peakDeg,
      compScore,
      fReps,
      eReps,
      abReps,
      adReps,
      rReps,
      bat,
      src
    ];

    sheet.appendRow(row);

    return {
      id: newId,
      patientId: row[1],
      date: dateStr,
      session: row[3],
      durationMinutes: row[4],
      romPercentage: row[5],
      notes: row[6],
      recordedBy: row[7],
      createdAt: createdIso,
      peakRomDeg: peakDeg,
      complianceScore: compScore,
      fleksiReps: fReps,
      ekstensiReps: eReps,
      abduksiReps: abReps,
      aduksiReps: adReps,
      rotasiReps: rReps,
      watchBattery: bat,
      source: src
    };
  } finally {
    lock.releaseLock();
  }
}

function findDuplicateHardwareTxId(clientTxId) {
  if (!clientTxId) return '';
  var cache = CacheService.getScriptCache();
  var cachedLogId = cache.get('srkit_tx_' + clientTxId);
  if (cachedLogId) return String(cachedLogId);

  try {
    var rawList = PropertiesService.getScriptProperties().getProperty('SRKIT_RECENT_TX_IDS');
    if (rawList) {
      var list = JSON.parse(rawList);
      for (var i = list.length - 1; i >= 0; i--) {
        if (list[i] && list[i].tx === clientTxId) {
          return String(list[i].id || '');
        }
      }
    }
  } catch (e) {
    // Ignore malformed properties cache
  }
  return '';
}

function recordHardwareTxId(clientTxId, logId) {
  if (!clientTxId || !logId) return;
  try {
    CacheService.getScriptCache().put('srkit_tx_' + clientTxId, String(logId), SESSION_TTL_SECONDS);
    var props = PropertiesService.getScriptProperties();
    var rawList = props.getProperty('SRKIT_RECENT_TX_IDS');
    var list = [];
    if (rawList) {
      try { list = JSON.parse(rawList); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) list = [];
    list.push({ tx: clientTxId, id: String(logId) });
    if (list.length > 50) {
      list = list.slice(list.length - 50);
    }
    props.setProperty('SRKIT_RECENT_TX_IDS', JSON.stringify(list));
  } catch (e) {
    // Non-fatal cache write failure
  }
}

/**
 * Mencatat ringkasan sesi real dari perangkat Station (Watch -> Receiver -> Station) dengan idempotensi clientTxId
 */
function insertHardwareSession(payload) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var patientId = String(payload.patientId || 'PST-001').trim();
    var clientTxId = String(payload.clientTxId || '').trim();
    if (clientTxId) {
      var existingId = findDuplicateHardwareTxId(clientTxId);
      if (existingId) {
        return {
          id: existingId,
          patientId: patientId,
          duplicate: true
        };
      }
    }

    var durationMin = Math.max(1, Number(payload.durationMinutes) || 1);
    var romPct = Math.min(100, Math.max(0, Number(payload.romPercentage) || 0));
    var peakRomDeg = Math.min(180, Math.max(0, Number(payload.peakRomDeg) || 0));
    var score = Math.min(100, Math.max(0, Number(payload.scorePct) || 0));

    var f = Number(payload.fleksi) || 0;
    var e = Number(payload.ekstensi) || 0;
    var ab = Number(payload.abduksi) || 0;
    var ad = Number(payload.aduksi) || 0;
    var r = Number(payload.rotasi) || 0;
    var bat = payload.battery !== undefined ? Number(payload.battery) : '';
    var batNote = bat !== '' ? (' | Bat:' + bat + '%') : '';
    var degNote = peakRomDeg > 0 ? (' | PeakROM:' + peakRomDeg + '°') : '';
    var strokeProfile = String(payload.strokeProfile || '').trim();
    var profileNote = strokeProfile ? (' | Profil:' + strokeProfile) : '';
    var targetDurMin = Number(payload.targetDurationMin) || 0;
    var targetDurNote = targetDurMin > 0 ? (' | Target:' + targetDurMin + 'm') : '';

    var autoNotes = payload.notes || (
      '[SR-KIT STATION] Fleksi:' + f +
      ' Ekstensi:' + e +
      ' Abduksi:' + ab +
      ' Aduksi:' + ad +
      ' Rotasi:' + r +
      degNote +
      profileNote +
      targetDurNote +
      ' | Kepatuhan:' + score + '%' + batNote
    );

    var created = insertDailyLog({
      patientId: patientId,
      date: payload.date || formatDateFieldWib(null),
      session: payload.session || getCurrentSessionWib(),
      durationMinutes: durationMin,
      romPercentage: romPct,
      notes: autoNotes,
      recordedBy: payload.recordedBy || 'SR-KIT Station (Alat)',
      peakRomDeg: peakRomDeg,
      complianceScore: score,
      fleksiReps: f,
      ekstensiReps: e,
      abduksiReps: ab,
      aduksiReps: ad,
      rotasiReps: r,
      watchBattery: bat,
      source: payload.source || 'SR-KIT Hardware'
    });

    if (clientTxId && created && created.id) {
      recordHardwareTxId(clientTxId, created.id);
    }
    return created;
  } finally {
    lock.releaseLock();
  }
}
