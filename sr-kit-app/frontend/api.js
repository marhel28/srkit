// Frontend API client for Google Apps Script and local fallback demo storage.

const TARGET_SPREADSHEET_ID = '11gMbrT-6yk8JDL5aVMuRMCxqu7NflFZo9PDQzJX5m6o';
const SCHEMA_VERSION = '2026-12-13-live-v3';

function getTodayWibDateStr() {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => { if (p.type !== 'literal') map[p.type] = p.value; });
    if (map.year && map.month && map.day) return `${map.year}-${map.month}-${map.day}`;
  } catch (e) {
    // Fallback offset +7 jam
  }
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

const STORAGE_KEYS = {
  SCHEMA: 'srkit_schema_version',
  GAS_URL: 'srkit_gas_api_url',
  API_KEY: 'srkit_gas_api_key',
  MODE: 'srkit_api_mode',
  PATIENTS: 'srkit_mock_patients',
  LOGS: 'srkit_mock_logs',
  USER: 'srkit_current_user',
  DEMO_PASSWORDS: 'srkit_mock_patient_auth',
  DEMO_STAFF: 'srkit_mock_staff_users'
};

// Single default patient matching single hardware station setup
const DEFAULT_PATIENTS = [
  {
    id: 'PST-001',
    name: 'Pasien Uji SR-Kit 01',
    age: 58,
    gender: 'Laki-laki',
    strokeCategory: 'Sedang',
    doctorInCharge: 'dr. Farhan Malik, Sp.S',
    exerciseStatus: 'Aktif',
    targetRom: 85,
    createdAt: '2026-12-13T02:00:00+07:00'
  }
];

// Empty initial log list populated by Watch/Station sessions
const DEFAULT_LOGS = [];

const DEMO_USERS = [
  {
    id: 'USR-001',
    name: 'Ns. Siti Rahayu, S.Kep',
    email: 'perawat@srkit.med',
    password: 'perawat123',
    role: 'Perawat',
    patientId: '',
    avatar: ''
  },
  {
    id: 'USR-002',
    name: 'Pasien Uji SR-Kit 01',
    email: 'pasien@srkit.med',
    password: '123456',
    role: 'Pasien',
    patientId: 'PST-001',
    avatar: ''
  }
];

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function initLocalStorageMock() {
  const prevVersion = localStorage.getItem(STORAGE_KEYS.SCHEMA);
  if (prevVersion !== SCHEMA_VERSION) {
    localStorage.setItem(STORAGE_KEYS.PATIENTS, JSON.stringify(DEFAULT_PATIENTS));
    localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(DEFAULT_LOGS));
    localStorage.removeItem(STORAGE_KEYS.USER);
    localStorage.removeItem(STORAGE_KEYS.DEMO_PASSWORDS);
    localStorage.removeItem(STORAGE_KEYS.MODE);
    localStorage.setItem(STORAGE_KEYS.SCHEMA, SCHEMA_VERSION);
    return;
  }
  if (!localStorage.getItem(STORAGE_KEYS.PATIENTS)) {
    localStorage.setItem(STORAGE_KEYS.PATIENTS, JSON.stringify(DEFAULT_PATIENTS));
  }
  if (!localStorage.getItem(STORAGE_KEYS.LOGS)) {
    localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(DEFAULT_LOGS));
  }
}

initLocalStorageMock();

const DEFAULT_GAS_URL = 'https://script.google.com/macros/s/AKfycbz5pY6SBN3U5mC7FKn6RuCRhm7acqCMsBdXArAUzsD7L4THL7i1psj1qzNxn8eR4_-F1g/exec';
const DEFAULT_API_KEY = '';

function isPatientRoleStr(role) {
  return String(role || '').trim().toLowerCase() === 'pasien';
}

const api = {
  getTargetSpreadsheetUrl() {
    return `https://docs.google.com/spreadsheets/d/${TARGET_SPREADSHEET_ID}/edit?gid=0#gid=0`;
  },

  getEndpointUrl() {
    const saved = localStorage.getItem(STORAGE_KEYS.GAS_URL);
    if (saved !== null && saved !== undefined && saved !== '') {
      return saved;
    }
    return DEFAULT_GAS_URL;
  },

  getApiKey() {
    const saved = localStorage.getItem(STORAGE_KEYS.API_KEY);
    if (saved !== null && saved !== undefined && saved !== '') {
      return saved;
    }
    return DEFAULT_API_KEY;
  },

  setEndpointUrl(url, apiKey = null) {
    if (url && url.trim()) {
      localStorage.setItem(STORAGE_KEYS.GAS_URL, url.trim());
      localStorage.setItem(STORAGE_KEYS.MODE, 'live');
    } else {
      localStorage.removeItem(STORAGE_KEYS.GAS_URL);
      localStorage.setItem(STORAGE_KEYS.MODE, 'mock');
    }
    if (apiKey !== null && apiKey !== undefined) {
      if (String(apiKey).trim()) {
        localStorage.setItem(STORAGE_KEYS.API_KEY, String(apiKey).trim());
      } else {
        localStorage.removeItem(STORAGE_KEYS.API_KEY);
      }
    }
  },

  isLiveMode() {
    return !!this.getEndpointUrl() && localStorage.getItem(STORAGE_KEYS.MODE) !== 'mock';
  },

  async request(action, method = 'GET', data = null) {
    const endpoint = this.getEndpointUrl();
    if (!endpoint || !this.isLiveMode()) {
      return null;
    }

    const apiKey = this.getApiKey();
    const user = this.getCurrentUser();
    const payload = { ...(data || {}) };
    if (apiKey) payload.apiKey = apiKey;
    if (user && user.sessionToken && !payload.sessionToken) {
      payload.sessionToken = user.sessionToken;
    }

    try {
      if (String(method).toUpperCase() === 'POST') {
        const response = await fetch(endpoint, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action, ...payload })
        });
        return await response.json();
      }

      const query = new URLSearchParams({ action, ...payload }).toString();
      const url = `${endpoint}?${query}`;
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'follow'
      });
      return await response.json();
    } catch (err) {
      console.warn('[SR-KIT API] Request live gagal:', err);
      return null;
    }
  },

  async login(identifier, password) {
    const normId = String(identifier || '').trim();
    if (this.isLiveMode()) {
      const res = await this.request('login', 'POST', { identifier: normId, email: normId, password });
      if (res && res.success && res.user) {
        localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(res.user));
        return { success: true, user: res.user, isLive: true };
      }
      return {
        success: false,
        message: (res && (res.message || res.error)) || 'Tidak dapat terhubung ke layanan portal. Periksa koneksi internet Anda.'
      };
    }

    const extraAuth = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_PASSWORDS), []);
    const customStaff = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_STAFF), []);
    const allUsers = customStaff.length ? [...customStaff, ...extraAuth] : [...DEMO_USERS, ...extraAuth];
    const lowId = normId.toLowerCase();

    const user = allUsers.find(u =>
      ((u.email && u.email.toLowerCase() === lowId) ||
       (u.patientId && u.patientId.toLowerCase() === lowId)) &&
      String(u.password) === String(password)
    );

    if (user) {
      const sanitizedUser = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        patientId: user.patientId || '',
        avatar: user.avatar,
        sessionToken: 'demo-' + Date.now()
      };
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(sanitizedUser));
      return { success: true, user: sanitizedUser, isMock: true };
    }

    return {
      success: false,
      message: 'ID Pasien / Email atau kata sandi tidak sesuai.'
    };
  },

  async qrLogin(patientId) {
    const pid = String(patientId || '').trim();
    if (!pid) return { success: false, message: 'ID Pasien pada QR tidak valid.' };

    if (this.isLiveMode()) {
      const res = await this.request('qrPatientLogin', 'POST', { patientId: pid });
      if (res && res.success && res.user) {
        localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(res.user));
        return { success: true, user: res.user, isLive: true };
      }
      const rawErr = (res && (res.message || res.error)) || '';
      if (/aksi tidak dikenali|unknown action/i.test(rawErr)) {
        return {
          success: false,
          needsDeploy: true,
          message: 'Akses langsung QR menunggu pembaruan layanan oleh administrator. Sementara silakan masuk memakai ID Pasien dan PIN.'
        };
      }
      return {
        success: false,
        message: rawErr || `Pasien ${pid} tidak ditemukan.`
      };
    }

    const pts = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    const matched = pts.find(p => String(p.id).toLowerCase() === pid.toLowerCase());
    if (!matched) return { success: false, message: `Pasien ${pid} tidak ditemukan.` };
    const qrUser = {
      id: 'QR-' + matched.id,
      name: matched.name,
      email: '',
      role: 'Pasien',
      patientId: matched.id,
      qrAccess: true,
      sessionToken: 'demo-qr-' + Date.now()
    };
    localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(qrUser));
    return { success: true, user: qrUser, isMock: true };
  },

  getCurrentUser() {
    const saved = localStorage.getItem(STORAGE_KEYS.USER);
    return safeJsonParse(saved, null);
  },

  async logout() {
    const user = this.getCurrentUser();
    if (this.isLiveMode() && user && user.sessionToken) {
      await this.request('logout', 'POST', { sessionToken: user.sessionToken });
    }
    localStorage.removeItem(STORAGE_KEYS.USER);
  },

  async getPatients() {
    const user = this.getCurrentUser();
    if (this.isLiveMode()) {
      const res = await this.request('getPatients', 'GET');
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi habis');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && Array.isArray(res.data)) {
        return res.data;
      }
      throw new Error((res && res.error) || 'Gagal memuat daftar pasien. Silakan coba lagi.');
    }

    const list = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    if (user && isPatientRoleStr(user.role)) {
      return list.filter(p => String(p.id) === String(user.patientId));
    }
    return list;
  },

  async addPatient(patientData) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akun pasien tidak diizinkan mendaftarkan pasien.');
    }

    if (this.isLiveMode()) {
      const res = await this.request('addPatient', 'POST', patientData);
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && res.data) {
        return res.data;
      }
      throw new Error((res && (res.error || res.message)) || 'Gagal mendaftarkan pasien.');
    }

    const list = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    let maxNum = 0;
    list.forEach(p => {
      const m = String(p.id || '').match(/^PST-(\d+)$/);
      if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10));
    });
    const nextId = `PST-${String(maxNum + 1).padStart(3, '0')}`;
    const newPatient = {
      id: nextId,
      name: patientData.name,
      age: Number(patientData.age),
      gender: patientData.gender || 'Laki-laki',
      strokeCategory: patientData.strokeCategory || 'Sedang',
      doctorInCharge: patientData.doctorInCharge || 'dr. Farhan Malik, Sp.S',
      exerciseStatus: patientData.exerciseStatus || 'Aktif',
      targetRom: Number(patientData.targetRom) || 85,
      defaultDurationMin: Math.min(60, Math.max(5, Number(patientData.defaultDurationMin) || 5)),
      createdAt: new Date().toISOString()
    };

    list.push(newPatient);
    localStorage.setItem(STORAGE_KEYS.PATIENTS, JSON.stringify(list));

    const extraAuth = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_PASSWORDS), []);
    extraAuth.push({
      id: 'USR-' + String(100 + list.length),
      name: newPatient.name,
      email: nextId.toLowerCase() + '@srkit.med',
      password: String(patientData.patientPin || '123456'),
      role: 'Pasien',
      patientId: nextId,
      avatar: ''
    });
    localStorage.setItem(STORAGE_KEYS.DEMO_PASSWORDS, JSON.stringify(extraAuth));

    return {
      ...newPatient,
      patientEmail: nextId.toLowerCase() + '@srkit.med',
      patientPin: String(patientData.patientPin || '123456')
    };
  },

  async updatePatient(patientData) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akun pasien tidak diizinkan mengubah profil pasien.');
    }

    if (this.isLiveMode()) {
      const res = await this.request('updatePatient', 'POST', patientData);
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && res.data) {
        return res.data;
      }
      throw new Error((res && (res.error || res.message)) || 'Gagal memperbarui data pasien.');
    }

    const list = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    const idx = list.findIndex(p => String(p.id) === String(patientData.id));
    if (idx === -1) throw new Error('Pasien tidak ditemukan.');

    list[idx] = {
      ...list[idx],
      name: String(patientData.name || list[idx].name).trim(),
      age: Number(patientData.age) || list[idx].age,
      gender: patientData.gender || list[idx].gender,
      strokeCategory: patientData.strokeCategory || list[idx].strokeCategory,
      doctorInCharge: patientData.doctorInCharge || list[idx].doctorInCharge,
      exerciseStatus: patientData.exerciseStatus || list[idx].exerciseStatus,
      targetRom: Number(patientData.targetRom) || list[idx].targetRom,
      defaultDurationMin: patientData.defaultDurationMin
        ? Math.min(60, Math.max(5, Number(patientData.defaultDurationMin)))
        : (list[idx].defaultDurationMin || 5)
    };
    localStorage.setItem(STORAGE_KEYS.PATIENTS, JSON.stringify(list));
    return list[idx];
  },

  async deletePatient(patientId) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akun pasien tidak diizinkan menghapus pasien.');
    }
    const targetId = String(patientId || '').trim();
    if (!targetId) throw new Error('ID pasien tidak valid.');

    if (this.isLiveMode()) {
      const res = await this.request('deletePatient', 'POST', { id: targetId });
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success) {
        return res.data || { id: targetId, deleted: true };
      }
      const rawErr = (res && (res.error || res.message)) || '';
      if (/aksi tidak dikenali|unknown action/i.test(rawErr)) {
        throw new Error('Layanan hapus pasien menunggu pembaruan deployment administrator.');
      }
      throw new Error(rawErr || 'Gagal menghapus pasien.');
    }

    const devs = safeJsonParse(localStorage.getItem('srkit_mock_devices'), []);
    const assigned = Array.isArray(devs) ? devs.find(d => String(d.assignedPatientId) === targetId) : null;
    if (assigned) {
      throw new Error(`Pasien ${targetId} sedang terpasang pada alat ${assigned.deviceId || 'st-01'}. Ganti pasien aktif terlebih dahulu.`);
    }
    const list = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    if (!list.some(p => String(p.id) === targetId)) {
      throw new Error(`Pasien ${targetId} tidak ditemukan.`);
    }
    localStorage.setItem(STORAGE_KEYS.PATIENTS, JSON.stringify(list.filter(p => String(p.id) !== targetId)));
    const extraAuth = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_PASSWORDS), []);
    localStorage.setItem(STORAGE_KEYS.DEMO_PASSWORDS, JSON.stringify(extraAuth.filter(u => String(u.patientId) !== targetId)));
    const logs = safeJsonParse(localStorage.getItem(STORAGE_KEYS.LOGS), []);
    localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(logs.filter(l => String(l.patientId) !== targetId)));
    return { id: targetId, deleted: true };
  },

  async getDailyLogs(patientId) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role) && String(patientId) !== String(user.patientId)) {
      throw new Error('Akses ditolak: Anda hanya dapat melihat riwayat latihan Anda sendiri.');
    }

    if (this.isLiveMode()) {
      const res = await this.request('getDailyLogs', 'GET', { patientId });
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi habis');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && Array.isArray(res.data)) {
        return res.data;
      }
      throw new Error((res && res.error) || 'Gagal mengambil riwayat latihan.');
    }

    const storedLogs = safeJsonParse(localStorage.getItem(STORAGE_KEYS.LOGS), []);
    return storedLogs
      .filter(l => String(l.patientId) === String(patientId))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  },

  async addDailyLog(logData) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akun pasien hanya membaca data hasil latihan alat.');
    }

    if (this.isLiveMode()) {
      const res = await this.request('addDailyLog', 'POST', logData);
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && res.data) {
        return res.data;
      }
      throw new Error((res && (res.error || res.message)) || 'Gagal menyimpan catatan latihan.');
    }

    const storedLogs = safeJsonParse(localStorage.getItem(STORAGE_KEYS.LOGS), []);
    const newLog = {
      id: `LOG-${1000 + storedLogs.length + 1}`,
      patientId: logData.patientId,
      date: logData.date || getTodayWibDateStr(),
      session: logData.session || 'Pagi',
      durationMinutes: Number(logData.durationMinutes) || 0,
      romPercentage: Number(logData.romPercentage) || 0,
      notes: logData.notes || '',
      recordedBy: logData.recordedBy || (user ? user.name : 'Perawat'),
      createdAt: new Date().toISOString(),
      peakRomDeg: logData.peakRomDeg ?? '',
      complianceScore: logData.complianceScore ?? '',
      fleksiReps: logData.fleksiReps ?? '',
      ekstensiReps: logData.ekstensiReps ?? '',
      abduksiReps: logData.abduksiReps ?? '',
      aduksiReps: logData.aduksiReps ?? '',
      rotasiReps: logData.rotasiReps ?? '',
      watchBattery: logData.watchBattery ?? '',
      source: logData.source || 'Catatan Perawat'
    };

    storedLogs.push(newLog);
    localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(storedLogs));
    return newLog;
  },

  async testConnection(urlToTest, apiKeyToTest = '') {
    try {
      const u = new URL(urlToTest);
      u.searchParams.set('action', 'ping');
      if (apiKeyToTest && apiKeyToTest.trim()) {
        u.searchParams.set('apiKey', apiKeyToTest.trim());
      }
      const res = await fetch(u.toString(), { redirect: 'follow' });
      const data = await res.json();
      if (data && data.success) {
        return {
          success: true,
          message: data.meta && data.meta.spreadsheetName
            ? 'Layanan data aktif dan siap digunakan.'
            : (data.message || 'Layanan data terhubung.'),
          meta: data.meta || null
        };
      }
      return { success: false, message: (data && data.error) || 'Respons layanan data tidak valid.' };
    } catch (e) {
      return { success: false, message: 'Gagal terhubung ke layanan data. Periksa koneksi internet Anda.' };
    }
  },

  async initRemoteDatabase(urlToUse, apiKeyToUse = '') {
    try {
      const payload = { action: 'init' };
      if (apiKeyToUse && apiKeyToUse.trim()) {
        payload.apiKey = apiKeyToUse.trim();
      }
      const res = await fetch(urlToUse, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      return await res.json();
    } catch (e) {
      return { success: false, message: 'Gagal memverifikasi layanan basis data.' };
    }
  },

  async getStaffUsers() {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akses ditolak: Hanya Perawat yang dapat melihat akun perawat.');
    }
    if (this.isLiveMode()) {
      const res = await this.request('getStaffUsers', 'GET');
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && Array.isArray(res.data)) {
        return res.data;
      }
      const rawErr = (res && (res.error || res.message)) || '';
      if (/aksi tidak dikenali|unknown action/i.test(rawErr)) {
        throw new Error('Fitur pengelolaan akun sedang menunggu pembaruan layanan oleh administrator.');
      }
      throw new Error(rawErr || 'Gagal memuat daftar akun Perawat. Silakan coba lagi atau hubungi administrator.');
    }
    const stored = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_STAFF), []);
    const base = stored.length ? stored : DEMO_USERS.filter(u => !isPatientRoleStr(u.role));
    return base.map(u => ({ id: u.id, name: u.name, email: u.email, role: 'Perawat', createdAt: u.createdAt || '' }));
  },

  async addStaffUser(staffData) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akses ditolak: Hanya Perawat yang dapat menambah akun perawat.');
    }
    if (this.isLiveMode()) {
      const res = await this.request('addStaffUser', 'POST', { ...staffData, role: 'Perawat' });
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && res.data) {
        return res.data;
      }
      throw new Error((res && (res.error || res.message)) || 'Gagal menambahkan akun Perawat.');
    }
    const stored = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_STAFF), []);
    const list = stored.length ? [...stored] : DEMO_USERS.filter(u => !isPatientRoleStr(u.role)).map(u => ({ ...u }));
    const email = String(staffData.email || '').trim().toLowerCase();
    if (list.some(u => String(u.email || '').toLowerCase() === email)) {
      throw new Error(`Email "${email}" sudah terdaftar.`);
    }
    const newId = `USR-${String(list.length + 10).padStart(3, '0')}`;
    const entry = {
      id: newId,
      name: String(staffData.name || '').trim(),
      email,
      password: String(staffData.password || ''),
      role: 'Perawat',
      patientId: '',
      avatar: '',
      createdAt: new Date().toISOString()
    };
    list.push(entry);
    localStorage.setItem(STORAGE_KEYS.DEMO_STAFF, JSON.stringify(list));
    return { id: entry.id, name: entry.name, email: entry.email, role: entry.role, createdAt: entry.createdAt };
  },

  async resetStaffPassword(userId, newPassword) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akses ditolak: Hanya Perawat yang dapat mengubah kata sandi akun perawat.');
    }
    if (this.isLiveMode()) {
      const res = await this.request('resetStaffPassword', 'POST', { id: userId, newPassword });
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success) return res.data || { id: userId, updated: true };
      throw new Error((res && (res.error || res.message)) || 'Gagal mengubah kata sandi.');
    }
    const stored = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_STAFF), []);
    const list = stored.length ? [...stored] : DEMO_USERS.filter(u => !isPatientRoleStr(u.role)).map(u => ({ ...u }));
    const idx = list.findIndex(u => String(u.id) === String(userId));
    if (idx === -1) throw new Error('Akun tidak ditemukan.');
    list[idx].password = String(newPassword || '');
    localStorage.setItem(STORAGE_KEYS.DEMO_STAFF, JSON.stringify(list));
    return { id: userId, updated: true };
  },

  async deleteStaffUser(userId) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akses ditolak: Hanya Perawat yang dapat menghapus akun perawat.');
    }
    if (user && String(user.id) === String(userId)) {
      throw new Error('Tidak dapat menghapus akun yang sedang Anda gunakan.');
    }
    if (this.isLiveMode()) {
      const res = await this.request('deleteStaffUser', 'POST', { id: userId });
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success) return res.data || { id: userId, deleted: true };
      throw new Error((res && (res.error || res.message)) || 'Gagal menghapus akun Perawat.');
    }
    const stored = safeJsonParse(localStorage.getItem(STORAGE_KEYS.DEMO_STAFF), []);
    const list = stored.length ? [...stored] : DEMO_USERS.filter(u => !isPatientRoleStr(u.role)).map(u => ({ ...u }));
    if (list.length <= 1) throw new Error('Minimal harus tersisa 1 akun Perawat.');
    const next = list.filter(u => String(u.id) !== String(userId));
    localStorage.setItem(STORAGE_KEYS.DEMO_STAFF, JSON.stringify(next));
    return { id: userId, deleted: true };
  },

  async getDevices() {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      return [];
    }
    if (this.isLiveMode()) {
      const res = await this.request('getDevices', 'GET');
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && Array.isArray(res.data)) {
        return res.data;
      }
      const rawErr = (res && (res.error || res.message)) || '';
      if (/aksi tidak dikenali|unknown action/i.test(rawErr)) {
        return [{
          deviceId: 'st-01',
          label: 'Station Rehab 01',
          assignedPatientId: 'PST-001',
          assignedPatientName: 'Pasien Uji SR-Kit 01',
          defaultDurationMin: 5,
          assignedBy: 'system',
          status: 'Aktif',
          fallback: true
        }];
      }
      return [];
    }
    const stored = safeJsonParse(localStorage.getItem('srkit_mock_devices'), null);
    if (Array.isArray(stored) && stored.length) return stored;
    const pts = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    const first = pts[0] || DEFAULT_PATIENTS[0];
    return [{
      deviceId: 'st-01',
      label: 'Station Rehab 01',
      assignedPatientId: first.id,
      assignedPatientName: first.name,
      defaultDurationMin: 5,
      assignedBy: 'system',
      assignedAt: new Date().toISOString(),
      status: 'Aktif'
    }];
  },

  async assignDevicePatient(payload) {
    const user = this.getCurrentUser();
    if (user && isPatientRoleStr(user.role)) {
      throw new Error('Akun pasien tidak diizinkan mengubah penugasan alat.');
    }
    if (this.isLiveMode()) {
      const res = await this.request('assignDevicePatient', 'POST', payload);
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && res.data) {
        return res.data;
      }
      const rawErr = (res && (res.error || res.message)) || '';
      if (/aksi tidak dikenali|unknown action/i.test(rawErr)) {
        throw new Error('Pembaruan layanan diperlukan oleh administrator untuk menyimpan riwayat penugasan alat.');
      }
      throw new Error(rawErr || 'Gagal menyimpan penugasan pasien pada alat.');
    }
    const pts = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    const target = pts.find(p => String(p.id) === String(payload.patientId));
    if (!target) throw new Error('Pasien tidak ditemukan.');
    const rec = {
      deviceId: payload.deviceId || 'st-01',
      label: 'Station Rehab 01',
      assignedPatientId: target.id,
      assignedPatientName: target.name,
      strokeCategory: target.strokeCategory || 'Sedang',
      strokeProfile: target.strokeCategory === 'Berat' ? 0 : target.strokeCategory === 'Ringan' ? 2 : 1,
      targetRom: Number(target.targetRom) || 85,
      defaultDurationMin: Math.min(60, Math.max(5, Number(payload.defaultDurationMin) || 5)),
      assignedBy: (user && user.name) || 'Perawat',
      assignedAt: new Date().toISOString(),
      status: 'Aktif'
    };
    localStorage.setItem('srkit_mock_devices', JSON.stringify([rec]));
    return rec;
  },

  async updateMyTimer(durationMin, patientId = '') {
    const dur = Math.min(60, Math.max(5, Number(durationMin) || 5));
    const user = this.getCurrentUser();
    const targetPid = (user && isPatientRoleStr(user.role))
      ? String(user.patientId || patientId || '')
      : String(patientId || '');
    if (this.isLiveMode()) {
      const res = await this.request('updateMyTimer', 'POST', {
        defaultDurationMin: dur,
        patientId: targetPid
      });
      if (res && res.authRequired) {
        localStorage.removeItem(STORAGE_KEYS.USER);
        const err = new Error(res.error || 'Sesi berakhir');
        err.authRequired = true;
        throw err;
      }
      if (res && res.success && res.data) {
        return res.data;
      }
      const rawErr = (res && (res.error || res.message)) || '';
      if (/aksi tidak dikenali|unknown action/i.test(rawErr)) {
        return { patientId: targetPid, defaultDurationMin: dur, updated: false, needsBackendDeploy: true };
      }
      throw new Error(rawErr || 'Gagal menyimpan durasi timer.');
    }
    const pts = safeJsonParse(localStorage.getItem(STORAGE_KEYS.PATIENTS), DEFAULT_PATIENTS);
    const idx = pts.findIndex(p => String(p.id) === targetPid);
    if (idx !== -1) {
      pts[idx].defaultDurationMin = dur;
      localStorage.setItem(STORAGE_KEYS.PATIENTS, JSON.stringify(pts));
    }
    const devs = safeJsonParse(localStorage.getItem('srkit_mock_devices'), []);
    if (Array.isArray(devs) && devs.length && String(devs[0].assignedPatientId) === targetPid) {
      devs[0].defaultDurationMin = dur;
      localStorage.setItem('srkit_mock_devices', JSON.stringify(devs));
    }
    return { patientId: targetPid, defaultDurationMin: dur, updated: true };
  },

  async getMqttConfig() {
    const isPat = isPatientRoleStr(this.getCurrentUser()?.role);
    if (!this.isLiveMode()) {
      return { enabled: false, needsSetup: true, canControl: !isPat, canControlTimer: true, deviceId: 'st-01', topicPrefix: 'srkit/st-01' };
    }
    const res = await this.request('getMqttConfig', 'GET');
    if (res && res.success && res.data) {
      return res.data;
    }
    return { enabled: false, needsSetup: true, canControl: !isPat, canControlTimer: true, deviceId: 'st-01', topicPrefix: 'srkit/st-01' };
  },

  // Extract structured hardware exercise counts or fallback from station log text
  parseHardwareMetrics(log) {
    if (!log) return { isHardware: false };
    const notes = String(log.notes || '');
    const profileMatch = notes.match(/Profil:(Berat|Sedang|Ringan)/i);
    const targetDurMatch = notes.match(/Target:(\d+)m/i);
    const targetDurationMin = targetDurMatch ? Number(targetDurMatch[1]) : (Number(log.targetDurationMin) || 0);
    const durationPct = targetDurationMin > 0
      ? Math.min(100, Math.round(((Number(log.durationMinutes) || 0) * 100) / targetDurationMin))
      : null;
    const rawProfile = String(log.strokeProfile || (profileMatch ? profileMatch[1] : '') || '').trim();
    const strokeProfile = rawProfile
      ? (rawProfile.charAt(0).toUpperCase() + rawProfile.slice(1).toLowerCase())
      : '';
    const hasStructured =
      log.fleksiReps !== '' && log.fleksiReps !== undefined && log.fleksiReps !== null;

    if (hasStructured) {
      const hasCompliance = log.complianceScore !== '' && log.complianceScore !== undefined && log.complianceScore !== null;
      return {
        isHardware: String(log.source || '').includes('Hardware') || String(log.source || '').includes('Station') || notes.includes('[SR-KIT'),
        peakRomDeg: Number(log.peakRomDeg) || 0,
        complianceScore: hasCompliance ? Number(log.complianceScore) : (Number(log.romPercentage) || 0),
        fleksiReps: Number(log.fleksiReps) || 0,
        ekstensiReps: Number(log.ekstensiReps) || 0,
        abduksiReps: Number(log.abduksiReps) || 0,
        aduksiReps: Number(log.aduksiReps) || 0,
        rotasiReps: Number(log.rotasiReps) || 0,
        watchBattery: (log.watchBattery !== '' && log.watchBattery !== undefined && log.watchBattery !== null)
          ? Number(log.watchBattery)
          : null,
        strokeProfile,
        targetDurationMin,
        durationPct,
        source: log.source || 'SR-KIT Station'
      };
    }

    if (notes.includes('[SR-KIT STATION]')) {
      const grab = (re) => {
        const m = notes.match(re);
        return m ? Number(m[1]) : 0;
      };
      const batMatch = notes.match(/Bat:(\d+)/);
      const compMatch = notes.match(/Kepatuhan:(\d+)/);
      return {
        isHardware: true,
        peakRomDeg: grab(/PeakROM:(\d+)/),
        complianceScore: compMatch ? Number(compMatch[1]) : (Number(log.romPercentage) || 0),
        fleksiReps: grab(/Fleksi:(\d+)/),
        ekstensiReps: grab(/Ekstensi:(\d+)/),
        abduksiReps: grab(/Abduksi:(\d+)/),
        aduksiReps: grab(/Aduksi:(\d+)/),
        rotasiReps: grab(/Rotasi:(\d+)/),
        watchBattery: batMatch ? Number(batMatch[1]) : null,
        strokeProfile,
        targetDurationMin,
        durationPct,
        source: log.source || 'SR-KIT Station'
      };
    }

    return { isHardware: false };
  }
};

window.srKitApi = api;
