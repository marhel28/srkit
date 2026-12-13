/**
 * ============================================================================
 * SR Kit (Stroke Rehabilitation Kit) - Database Utilities
 * Google Apps Script Helper untuk CRUD ke Google Sheets
 * ============================================================================
 * Target Spreadsheet Default: 11gMbrT-6yk8JDL5aVMuRMCxqu7NflFZo9PDQzJX5m6o
 * Tabel:
 * 1. DailyLogs  : Riwayat latihan harian real dari alat SR-KIT & evaluasi
 * 2. Patients   : Data pasien rehabilitasi stroke (default 1 pasien aktif)
 * 3. Users      : Akun Tenaga Medis (Dokter/Perawat) & Pasien (scope patientId)
 */

var DEFAULT_SPREADSHEET_ID = '11gMbrT-6yk8JDL5aVMuRMCxqu7NflFZo9PDQzJX5m6o';
var APP_TIMEZONE = 'Asia/Jakarta';
var SESSION_TTL_SECONDS = 21600; // 6 jam

var SHEET_NAMES = {
  USERS: 'Users',
  PATIENTS: 'Patients',
  DAILY_LOGS: 'DailyLogs'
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

    // 3. Inisialisasi Tabel Users (Dokter/Perawat + Akun Pasien PST-001)
    var userSheet = getOrCreateSheet(ss, SHEET_NAMES.USERS);
    if (userSheet.getLastRow() === 0) {
      var userHeaders = ['id', 'name', 'email', 'password', 'role', 'avatar', 'createdAt', 'patientId'];
      userSheet.appendRow(userHeaders);
      styleHeaderRow(userSheet);

      var nowUsrIso = new Date().toISOString();
      var seedUsers = [
        ['USR-001', 'dr. Farhan Malik, Sp.S', 'dokter@srkit.med', 'dokter123', 'Dokter (Sp.S)', '', nowUsrIso, ''],
        ['USR-002', 'Ns. Siti Rahayu, S.Kep', 'perawat@srkit.med', 'perawat123', 'Perawat', '', nowUsrIso, ''],
        ['USR-003', 'Pasien Uji SR-Kit 01', 'pasien@srkit.med', '123456', 'Pasien', '', nowUsrIso, 'PST-001']
      ];
      userSheet.getRange(2, 1, seedUsers.length, userHeaders.length).setValues(seedUsers);
    }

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
 * FUNGSI AUTH & SESSION TOKEN (RBAC PERAWAT/DOKTER VS PASIEN)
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
      var userPayload = {
        id: String(u.id || ''),
        name: String(u.name || ''),
        email: String(u.email || ''),
        role: String(u.role || 'Perawat'),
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
 * FUNGSI CRUD: PATIENTS
 * ============================================================================
 */

function getAllPatients() {
  return sheetToObjects(SHEET_NAMES.PATIENTS);
}

function getPatientsLite(limit) {
  var maxCount = Number(limit) || 8;
  var patients = getAllPatients();
  return patients.slice(0, maxCount).map(function(p) {
    return {
      id: String(p.id || ''),
      name: String(p.name || ''),
      targetRom: Number(p.targetRom) || 85,
      strokeCategory: String(p.strokeCategory || '')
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
      doctorInCharge: row[5],
      exerciseStatus: row[6],
      targetRom: row[7],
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

function getPatientDailySummary(patientId) {
  var logs = getDailyLogsByPatient(patientId);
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
      hasData: false
    };
  }

  var romSum = 0;
  for (var i = 0; i < logs.length; i++) {
    romSum += Number(logs[i].romPercentage) || 0;
  }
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
    hasData: true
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
      logData.recordedBy || 'Tenaga Medis',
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

    var autoNotes = payload.notes || (
      '[SR-KIT STATION] Fleksi:' + f +
      ' Ekstensi:' + e +
      ' Abduksi:' + ab +
      ' Aduksi:' + ad +
      ' Rotasi:' + r +
      degNote +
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
