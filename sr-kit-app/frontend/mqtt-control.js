// Live device sync & session control client over WebSocket TLS.
// Uses strictly scoped topics under srkit/<deviceId>/*. No credentials are stored in source.

(function () {
  const DEFAULT_DEVICE_ID = 'st-01';

  const state = {
    connected: false,
    connecting: false,
    deviceOnline: false,
    watchOnline: false,
    watchBattery: null,
    wifiOnline: false,
    freeHeap: null,
    deviceId: DEFAULT_DEVICE_ID,
    topicPrefix: `srkit/${DEFAULT_DEVICE_ID}`,
    canControl: false,
    canControlTimer: false,
    enabled: false,
    needsSetup: false,
    error: '',
    timerState: 'IDLE', // IDLE | RUNNING | PAUSED | DONE
    timerPatientId: '',
    targetMin: 5,
    remSec: 300,
    elapSec: 0,
    sessionReps: 0,
    activeEx: 0,
    peakRomDeg: 0,
    strokeProfile: 1,
    lastAck: null,
    pendingAssignSeq: null,
    pendingAssignTargetId: '',
    pendingAssignStatus: '', // '' | 'waiting' | 'accepted' | 'rejected' | 'timeout'
    pendingAssignMessage: ''
  };

  let client = null;
  let seqCounter = Math.floor(Date.now() / 1000) % 100000;
  let assignTimeoutTimer = null;
  let listeners = [];

  function emit() {
    const snap = { ...state };
    listeners.forEach((fn) => {
      try { fn(snap); } catch (e) { /* keep loop resilient */ }
    });
  }

  function nextSeq() {
    seqCounter += 1;
    return seqCounter;
  }

  function clearAssignTimer() {
    if (assignTimeoutTimer) {
      clearTimeout(assignTimeoutTimer);
      assignTimeoutTimer = null;
    }
  }

  function safeJsonParse(raw) {
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function topics(prefix) {
    return {
      status: `${prefix}/status`,
      assign: `${prefix}/assign`,
      assignAck: `${prefix}/assign/ack`,
      timerCmd: `${prefix}/timer/cmd`,
      timerState: `${prefix}/timer/state`,
      timerAck: `${prefix}/timer/ack`,
      patientsRefresh: `${prefix}/patients/refresh`
    };
  }

  function disconnect() {
    clearAssignTimer();
    if (client) {
      try { client.end(true); } catch (e) { /* ignore */ }
      client = null;
    }
    state.connected = false;
    state.connecting = false;
    state.deviceOnline = false;
    state.pendingAssignSeq = null;
    state.pendingAssignStatus = '';
    state.pendingAssignMessage = '';
    emit();
  }

  function connect(cfg) {
    disconnect();
    if (!cfg || !cfg.enabled || !cfg.wssUrl || !cfg.username || !cfg.password) {
      state.enabled = false;
      state.needsSetup = !!(cfg && cfg.needsSetup);
      state.canControl = !!(cfg && cfg.canControl);
      state.canControlTimer = !!(cfg && (cfg.canControlTimer || cfg.canControl));
      state.deviceId = (cfg && cfg.deviceId) || DEFAULT_DEVICE_ID;
      state.topicPrefix = (cfg && cfg.topicPrefix) || `srkit/${state.deviceId}`;
      state.error = '';
      emit();
      return false;
    }

    if (typeof window.mqtt === 'undefined' || !window.mqtt.connect) {
      state.enabled = false;
      state.error = 'Komponen sinkronisasi langsung belum tersedia.';
      emit();
      return false;
    }

    state.enabled = true;
    state.needsSetup = false;
    state.canControl = !!cfg.canControl;
    state.canControlTimer = !!(cfg.canControlTimer || cfg.canControl);
    state.deviceId = cfg.deviceId || DEFAULT_DEVICE_ID;
    state.topicPrefix = cfg.topicPrefix || `srkit/${state.deviceId}`;
    state.connecting = true;
    state.error = '';
    emit();

    const t = topics(state.topicPrefix);
    const clientId = `srkit-web-${state.deviceId}-${Math.random().toString(16).slice(2, 8)}`;

    try {
      client = window.mqtt.connect(cfg.wssUrl, {
        clientId,
        username: cfg.username,
        password: cfg.password,
        clean: true,
        connectTimeout: 8000,
        reconnectPeriod: 6000
      });
    } catch (e) {
      state.connecting = false;
      state.error = 'Tidak dapat terhubung ke layanan kontrol alat.';
      emit();
      return false;
    }

    client.on('connect', () => {
      state.connected = true;
      state.connecting = false;
      state.error = '';
      const subs = [t.status, t.timerState];
      if (state.canControl) {
        subs.push(t.assignAck, t.timerAck);
      } else if (state.canControlTimer) {
        subs.push(t.timerAck);
      }
      client.subscribe(subs, { qos: 1 });
      emit();
    });

    client.on('reconnect', () => {
      state.connecting = true;
      emit();
    });

    client.on('offline', () => {
      state.connected = false;
      state.connecting = false;
      emit();
    });

    client.on('close', () => {
      state.connected = false;
      state.connecting = false;
      emit();
    });

    client.on('error', () => {
      state.connecting = false;
      state.error = 'Koneksi langsung ke alat terganggu.';
      emit();
    });

    client.on('message', (topic, payloadBuf) => {
      const data = safeJsonParse(String(payloadBuf || ''));
      if (!data) return;

      if (topic === t.status) {
        state.deviceOnline = !!data.online;
        if (data.online) {
          state.wifiOnline = !!data.wifi;
          state.watchOnline = !!data.watch;
          if (typeof data.bat === 'number') state.watchBattery = data.bat;
          if (typeof data.freeHeap === 'number') state.freeHeap = data.freeHeap;
        } else {
          state.watchOnline = false;
        }
        emit();
      } else if (topic === t.timerState) {
        if (data.st) state.timerState = String(data.st);
        if (typeof data.patientId === 'string') state.timerPatientId = data.patientId;
        if (typeof data.targetMin === 'number') state.targetMin = data.targetMin;
        if (typeof data.remSec === 'number') state.remSec = data.remSec;
        if (typeof data.elapSec === 'number') state.elapSec = data.elapSec;
        if (typeof data.reps === 'number') state.sessionReps = data.reps;
        if (typeof data.ex === 'number') state.activeEx = data.ex;
        if (typeof data.rom === 'number') state.peakRomDeg = data.rom;
        if (typeof data.bat === 'number') state.watchBattery = data.bat;
        if (typeof data.stroke === 'number') state.strokeProfile = data.stroke;
        emit();
      } else if (topic === t.timerAck) {
        state.lastAck = { kind: 'timer', ...data, at: Date.now() };
        emit();
      } else if (topic === t.assignAck) {
        state.lastAck = { kind: 'assign', ...data, at: Date.now() };
        const isCurrentWait =
          state.pendingAssignStatus === 'waiting' &&
          (state.pendingAssignSeq === null || Number(data.seq) === Number(state.pendingAssignSeq));
        if (isCurrentWait) {
          clearAssignTimer();
          if (data.ok) {
            state.pendingAssignStatus = 'accepted';
            state.pendingAssignMessage = data.savedPrev
              ? `Diterima di Station. Sesi sebelumnya sudah disimpan & alat beralih ke ${data.patientId}.`
              : `Diterima di Station. Alat aktif untuk ${data.patientId}.`;
          } else {
            state.pendingAssignStatus = 'rejected';
            state.pendingAssignMessage = `Permintaan pemindahan ke ${data.patientId} ditolak di layar Station.`;
          }
        }
        emit();
      }
    });

    return true;
  }

  function sendTimerCommand(cmd, patientId, minutes = 5) {
    if ((!state.canControl && !state.canControlTimer) || !client || !state.connected) return null;
    const t = topics(state.topicPrefix);
    const seq = nextSeq();
    const payload = {
      seq,
      cmd: String(cmd || '').toUpperCase(),
      min: Math.max(0, Math.min(60, Number(minutes) || 0)),
      patientId: String(patientId || '')
    };
    client.publish(t.timerCmd, JSON.stringify(payload), { qos: 1, retain: false });
    return seq;
  }

  function sendPatientAssign(info) {
    if (!state.canControl || !client || !state.connected) return null;
    const t = topics(state.topicPrefix);
    const seq = nextSeq();
    const payload = {
      seq,
      patientId: String(info.patientId || ''),
      name: String(info.name || '').slice(0, 19),
      stroke: Math.max(0, Math.min(2, Number(info.strokeProfile) ?? 1)),
      targetRom: Math.max(10, Math.min(100, Number(info.targetRom) || 85)),
      targetMin: Math.max(5, Math.min(60, Number(info.defaultDurationMin) || 5)),
      by: String(info.assignedBy || 'Perawat').slice(0, 24)
    };
    clearAssignTimer();
    state.pendingAssignSeq = seq;
    state.pendingAssignTargetId = payload.patientId;
    state.pendingAssignStatus = 'waiting';
    state.pendingAssignMessage = `Menunggu konfirmasi Terima / Tolak di layar Station untuk ${payload.patientId}...`;
    emit();

    assignTimeoutTimer = setTimeout(() => {
      if (state.pendingAssignStatus === 'waiting' && state.pendingAssignSeq === seq) {
        state.pendingAssignStatus = 'timeout';
        state.pendingAssignMessage = `Belum ada respons dari layar Station untuk ${payload.patientId} (waktu tunggu 65 detik habis).`;
        emit();
      }
    }, 65000);

    client.publish(t.assign, JSON.stringify(payload), { qos: 1, retain: true });
    return seq;
  }

  function sendPatientsRefresh(reason = 'PATIENT_ADDED') {
    if (!state.canControl || !client || !state.connected) return false;
    const t = topics(state.topicPrefix);
    client.publish(t.patientsRefresh, JSON.stringify({ seq: nextSeq(), reason }), { qos: 1, retain: false });
    return true;
  }

  function clearPendingAssignNotice() {
    clearAssignTimer();
    state.pendingAssignSeq = null;
    state.pendingAssignTargetId = '';
    state.pendingAssignStatus = '';
    state.pendingAssignMessage = '';
    emit();
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.push(fn);
    fn({ ...state });
    return () => {
      listeners = listeners.filter((x) => x !== fn);
    };
  }

  window.srKitMqtt = {
    connect,
    disconnect,
    subscribe,
    sendTimerCommand,
    sendPatientAssign,
    sendPatientsRefresh,
    clearPendingAssignNotice,
    getState: () => ({ ...state })
  };
})();
