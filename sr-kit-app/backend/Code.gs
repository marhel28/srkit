/**
 * ============================================================================
 * SR Kit (Stroke Rehabilitation Kit) - Backend API Router
 * Google Apps Script Web App REST API (RBAC: Perawat vs Pasien)
 * ============================================================================
 * Target Spreadsheet: 11gMbrT-6yk8JDL5aVMuRMCxqu7NflFZo9PDQzJX5m6o
 *
 * Panduan Deployment Google Apps Script:
 * 1. Buka https://docs.google.com/spreadsheets/d/11gMbrT-6yk8JDL5aVMuRMCxqu7NflFZo9PDQzJX5m6o/edit
 * 2. Klik menu "Extensions" (Ekstensi) > "Apps Script".
 * 3. Copy-paste isi file DatabaseUtils.gs dan Code.gs ke project Apps Script.
 * 4. (Opsional) Tambahkan Script Property "SRKIT_API_KEY" di Project Settings.
 * 5. Klik "Deploy" > "New deployment" > "Web app" (Execute as: Me, Who has access: Anyone).
 * 6. Salin Web App URL (/exec) ke pengaturan Frontend & Receiver ESP32.
 */

function checkApiKeyAuth(params) {
  var expectedKey = PropertiesService.getScriptProperties().getProperty('SRKIT_API_KEY');
  if (!expectedKey) {
    return true;
  }
  var supplied = params ? (params.apiKey || params.key || '') : '';
  return String(supplied) === String(expectedKey);
}

function normalizeUserRole(role) {
  return String(role || '').trim().toLowerCase() === 'pasien' ? 'Pasien' : 'Perawat';
}

function isPatientRole(role) {
  return normalizeUserRole(role) === 'Pasien';
}

function requireWebSession(params) {
  var token = params ? (params.sessionToken || '') : '';
  var sess = validateSessionToken(token);
  if (!sess) {
    return {
      ok: false,
      errorResponse: {
        success: false,
        authRequired: true,
        error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.'
      }
    };
  }
  return { ok: true, session: sess };
}

/**
 * Router terpadu untuk GET & POST dengan penegakan hak akses Perawat vs Pasien
 */
function dispatchApiAction(action, params) {
  if (action !== 'ping' && !checkApiKeyAuth(params)) {
    return {
      success: false,
      error: 'Unauthorized: API Key tidak valid atau belum disertakan.'
    };
  }

  switch (action) {
    case 'ping':
      return {
        success: true,
        message: 'SR Kit REST API is active and operational',
        timestamp: new Date().toISOString(),
        meta: getDatabaseMeta()
      };

    case 'init':
    case 'seed':
      if (params && params.sessionToken) {
        var initSess = validateSessionToken(params.sessionToken);
        if (initSess && isPatientRole(initSess.role)) {
          return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat menginisialisasi database.' };
        }
      }
      return initDatabase();

    case 'login':
      var identifier = params.identifier || params.email || '';
      var user = authenticateUser(identifier, params.password);
      if (user) {
        return { success: true, user: user, message: 'Login berhasil.' };
      }
      return { success: false, message: 'ID/Email atau kata sandi salah.' };

    case 'qrPatientLogin':
      var qrUser = authenticateQrPatient(params.patientId || params.p || '');
      if (qrUser) {
        return { success: true, user: qrUser, message: 'Akses QR pasien berhasil.' };
      }
      return { success: false, message: 'Pasien tidak ditemukan.' };

    case 'logout':
      invalidateSessionToken(params.sessionToken);
      return { success: true, message: 'Logout berhasil.' };

    // --- Endpoint Perangkat Hardware ESP32 Receiver (pakai SRKIT_API_KEY) ---
    case 'getPatientsLite':
      var liteList = getPatientsLite(params.limit || 12);
      return {
        success: true,
        data: liteList,
        total: liteList.length
      };

    case 'getDevices': {
      var authDev = requireWebSession(params);
      if (!authDev.ok) return authDev.errorResponse;
      if (isPatientRole(authDev.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat melihat daftar alat.' };
      }
      var devices = getAllDevices();
      return { success: true, data: devices, total: devices.length };
    }

    case 'assignDevicePatient': {
      var authAsg = requireWebSession(params);
      if (!authAsg.ok) return authAsg.errorResponse;
      if (isPatientRole(authAsg.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat mengatur pasien aktif pada alat.' };
      }
      var assignedDev = assignDevicePatient(params, authAsg.session.name);
      return {
        success: true,
        data: assignedDev,
        message: 'Penugasan alat diperbarui.'
      };
    }

    case 'getMqttConfig': {
      var authMq = requireWebSession(params);
      if (!authMq.ok) return authMq.errorResponse;
      return {
        success: true,
        data: getMqttConfigForSession(authMq.session)
      };
    }

    case 'getPatientSummary':
      var sumPid = String(params.patientId || 'PST-001').trim();
      return {
        success: true,
        data: getPatientDailySummary(sumPid, params.date || '', params.dayOffset || 0)
      };

    case 'pushSession':
      if (!params.patientId) {
        throw new Error('ID Pasien wajib disertakan.');
      }
      var hwLog = insertHardwareSession(params);
      return {
        success: true,
        duplicate: !!hwLog.duplicate,
        data: hwLog,
        message: hwLog.duplicate
          ? 'Sesi sudah tercatat sebelumnya (idempotent skip).'
          : 'Sesi latihan dari Station berhasil disimpan ke Google Sheets.'
      };

    case 'updateDeviceDuration':
      var durRes = updateDeviceDuration(params);
      return {
        success: true,
        data: durRes,
        message: 'Durasi latihan alat diperbarui.'
      };

    case 'updateMyTimer': {
      var authTm = requireWebSession(params);
      if (!authTm.ok) return authTm.errorResponse;
      var tmRes = updateMyTimer(params, authTm.session);
      return {
        success: true,
        data: tmRes,
        message: 'Durasi timer latihan disimpan (' + tmRes.defaultDurationMin + ' menit).'
      };
    }

    // --- Endpoint Portal Web (Wajib sessionToken + RBAC) ---
    case 'getPatients': {
      var auth = requireWebSession(params);
      if (!auth.ok) return auth.errorResponse;
      if (isPatientRole(auth.session.role)) {
        var ownPatient = auth.session.patientId ? getPatientById(auth.session.patientId) : null;
        var ownList = ownPatient ? [ownPatient] : [];
        return { success: true, data: ownList, total: ownList.length, scoped: true };
      }
      var patients = getAllPatients();
      return { success: true, data: patients, total: patients.length };
    }

    case 'getPatient': {
      var authP = requireWebSession(params);
      if (!authP.ok) return authP.errorResponse;
      var patientId = params.id;
      if (!patientId) {
        throw new Error('Parameter "id" pasien wajib disertakan.');
      }
      if (isPatientRole(authP.session.role) && String(patientId) !== String(authP.session.patientId)) {
        return { success: false, error: 'Akses ditolak: Akun pasien hanya dapat membuka datanya sendiri.' };
      }
      var patient = getPatientById(patientId);
      return { success: true, data: patient };
    }

    case 'getDailyLogs': {
      var authL = requireWebSession(params);
      if (!authL.ok) return authL.errorResponse;
      var targetPatientId = params.patientId;
      if (!targetPatientId) {
        throw new Error('Parameter "patientId" wajib disertakan.');
      }
      if (isPatientRole(authL.session.role) && String(targetPatientId) !== String(authL.session.patientId)) {
        return { success: false, error: 'Akses ditolak: Akun pasien hanya dapat melihat riwayat latihannya sendiri.' };
      }
      var logs = getDailyLogsByPatient(targetPatientId);
      return {
        success: true,
        patientId: targetPatientId,
        data: logs,
        total: logs.length
      };
    }

    case 'addPatient': {
      var authA = requireWebSession(params);
      if (!authA.ok) return authA.errorResponse;
      if (isPatientRole(authA.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat mendaftarkan pasien.' };
      }
      if (!params.name) {
        throw new Error('Nama pasien wajib diisi.');
      }
      var createdPatient = insertPatient(params);
      return {
        success: true,
        data: createdPatient,
        message: 'Pasien baru & akun akses pasien berhasil didaftarkan.'
      };
    }

    case 'updatePatient': {
      var authU = requireWebSession(params);
      if (!authU.ok) return authU.errorResponse;
      if (isPatientRole(authU.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat mengubah profil pasien.' };
      }
      if (!params.id) {
        throw new Error('Parameter "id" pasien wajib disertakan.');
      }
      var updatedPatient = updatePatient(params);
      return {
        success: true,
        data: updatedPatient,
        message: 'Profil pasien berhasil diperbarui.'
      };
    }

    case 'deletePatient': {
      var authDelP = requireWebSession(params);
      if (!authDelP.ok) return authDelP.errorResponse;
      if (isPatientRole(authDelP.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat menghapus pasien.' };
      }
      if (!params.id) {
        throw new Error('Parameter "id" pasien wajib disertakan.');
      }
      var deletedPatient = deletePatient(params.id);
      return {
        success: true,
        data: deletedPatient,
        message: 'Pasien ' + deletedPatient.id + ' berhasil dihapus.'
      };
    }

    case 'addDailyLog': {
      var authD = requireWebSession(params);
      if (!authD.ok) return authD.errorResponse;
      if (isPatientRole(authD.session.role)) {
        return { success: false, error: 'Akses ditolak: Rekap klinis hanya dapat ditambahkan oleh alat SR-KIT atau Perawat.' };
      }
      if (!params.patientId) {
        throw new Error('ID Pasien wajib disertakan.');
      }
      var createdLog = insertDailyLog(params);
      return {
        success: true,
        data: createdLog,
        message: 'Rekap latihan harian berhasil disimpan.'
      };
    }

    case 'getStaffUsers': {
      var authSU = requireWebSession(params);
      if (!authSU.ok) return authSU.errorResponse;
      if (isPatientRole(authSU.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat melihat daftar akun perawat.' };
      }
      var staffList = getStaffUsers();
      return { success: true, data: staffList, total: staffList.length };
    }

    case 'addStaffUser': {
      var authSA = requireWebSession(params);
      if (!authSA.ok) return authSA.errorResponse;
      if (isPatientRole(authSA.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat menambahkan akun perawat.' };
      }
      var newStaff = insertStaffUser(params);
      return {
        success: true,
        data: newStaff,
        message: 'Akun Perawat baru berhasil ditambahkan.'
      };
    }

    case 'resetStaffPassword': {
      var authSP = requireWebSession(params);
      if (!authSP.ok) return authSP.errorResponse;
      if (isPatientRole(authSP.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat mengubah kata sandi akun perawat.' };
      }
      var pwRes = updateStaffPassword(params.id, params.newPassword || params.password);
      return {
        success: true,
        data: pwRes,
        message: 'Kata sandi akun Perawat berhasil diperbarui.'
      };
    }

    case 'deleteStaffUser': {
      var authSD = requireWebSession(params);
      if (!authSD.ok) return authSD.errorResponse;
      if (isPatientRole(authSD.session.role)) {
        return { success: false, error: 'Akses ditolak: Hanya Perawat yang dapat menghapus akun perawat.' };
      }
      var delRes = deleteStaffUser(params.id, authSD.session.userId);
      return {
        success: true,
        data: delRes,
        message: 'Akun Perawat berhasil dihapus.'
      };
    }

    default:
      return {
        success: false,
        message: 'Aksi tidak dikenali: ' + action
      };
  }
}

function doGet(e) {
  try {
    var params = e ? (e.parameter || {}) : {};
    var action = params.action || 'ping';
    return createJsonResponse(dispatchApiAction(action, params));
  } catch (error) {
    return createJsonResponse({
      success: false,
      error: error.message || 'Terjadi kesalahan internal server.',
      stack: error.stack
    });
  }
}

function doPost(e) {
  try {
    var payload = {};
    if (e && e.postData && e.postData.contents) {
      try {
        payload = JSON.parse(e.postData.contents);
      } catch (parseErr) {
        payload = e.parameter || {};
      }
    } else if (e && e.parameter) {
      payload = e.parameter;
    }

    var action = payload.action || (e && e.parameter && e.parameter.action) || 'ping';
    return createJsonResponse(dispatchApiAction(action, payload));
  } catch (error) {
    return createJsonResponse({
      success: false,
      error: error.message || 'Terjadi kegagalan saat memproses permintaan POST.'
    });
  }
}

function createJsonResponse(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}
