/**
 * ============================================================================
 * SR Kit (Stroke Rehabilitation Kit) - Vue 3 Application Logic
 * ============================================================================
 * Fitur Utama:
 * - Role-Based Portal: Perawat/Dokter (semua pasien + QR + edit + catatan)
 *   vs Pasien (hanya data & grafik latihan pribadinya)
 * - QR Code Deep-Link (?p=PST-001) dari Station Mega ke halaman login/portal
 * - Grafik Chart.js Dual Axis (Durasi Aktif vs Capaian ROM %) + Breakdown 5 Gerakan Alat
 */

const { createApp, ref, reactive, computed, onMounted, onUnmounted, nextTick } = Vue;

const app = createApp({
  setup() {
    // -------------------------------------------------------------------------
    // 1. STATE DASAR, AUTENTIKASI & QR DEEP-LINK
    // -------------------------------------------------------------------------
    const currentView = ref('login'); // 'login' | 'dashboard' | 'patient-portal'
    const currentUser = ref(null);
    const loginRoleTab = ref('pasien'); // 'pasien' | 'medis'
    const qrTargetPatientId = ref('');

    const isLoading = ref(false);
    const isSubmittingLog = ref(false);
    const isSubmittingPatient = ref(false);
    const isUpdatingPatient = ref(false);

    const loginForm = reactive({
      identifier: '',
      password: ''
    });

    // -------------------------------------------------------------------------
    // 2. STATE DATA PASIEN, RIWAYAT ALAT & MODAL
    // -------------------------------------------------------------------------
    const patients = ref([]);
    const selectedPatient = ref(null);
    const dailyLogs = ref([]);

    const isPatientModalOpen = ref(false);
    const isAddPatientModalOpen = ref(false);
    const isEditPatientModalOpen = ref(false);
    const isQrModalOpen = ref(false);
    const isConfigModalOpen = ref(false);

    const qrModalPatient = ref(null);
    const qrPortalUrl = ref('');
    const qrSvgMarkup = ref('');

    // Filter & Pencarian (khusus Perawat/Dokter)
    const searchQuery = ref('');
    const filterCategory = ref('Semua');

    // Form Rekap Harian Klinis (Perawat/Dokter)
    const todayStr = new Date().toISOString().split('T')[0];
    const logForm = reactive({
      date: todayStr,
      durationMinutes: 20,
      romPercentage: 75,
      session: 'Pagi',
      notes: ''
    });

    // Form Pasien Baru
    const patientForm = reactive({
      name: '',
      age: 55,
      gender: 'Laki-laki',
      strokeCategory: 'Sedang',
      doctorInCharge: 'dr. Farhan Malik, Sp.S',
      exerciseStatus: 'Aktif',
      targetRom: 85,
      patientPin: '123456'
    });

    // Form Edit Profil Pasien
    const editPatientForm = reactive({
      id: '',
      name: '',
      age: 55,
      gender: 'Laki-laki',
      strokeCategory: 'Sedang',
      doctorInCharge: 'dr. Farhan Malik, Sp.S',
      exerciseStatus: 'Aktif',
      targetRom: 85
    });

    // Konfigurasi Google Apps Script Endpoint
    const gasEndpointInput = ref(window.srKitApi.getEndpointUrl());
    const gasApiKeyInput = ref(window.srKitApi.getApiKey());
    const targetSheetUrl = ref(window.srKitApi.getTargetSpreadsheetUrl());
    const isLiveApi = ref(window.srKitApi.isLiveMode());
    const connectionTestLoading = ref(false);
    const initDbLoading = ref(false);
    let modalRefreshTimer = null;

    // Toast Notifications
    const toasts = ref([]);
    let toastIdCounter = 0;

    function showToast(message, type = 'success', duration = 3600) {
      const id = ++toastIdCounter;
      toasts.value.push({ id, message, type });
      setTimeout(() => {
        toasts.value = toasts.value.filter(t => t.id !== id);
      }, duration);
    }

    const isPatientRole = computed(() => {
      return !!currentUser.value && String(currentUser.value.role || '').trim().toLowerCase() === 'pasien';
    });

    // -------------------------------------------------------------------------
    // 3. CHART.JS DUAL-AXIS & QR RENDERER
    // -------------------------------------------------------------------------
    let chartInstance = null;

    function destroyChart() {
      if (chartInstance) {
        chartInstance.destroy();
        chartInstance = null;
      }
    }

    function formatShortSession(session) {
      const s = String(session || '').trim();
      if (s === 'Pagi') return 'Pg';
      if (s === 'Siang') return 'Sg';
      if (s === 'Sore') return 'Sr';
      return s;
    }

    function renderExerciseChart(canvasId = 'exerciseChartCanvas') {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;

      destroyChart();

      const isNarrow = window.innerWidth < 520;
      const displayLogs = [...dailyLogs.value].slice(-7);

      const labels = displayLogs.map(l => {
        const cleanDate = String(l.date || '').split('T')[0];
        const parts = cleanDate.split('-');
        const dateFormatted = parts.length === 3 ? `${parts[2]}/${parts[1]}` : cleanDate;
        const sesLabel = isNarrow ? formatShortSession(l.session) : l.session;
        return `${dateFormatted} (${sesLabel})`;
      });

      const durationData = displayLogs.map(l => Number(l.durationMinutes) || 0);
      const romData = displayLogs.map(l => Number(l.romPercentage) || 0);

      const ctx = canvas.getContext('2d');
      chartInstance = new Chart(ctx, {
        data: {
          labels: labels.length ? labels : ['Belum Ada Sesi Alat'],
          datasets: [
            {
              type: 'bar',
              label: 'Durasi Latihan (Menit)',
              data: durationData.length ? durationData : [0],
              backgroundColor: 'rgba(2, 132, 199, 0.78)',
              hoverBackgroundColor: 'rgba(2, 132, 199, 0.95)',
              borderRadius: 6,
              barThickness: isNarrow ? 18 : 24,
              yAxisID: 'yDuration'
            },
            {
              type: 'line',
              label: 'Capaian ROM (%)',
              data: romData.length ? romData : [0],
              borderColor: '#0d9488',
              backgroundColor: 'rgba(13, 148, 136, 0.12)',
              borderWidth: 3,
              pointBackgroundColor: '#ffffff',
              pointBorderColor: '#0d9488',
              pointBorderWidth: 2,
              pointRadius: isNarrow ? 4 : 5,
              pointHoverRadius: 7,
              tension: 0.35,
              fill: true,
              yAxisID: 'yRom'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: {
            padding: { bottom: 6, left: 2, right: 2 }
          },
          interaction: {
            mode: 'index',
            intersect: false
          },
          plugins: {
            legend: {
              position: 'top',
              labels: {
                usePointStyle: true,
                padding: isNarrow ? 10 : 16,
                font: {
                  family: "'Plus Jakarta Sans', sans-serif",
                  size: isNarrow ? 11 : 12,
                  weight: '600'
                }
              }
            },
            tooltip: {
              backgroundColor: '#0f172a',
              titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 13, weight: '700' },
              bodyFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12 },
              padding: 12,
              cornerRadius: 8,
              callbacks: {
                label(context) {
                  if (context.dataset.yAxisID === 'yDuration') {
                    return ` Durasi: ${context.parsed.y} Menit`;
                  }
                  return ` Capaian ROM: ${context.parsed.y}%`;
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: {
                maxRotation: isNarrow ? 25 : 0,
                autoSkip: false,
                font: {
                  family: "'Plus Jakarta Sans', sans-serif",
                  size: isNarrow ? 10 : 11
                }
              }
            },
            yDuration: {
              type: 'linear',
              position: 'left',
              title: {
                display: true,
                text: 'Durasi (Menit)',
                color: '#0284c7',
                font: { weight: '600', size: 11 }
              },
              min: 0,
              max: Math.max(45, Math.ceil((Math.max(...durationData, 30) + 10) / 10) * 10),
              ticks: { stepSize: 10 }
            },
            yRom: {
              type: 'linear',
              position: 'right',
              title: {
                display: true,
                text: 'Capaian ROM (%)',
                color: '#0d9488',
                font: { weight: '600', size: 11 }
              },
              min: 0,
              max: 100,
              ticks: {
                stepSize: 20,
                callback(val) {
                  return val + '%';
                }
              },
              grid: {
                drawOnChartArea: false
              }
            }
          }
        }
      });
    }

    function buildPortalUrl(patientId) {
      const origin = window.location.origin;
      const path = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
      return `${origin}${path}?p=${encodeURIComponent(patientId)}`;
    }

    function openQrModal(patient) {
      if (!patient) return;
      qrModalPatient.value = patient;
      const url = buildPortalUrl(patient.id);
      qrPortalUrl.value = url;

      if (typeof window.qrcode === 'function') {
        const qr = window.qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        qrSvgMarkup.value = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
      } else {
        qrSvgMarkup.value = '';
      }
      isQrModalOpen.value = true;
    }

    function copyQrUrl() {
      if (!qrPortalUrl.value) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(qrPortalUrl.value).then(() => {
          showToast('Link portal pasien disalin!', 'success');
        }).catch(() => {
          showToast(qrPortalUrl.value, 'info');
        });
      }
    }

    // -------------------------------------------------------------------------
    // 4. COMPUTED PROPERTIES & HARDWARE PARSING
    // -------------------------------------------------------------------------
    const totalPatientsCount = computed(() => patients.value.length);
    const countRingan = computed(() => patients.value.filter(p => p.strokeCategory === 'Ringan').length);
    const countSedang = computed(() => patients.value.filter(p => p.strokeCategory === 'Sedang').length);
    const countBerat = computed(() => patients.value.filter(p => p.strokeCategory === 'Berat').length);

    const filteredPatients = computed(() => {
      let list = patients.value;
      if (filterCategory.value !== 'Semua') {
        list = list.filter(p => p.strokeCategory === filterCategory.value);
      }
      if (searchQuery.value.trim() !== '') {
        const q = searchQuery.value.toLowerCase().trim();
        list = list.filter(p =>
          (p.name && p.name.toLowerCase().includes(q)) ||
          (p.id && p.id.toLowerCase().includes(q)) ||
          (p.doctorInCharge && p.doctorInCharge.toLowerCase().includes(q))
        );
      }
      return list;
    });

    const averageRom = computed(() => {
      if (!dailyLogs.value.length) return 0;
      const sum = dailyLogs.value.reduce((acc, log) => acc + (Number(log.romPercentage) || 0), 0);
      return Math.round(sum / dailyLogs.value.length);
    });

    const totalMinutesTrained = computed(() => {
      if (!dailyLogs.value.length) return 0;
      return dailyLogs.value.reduce((acc, log) => acc + (Number(log.durationMinutes) || 0), 0);
    });

    const latestHardwareSession = computed(() => {
      if (!dailyLogs.value.length) return null;
      for (let i = dailyLogs.value.length - 1; i >= 0; i--) {
        const log = dailyLogs.value[i];
        const hw = window.srKitApi.parseHardwareMetrics(log);
        if (hw.isHardware) {
          return { log, hw };
        }
      }
      return null;
    });

    function parseLogHw(log) {
      return window.srKitApi.parseHardwareMetrics(log);
    }

    function clearRefreshTimer() {
      if (modalRefreshTimer) {
        clearInterval(modalRefreshTimer);
        modalRefreshTimer = null;
      }
    }

    // -------------------------------------------------------------------------
    // 5. ACTION HANDLERS (LOGIN, ROLE PORTALS, CRUD)
    // -------------------------------------------------------------------------
    function switchLoginRoleTab(tab) {
      loginRoleTab.value = tab;
      if (tab === 'pasien' && qrTargetPatientId.value && !loginForm.identifier) {
        loginForm.identifier = qrTargetPatientId.value;
      }
    }

    function quickLogin(roleType) {
      if (roleType === 'dokter') {
        loginRoleTab.value = 'medis';
        loginForm.identifier = 'dokter@srkit.med';
        loginForm.password = 'dokter123';
      } else if (roleType === 'perawat') {
        loginRoleTab.value = 'medis';
        loginForm.identifier = 'perawat@srkit.med';
        loginForm.password = 'perawat123';
      } else {
        loginRoleTab.value = 'pasien';
        loginForm.identifier = qrTargetPatientId.value || 'PST-001';
        loginForm.password = '123456';
      }
      handleLogin();
    }

    async function handleLogin() {
      if (!loginForm.identifier.trim() || !loginForm.password) {
        showToast('Harap isi ID Pasien / Email dan kata sandi.', 'warning');
        return;
      }

      isLoading.value = true;
      try {
        const result = await window.srKitApi.login(loginForm.identifier, loginForm.password);
        if (result && result.success && result.user) {
          currentUser.value = result.user;
          showToast(`Selamat datang, ${result.user.name}!`, 'success');
          await enterAuthenticatedView();
        } else {
          showToast((result && result.message) || 'Login gagal.', 'error');
        }
      } catch (err) {
        showToast('Terjadi kesalahan saat memproses login.', 'error');
      } finally {
        isLoading.value = false;
      }
    }

    async function enterAuthenticatedView() {
      await loadPatients();
      if (isPatientRole.value) {
        currentView.value = 'patient-portal';
        const own = patients.value[0] || {
          id: currentUser.value.patientId || 'PST-001',
          name: currentUser.value.name,
          age: '-',
          gender: '-',
          strokeCategory: 'Aktif',
          doctorInCharge: 'Tim Rehabilitasi SR-KIT',
          exerciseStatus: 'Aktif',
          targetRom: 85
        };
        selectedPatient.value = own;
        await loadDailyLogsForTarget(own.id, 'patientPortalChartCanvas');
        startAutoRefresh('patientPortalChartCanvas');
      } else {
        currentView.value = 'dashboard';
        if (qrTargetPatientId.value) {
          const matched = patients.value.find(
            p => String(p.id).toLowerCase() === String(qrTargetPatientId.value).toLowerCase()
          );
          if (matched) {
            await openPatientDetail(matched);
          }
        }
      }
    }

    async function handleLogout(expired = false) {
      clearRefreshTimer();
      destroyChart();
      isPatientModalOpen.value = false;
      isAddPatientModalOpen.value = false;
      isEditPatientModalOpen.value = false;
      isQrModalOpen.value = false;
      isConfigModalOpen.value = false;
      selectedPatient.value = null;
      dailyLogs.value = [];

      await window.srKitApi.logout();
      currentUser.value = null;
      currentView.value = 'login';
      loginForm.password = '';
      loginForm.identifier = qrTargetPatientId.value || '';
      showToast(expired ? 'Sesi berakhir. Silakan login kembali.' : 'Anda telah keluar dari sistem.', 'info');
    }

    async function loadPatients() {
      isLoading.value = true;
      try {
        patients.value = await window.srKitApi.getPatients();
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        showToast(err.message || 'Gagal memuat data pasien.', 'error');
      } finally {
        isLoading.value = false;
      }
    }

    async function loadDailyLogsForTarget(patientId, canvasId) {
      isLoading.value = true;
      try {
        dailyLogs.value = await window.srKitApi.getDailyLogs(patientId);
        nextTick(() => {
          renderExerciseChart(canvasId);
        });
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        showToast(err.message || 'Gagal memuat riwayat latihan.', 'error');
      } finally {
        isLoading.value = false;
      }
    }

    function startAutoRefresh(canvasId) {
      clearRefreshTimer();
      if (isLiveApi.value) {
        modalRefreshTimer = setInterval(() => {
          const active = isPatientRole.value ? currentView.value === 'patient-portal' : isPatientModalOpen.value;
          if (active && selectedPatient.value) {
            refreshSelectedPatientLogs(true, canvasId);
          }
        }, 15000);
      }
    }

    async function openPatientDetail(patient) {
      selectedPatient.value = patient;
      isPatientModalOpen.value = true;

      logForm.date = new Date().toISOString().split('T')[0];
      logForm.durationMinutes = 20;
      logForm.romPercentage = 75;
      logForm.session = 'Pagi';
      logForm.notes = '';

      await loadDailyLogsForTarget(patient.id, 'exerciseChartCanvas');
      startAutoRefresh('exerciseChartCanvas');
    }

    async function refreshSelectedPatientLogs(silent = false, canvasId = null) {
      if (!selectedPatient.value) return;
      const targetCanvas = canvasId || (isPatientRole.value ? 'patientPortalChartCanvas' : 'exerciseChartCanvas');
      try {
        const logs = await window.srKitApi.getDailyLogs(selectedPatient.value.id);
        dailyLogs.value = logs;
        nextTick(() => {
          renderExerciseChart(targetCanvas);
        });
        if (!silent) {
          showToast('Data riwayat latihan diperbarui.', 'info', 2200);
        }
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        if (!silent) {
          showToast('Gagal memuat ulang log dari server.', 'error');
        }
      }
    }

    function closePatientDetail() {
      isPatientModalOpen.value = false;
      selectedPatient.value = null;
      destroyChart();
      clearRefreshTimer();
    }

    async function submitDailyLog() {
      if (!selectedPatient.value) return;
      if (isPatientRole.value) return;
      if (!logForm.date || !logForm.durationMinutes) {
        showToast('Tanggal dan durasi wajib diisi.', 'warning');
        return;
      }

      isSubmittingLog.value = true;
      try {
        await window.srKitApi.addDailyLog({
          patientId: selectedPatient.value.id,
          date: logForm.date,
          durationMinutes: Number(logForm.durationMinutes),
          romPercentage: Number(logForm.romPercentage),
          session: logForm.session,
          notes: logForm.notes || 'Evaluasi sesi latihan SR Kit oleh Tenaga Medis',
          recordedBy: currentUser.value ? currentUser.value.name : 'Tenaga Medis',
          source: 'Manual Medis'
        });

        const updatedLogs = await window.srKitApi.getDailyLogs(selectedPatient.value.id);
        dailyLogs.value = updatedLogs;
        nextTick(() => {
          renderExerciseChart('exerciseChartCanvas');
        });

        logForm.notes = '';
        showToast(`Rekap latihan ${selectedPatient.value.name} tersimpan.`, 'success');
      } catch (err) {
        showToast(err.message || 'Gagal menyimpan catatan latihan.', 'error');
      } finally {
        isSubmittingLog.value = false;
      }
    }

    function openAddPatientModal() {
      patientForm.name = '';
      patientForm.age = 55;
      patientForm.gender = 'Laki-laki';
      patientForm.strokeCategory = 'Sedang';
      patientForm.doctorInCharge = currentUser.value ? currentUser.value.name : 'dr. Farhan Malik, Sp.S';
      patientForm.exerciseStatus = 'Aktif';
      patientForm.targetRom = 85;
      patientForm.patientPin = '123456';
      isAddPatientModalOpen.value = true;
    }

    async function submitNewPatient() {
      if (!patientForm.name.trim()) {
        showToast('Nama pasien wajib diisi.', 'warning');
        return;
      }

      isSubmittingPatient.value = true;
      try {
        const newPatient = await window.srKitApi.addPatient({
          name: patientForm.name.trim(),
          age: Number(patientForm.age),
          gender: patientForm.gender,
          strokeCategory: patientForm.strokeCategory,
          doctorInCharge: patientForm.doctorInCharge,
          exerciseStatus: patientForm.exerciseStatus,
          targetRom: Number(patientForm.targetRom),
          patientPin: patientForm.patientPin || '123456'
        });

        patients.value.push(newPatient);
        isAddPatientModalOpen.value = false;
        showToast(
          `Pasien ${newPatient.id} (${newPatient.name}) terdaftar! Login Pasien: ${newPatient.id} / PIN ${newPatient.patientPin || '123456'}`,
          'success',
          5500
        );
      } catch (err) {
        showToast(err.message || 'Gagal mendaftarkan pasien baru.', 'error');
      } finally {
        isSubmittingPatient.value = false;
      }
    }

    function openEditPatientModal(patient) {
      const target = patient || selectedPatient.value;
      if (!target) return;
      editPatientForm.id = target.id;
      editPatientForm.name = target.name;
      editPatientForm.age = Number(target.age) || 55;
      editPatientForm.gender = target.gender || 'Laki-laki';
      editPatientForm.strokeCategory = target.strokeCategory || 'Sedang';
      editPatientForm.doctorInCharge = target.doctorInCharge || 'dr. Farhan Malik, Sp.S';
      editPatientForm.exerciseStatus = target.exerciseStatus || 'Aktif';
      editPatientForm.targetRom = Number(target.targetRom) || 85;
      isEditPatientModalOpen.value = true;
    }

    async function submitEditPatient() {
      if (!editPatientForm.name.trim()) {
        showToast('Nama pasien tidak boleh kosong.', 'warning');
        return;
      }

      isUpdatingPatient.value = true;
      try {
        const updated = await window.srKitApi.updatePatient({ ...editPatientForm });
        const idx = patients.value.findIndex(p => String(p.id) === String(updated.id));
        if (idx !== -1) {
          patients.value[idx] = updated;
        }
        if (selectedPatient.value && String(selectedPatient.value.id) === String(updated.id)) {
          selectedPatient.value = updated;
        }
        isEditPatientModalOpen.value = false;
        showToast(`Profil ${updated.name} berhasil diperbarui.`, 'success');
      } catch (err) {
        showToast(err.message || 'Gagal memperbarui profil pasien.', 'error');
      } finally {
        isUpdatingPatient.value = false;
      }
    }

    function resetTableFilters() {
      searchQuery.value = '';
      filterCategory.value = 'Semua';
    }

    function saveGasConfig() {
      window.srKitApi.setEndpointUrl(gasEndpointInput.value, gasApiKeyInput.value);
      isLiveApi.value = window.srKitApi.isLiveMode();
      isConfigModalOpen.value = false;
      showToast(isLiveApi.value ? 'Endpoint Google Apps Script tersimpan.' : 'Mode demo lokal aktif.', 'info');
      if (currentView.value !== 'login') {
        loadPatients();
      }
    }

    async function testGasConnection() {
      if (!gasEndpointInput.value.trim()) {
        showToast('Masukkan URL Web App terlebih dahulu.', 'warning');
        return;
      }
      connectionTestLoading.value = true;
      const res = await window.srKitApi.testConnection(gasEndpointInput.value, gasApiKeyInput.value);
      connectionTestLoading.value = false;
      if (res.success) {
        showToast(res.message || 'Koneksi ke Google Apps Script berhasil!', 'success');
      } else {
        showToast(res.message, 'error', 5000);
      }
    }

    async function initGoogleSheetsDb() {
      if (!gasEndpointInput.value.trim()) {
        showToast('Masukkan URL Web App terlebih dahulu.', 'warning');
        return;
      }
      initDbLoading.value = true;
      const res = await window.srKitApi.initRemoteDatabase(gasEndpointInput.value, gasApiKeyInput.value);
      initDbLoading.value = false;
      if (res && res.success) {
        showToast(res.message || 'Database Google Sheets siap digunakan!', 'success', 4500);
      } else {
        showToast((res && (res.message || res.error)) || 'Gagal inisialisasi database.', 'error', 5000);
      }
    }

    function printPatientReport() {
      window.print();
    }

    function handleGlobalKeydown(e) {
      if (e.key !== 'Escape') return;
      if (isQrModalOpen.value) {
        isQrModalOpen.value = false;
      } else if (isEditPatientModalOpen.value) {
        isEditPatientModalOpen.value = false;
      } else if (isConfigModalOpen.value) {
        isConfigModalOpen.value = false;
      } else if (isAddPatientModalOpen.value) {
        isAddPatientModalOpen.value = false;
      } else if (isPatientModalOpen.value) {
        closePatientDetail();
      }
    }

    // -------------------------------------------------------------------------
    // 6. LIFECYCLE HOOKS
    // -------------------------------------------------------------------------
    onMounted(async () => {
      window.addEventListener('keydown', handleGlobalKeydown);

      const urlParams = new URLSearchParams(window.location.search);
      const qrParam = (urlParams.get('p') || urlParams.get('patient') || '').trim();
      if (qrParam) {
        qrTargetPatientId.value = qrParam;
        loginRoleTab.value = 'pasien';
        loginForm.identifier = qrParam;
      }

      const savedUser = window.srKitApi.getCurrentUser();
      if (savedUser) {
        currentUser.value = savedUser;
        await enterAuthenticatedView();
      }
    });

    onUnmounted(() => {
      window.removeEventListener('keydown', handleGlobalKeydown);
      clearRefreshTimer();
      destroyChart();
    });

    return {
      currentView,
      currentUser,
      loginRoleTab,
      qrTargetPatientId,
      isPatientRole,
      isLoading,
      isSubmittingLog,
      isSubmittingPatient,
      isUpdatingPatient,
      loginForm,
      patients,
      selectedPatient,
      dailyLogs,
      isPatientModalOpen,
      isAddPatientModalOpen,
      isEditPatientModalOpen,
      isQrModalOpen,
      isConfigModalOpen,
      qrModalPatient,
      qrPortalUrl,
      qrSvgMarkup,
      searchQuery,
      filterCategory,
      logForm,
      patientForm,
      editPatientForm,
      gasEndpointInput,
      gasApiKeyInput,
      targetSheetUrl,
      isLiveApi,
      connectionTestLoading,
      initDbLoading,
      toasts,

      totalPatientsCount,
      countRingan,
      countSedang,
      countBerat,
      filteredPatients,
      averageRom,
      totalMinutesTrained,
      latestHardwareSession,

      switchLoginRoleTab,
      quickLogin,
      handleLogin,
      handleLogout,
      loadPatients,
      openPatientDetail,
      refreshSelectedPatientLogs,
      closePatientDetail,
      submitDailyLog,
      openAddPatientModal,
      submitNewPatient,
      openEditPatientModal,
      submitEditPatient,
      openQrModal,
      copyQrUrl,
      parseLogHw,
      resetTableFilters,
      saveGasConfig,
      testGasConnection,
      initGoogleSheetsDb,
      printPatientReport
    };
  }
});

app.mount('#app');
