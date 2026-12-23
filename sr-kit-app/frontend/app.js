// Vue 3 frontend state, role portals, chart formatting, and modal focus handling.

const { createApp, ref, reactive, computed, onMounted, onUnmounted, nextTick } = Vue;

// Single source for chart ink. Must stay in sync with style.css and tailwind.config.
const CHART_COLORS = {
  bar: 'rgba(100, 116, 139, 0.24)',
  barHover: 'rgba(71, 85, 105, 0.44)',
  barBorder: 'rgba(71, 85, 105, 0.45)',
  rom: '#0B3B60',
  romDone: '#0D6E4F',
  romFillTop: 'rgba(11, 59, 96, 0.16)',
  romFillBottom: 'rgba(11, 59, 96, 0.00)',
  point: '#FFFFFF',
  target: '#9A3412',
  targetBg: '#FFF7ED',
  ink: '#0F172A',
  muted: '#475569',
  grid: 'rgba(148, 163, 184, 0.26)'
};

const getTodayWibIso = () => {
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
};


const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(', ');

const app = createApp({
  setup() {
    const currentView = ref('login');
    const currentUser = ref(null);
    const loginRoleTab = ref('pasien');
    const qrTargetPatientId = ref('');

    const isLoading = ref(false);
    const isLogsLoading = ref(false);
    const isSubmittingLog = ref(false);
    const isSubmittingPatient = ref(false);
    const isUpdatingPatient = ref(false);

    const loginError = ref('');
    const portalError = ref('');
    const dashboardError = ref('');

    const loginForm = reactive({
      identifier: '',
      password: ''
    });
    const showLoginPassword = ref(false);

    const patients = ref([]);
    const selectedPatient = ref(null);
    const dailyLogs = ref([]);

    const isPatientModalOpen = ref(false);
    const modalActiveTab = ref('summary'); // 'summary' | 'history' | 'evaluate'
    const isAddPatientModalOpen = ref(false);
    const isEditPatientModalOpen = ref(false);
    const isQrModalOpen = ref(false);
    const isConfigModalOpen = ref(false);
    const isStaffModalOpen = ref(false);
    const staffUsers = ref([]);
    const isStaffLoading = ref(false);
    const isSubmittingStaff = ref(false);
    const staffError = ref('');
    const showStaffPassword = ref(false);
    const staffForm = reactive({
      name: '',
      email: '',
      role: 'Perawat',
      password: ''
    });
    const resetPwTarget = ref(null);
    const resetPwValue = ref('');
    const isResettingPw = ref(false);

    const qrModalPatient = ref(null);
    const qrPortalUrl = ref('');
    const qrSvgMarkup = ref('');

    const searchQuery = ref('');
    const filterCategory = ref('Semua');
    const chartRange = ref('7');
    const isChartSwitching = ref(false);
    let chartSwitchTimer = null;
    const visibleLogLimit = ref(10);

    const todayWibIso = getTodayWibIso();
    const logForm = reactive({
      date: todayWibIso,
      durationMinutes: 5,
      romPercentage: 75,
      session: 'Pagi',
      notes: ''
    });

    const patientForm = reactive({
      name: '',
      age: 55,
      gender: 'Laki-laki',
      strokeCategory: 'Sedang',
      doctorInCharge: 'dr. Farhan Malik, Sp.S',
      exerciseStatus: 'Aktif',
      targetRom: 85,
      defaultDurationMin: 5,
      patientPin: '123456'
    });

    const devices = ref([]);
    const selectedAssignPatientId = ref('');
    const customTimerMinutes = ref(5);
    const isAssigningDevice = ref(false);
    const isSavingTimer = ref(false);
    const assignToDeviceAfterAdd = ref(false);
    const liveDevice = reactive({
      connected: false,
      connecting: false,
      deviceOnline: false,
      watchOnline: false,
      watchBattery: null,
      wifiOnline: false,
      deviceId: 'st-01',
      canControl: false,
      canControlTimer: false,
      enabled: false,
      needsSetup: false,
      timerState: 'IDLE',
      timerPatientId: '',
      targetMin: 5,
      remSec: 300,
      elapSec: 0,
      sessionReps: 0,
      activeEx: 0,
      peakRomDeg: 0,
      strokeProfile: 1,
      pendingAssignStatus: '',
      pendingAssignTargetId: '',
      pendingAssignMessage: ''
    });
    let unsubMqtt = null;
    let lastNotifiedAssignKey = '';
    let lastRemoteTargetMin = 0;
    const activeDeviceTodayDurMin = ref(0);
    const activeDeviceTodayDateIso = ref('');
    let activeDeviceTodayPatientId = '';
    let lastLiveTimerState = 'IDLE';
    let postDoneRefreshTimer = null;
    let postDoneRetryTimer = null;

    function clearPostDoneTimers() {
      if (postDoneRefreshTimer) {
        clearTimeout(postDoneRefreshTimer);
        postDoneRefreshTimer = null;
      }
      if (postDoneRetryTimer) {
        clearTimeout(postDoneRetryTimer);
        postDoneRetryTimer = null;
      }
    }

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

    const gasEndpointInput = ref(window.srKitApi.getEndpointUrl());
    const gasApiKeyInput = ref(window.srKitApi.getApiKey());
    const targetSheetUrl = ref(window.srKitApi.getTargetSpreadsheetUrl());
    const isLiveApi = ref(window.srKitApi.isLiveMode());
    const connectionTestLoading = ref(false);
    const initDbLoading = ref(false);
    let modalRefreshTimer = null;
    const focusStack = [];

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

    function getInitials(name) {
      const words = String(name || 'SR').trim().split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        return (words[0][0] + words[1][0]).toUpperCase();
      }
      return String(words[0] || 'SR').slice(0, 2).toUpperCase();
    }

    function getAvatarUrl(entity, roleHint = '') {
      const custom = entity && typeof entity.avatar === 'string' ? entity.avatar.trim() : '';
      if (custom && (/^https?:\/\//i.test(custom) || /^assets\//i.test(custom) || /^data:image\//i.test(custom))) {
        return custom;
      }
      const role = String((entity && entity.role) || roleHint || '').toLowerCase();
      if (role.includes('perawat') || role.includes('dokter') || role.includes('fisio') || role.includes('medis') || role.includes('staf')) {
        return 'assets/avatar-nurse.png';
      }
      const gender = String((entity && entity.gender) || '').trim().toLowerCase();
      if (gender === 'perempuan' || gender === 'p' || gender === 'female' || gender === 'wanita') {
        return 'assets/avatar-nurse.png';
      }
      return 'assets/avatar-patient.png';
    }

    function getAxisSvg(axisKey, statusKey = 'pending') {
      const stroke = statusKey === 'done' ? '#0D6E4F' : statusKey === 'progress' ? '#0B3B60' : '#475569';
      const arrow = statusKey === 'done' ? '#0D6E4F' : '#1D5B8C';
      const svgMap = {
        fleksi: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="7" r="2.5"/><path d="M10 10v11"/><path d="M10 13h8l3-5" stroke="${arrow}"/><path d="M19 6l2.5 2-1.5 2.5" stroke="${arrow}"/></svg>`,
        ekstensi: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="17" cy="7" r="2.5"/><path d="M17 10v11"/><path d="M17 13l-9 4" stroke="${arrow}"/><path d="M8 14l-1.5 3.5 3.5 1" stroke="${arrow}"/></svg>`,
        abduksi: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="14" cy="7" r="2.5"/><path d="M14 10v11"/><path d="M14 13l-8-4" stroke="${arrow}"/><path d="M7.5 7.5L5.5 9l1.5 2.5" stroke="${arrow}"/><path d="M14 13l8-4" stroke="${arrow}"/><path d="M20.5 7.5L22.5 9 21 11.5" stroke="${arrow}"/></svg>`,
        aduksi: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="14" cy="7" r="2.5"/><path d="M14 10v11"/><path d="M5 11l6 4" stroke="${arrow}"/><path d="M9.5 16l2.5-1-1-2.5" stroke="${arrow}"/><path d="M23 11l-6 4" stroke="${arrow}"/><path d="M18.5 16l-2.5-1 1-2.5" stroke="${arrow}"/></svg>`,
        rotasi: `<svg viewBox="0 0 28 28" width="22" height="22" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="14" cy="14" r="3"/><path d="M7 14a7 7 0 0 1 11.8-5" stroke="${arrow}"/><path d="M19 6v3.5h-3.5" stroke="${arrow}"/><path d="M21 14a7 7 0 0 1-11.8 5" stroke="${arrow}"/><path d="M9 22v-3.5h3.5" stroke="${arrow}"/></svg>`
      };
      return svgMap[axisKey] || svgMap.fleksi;
    }

    function formatLocalTime(isoStr) {
      if (!isoStr) return '';
      const d = new Date(isoStr);
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    function formatShortDate(dateVal) {
      const cleanDate = String(dateVal || '').split('T')[0];
      const parts = cleanDate.split('-');
      return parts.length === 3 ? `${parts[2]}/${parts[1]}` : cleanDate;
    }

    function formatFullDate(dateVal) {
      const cleanDate = String(dateVal || '').split('T')[0];
      const parts = cleanDate.split('-');
      return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : cleanDate;
    }

    function formatShortSession(session) {
      const s = String(session || '').trim();
      if (s === 'Pagi') return 'Pg';
      if (s === 'Siang') return 'Sg';
      if (s === 'Sore') return 'Sr';
      return s;
    }

    let chartInstance = null;
    let activeChartCanvasId = '';
    let chartResizeTimer = null;

    function destroyChart() {
      if (chartInstance) {
        chartInstance.destroy();
        chartInstance = null;
      }
      activeChartCanvasId = '';
    }

    function getDisplayedChartLogs() {
      const all = [...dailyLogs.value];
      if (chartRange.value === '14') return all.slice(-14);
      if (chartRange.value === 'all') return all;
      return all.slice(-7);
    }

    const chartSummary = computed(() => {
      const totalCount = dailyLogs.value.length;
      const logs = getDisplayedChartLogs();
      if (!logs.length) {
        return {
          hasData: false,
          count: 0,
          shownCount: 0,
          totalCount,
          allShownForRange: false,
          latest: 0,
          peak: 0,
          delta: null,
          deltaText: ''
        };
      }
      const roms = logs.map(l => Number(l.romPercentage) || 0);
      const latest = roms[roms.length - 1];
      const first = roms[0];
      const peak = Math.max(...roms);
      const delta = logs.length > 1 ? latest - first : null;
      const deltaText = delta === null ? '' : (delta > 0 ? `+${delta}%` : `${delta}%`);
      const allShownForRange = chartRange.value !== 'all' && totalCount <= Number(chartRange.value);
      return {
        hasData: true,
        count: logs.length,
        shownCount: logs.length,
        totalCount,
        allShownForRange,
        latest,
        peak,
        delta,
        deltaText
      };
    });

    function renderExerciseChart(canvasId = 'exerciseChartCanvas') {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;

      destroyChart();
      activeChartCanvasId = canvasId;

      const isNarrow = window.innerWidth < 560;
      const displayLogs = getDisplayedChartLogs();
      const targetRom = Number(selectedPatient.value?.targetRom) || 85;
      const hasData = displayLogs.length > 0;

      const dateCounts = {};
      displayLogs.forEach(l => {
        const key = String(l.date || '').split('T')[0];
        dateCounts[key] = (dateCounts[key] || 0) + 1;
      });
      const singleDayOnly = Object.keys(dateCounts).length === 1 && displayLogs.length > 1;

      const labels = displayLogs.map((l, idx) => {
        const key = String(l.date || '').split('T')[0];
        const shortDate = formatShortDate(key);
        const timeStr = formatLocalTime(l.createdAt);
        if (timeStr) {
          return isNarrow && singleDayOnly ? timeStr : [shortDate, timeStr];
        }
        if (dateCounts[key] > 1) {
          return [shortDate, `#${idx + 1}`];
        }
        return isNarrow ? [shortDate, formatShortSession(l.session)] : `${shortDate} (${l.session})`;
      });

      const durationData = displayLogs.map(l => Number(l.durationMinutes) || 0);
      const romData = displayLogs.map(l => Number(l.romPercentage) || 0);
      const maxDuration = Math.max(...durationData, 5);
      const durationAxisMax = maxDuration <= 10 ? 10 : Math.ceil((maxDuration * 1.45) / 5) * 5;
      const durationStep = durationAxisMax <= 10 ? 5 : durationAxisMax <= 30 ? 10 : 15;
      const showPointLabels = hasData && displayLogs.length <= (isNarrow ? 6 : 10);

      const ctx = canvas.getContext('2d');
      const fillHeight = isNarrow ? 230 : 280;
      const romGradient = ctx.createLinearGradient(0, 0, 0, fillHeight);
      romGradient.addColorStop(0, CHART_COLORS.romFillTop);
      romGradient.addColorStop(1, CHART_COLORS.romFillBottom);

      const srKitChartOverlay = {
        id: 'srKitChartOverlay',
        afterDatasetsDraw(chart) {
          const { ctx: c, chartArea, scales } = chart;
          if (!chartArea || !scales.yRom) return;

          // Edge-to-edge dashed target reference line + compact right-aligned label pill
          const targetY = scales.yRom.getPixelForValue(targetRom);
          if (targetY >= chartArea.top - 4 && targetY <= chartArea.bottom + 4) {
            c.save();
            c.beginPath();
            c.setLineDash([6, 4]);
            c.lineWidth = 1.5;
            c.strokeStyle = CHART_COLORS.target;
            c.moveTo(chartArea.left, targetY);
            c.lineTo(chartArea.right, targetY);
            c.stroke();
            c.setLineDash([]);

            const pillText = isNarrow ? `${targetRom}%` : `Target ${targetRom}%`;
            c.font = `600 ${isNarrow ? 9.5 : 10.5}px "IBM Plex Sans", sans-serif`;
            const tw = c.measureText(pillText).width;
            const px = 5;
            const ph = 16;
            const bx = chartArea.right - tw - px * 2 - 4;
            const by = Math.max(chartArea.top + 2, targetY - ph - 4);
            c.fillStyle = CHART_COLORS.targetBg;
            c.strokeStyle = 'rgba(154, 52, 18, 0.35)';
            c.lineWidth = 1;
            c.beginPath();
            if (typeof c.roundRect === 'function') {
              c.roundRect(bx, by, tw + px * 2, ph, 4);
            } else {
              c.rect(bx, by, tw + px * 2, ph);
            }
            c.fill();
            c.stroke();
            c.fillStyle = CHART_COLORS.target;
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillText(pillText, bx + px, by + ph / 2 + 0.5);
            c.restore();
          }

          // Inline ROM% value labels above points so mobile users need zero hovering
          if (!showPointLabels) return;
          const romMeta = chart.getDatasetMeta(1);
          if (!romMeta || !romMeta.data) return;
          c.save();
          c.font = `700 ${isNarrow ? 10 : 11}px "IBM Plex Sans", sans-serif`;
          c.textAlign = 'center';
          c.textBaseline = 'bottom';
          romMeta.data.forEach((pt, idx) => {
            const val = romData[idx];
            if (val === undefined || val === null) return;
            const nearTarget = Math.abs(val - targetRom) <= 11 && val <= targetRom;
            const ly = nearTarget ? pt.y + 12 : Math.max(chartArea.top + 13, pt.y - 9);
            if (nearTarget) c.textBaseline = 'top';
            else c.textBaseline = 'bottom';
            const label = `${val}%`;
            // Crisp white halo keeps value legible over gradient/grid lines
            c.lineWidth = 3;
            c.strokeStyle = '#FFFFFF';
            c.strokeText(label, pt.x, ly);
            c.fillStyle = val >= targetRom ? CHART_COLORS.romDone : CHART_COLORS.rom;
            c.fillText(label, pt.x, ly);
          });
          c.restore();
        }
      };

      const pointBgColors = romData.map((val, idx) => {
        if (idx === romData.length - 1) {
          return val >= targetRom ? CHART_COLORS.romDone : CHART_COLORS.rom;
        }
        return CHART_COLORS.point;
      });
      const pointBorderColors = romData.map(val => (val >= targetRom ? CHART_COLORS.romDone : CHART_COLORS.rom));

      chartInstance = new Chart(ctx, {
        plugins: [srKitChartOverlay],
        data: {
          labels: labels.length ? labels : ['Belum ada sesi'],
          datasets: [
            {
              type: 'bar',
              label: isNarrow ? 'Durasi (m)' : 'Durasi (Menit)',
              data: durationData.length ? durationData : [0],
              backgroundColor: CHART_COLORS.bar,
              hoverBackgroundColor: CHART_COLORS.barHover,
              borderColor: CHART_COLORS.barBorder,
              borderWidth: 1,
              borderRadius: { topLeft: 4, topRight: 4 },
              borderSkipped: 'bottom',
              maxBarThickness: isNarrow ? 22 : 34,
              categoryPercentage: isNarrow ? 0.68 : 0.56,
              barPercentage: 0.78,
              yAxisID: 'yDuration',
              order: 2
            },
            {
              type: 'line',
              label: isNarrow ? 'ROM %' : 'Capaian ROM (%)',
              data: romData.length ? romData : [0],
              borderColor: CHART_COLORS.rom,
              backgroundColor: romGradient,
              borderWidth: isNarrow ? 2.25 : 2.5,
              pointBackgroundColor: pointBgColors,
              pointBorderColor: pointBorderColors,
              pointBorderWidth: 2.25,
              pointRadius: isNarrow ? 4.5 : 5.5,
              pointHoverRadius: 7,
              tension: 0.32,
              fill: true,
              yAxisID: 'yRom',
              order: 1
            }
          ]
        },
        options: {
          animation: false,
          responsive: true,
          maintainAspectRatio: false,
          layout: {
            padding: { top: isNarrow ? 14 : 16, bottom: 2, left: 0, right: isNarrow ? 2 : 6 }
          },
          interaction: {
            mode: 'index',
            intersect: false
          },
          plugins: {
            legend: {
              display: false
            },
            tooltip: {
              backgroundColor: CHART_COLORS.ink,
              titleFont: { family: "'IBM Plex Sans', sans-serif", size: 12, weight: '600' },
              bodyFont: { family: "'IBM Plex Sans', sans-serif", size: 11.5 },
              padding: 12,
              cornerRadius: 8,
              displayColors: true,
              boxPadding: 5,
              callbacks: {
                title(items) {
                  const idx = items[0]?.dataIndex ?? 0;
                  const log = displayLogs[idx];
                  if (!log) return items[0]?.label || '';
                  const t = formatLocalTime(log.createdAt);
                  const datePart = formatFullDate(log.date);
                  return t ? `${datePart} · ${t} WIB (${log.session})` : `${datePart} (${log.session})`;
                },
                label(context) {
                  if (context.dataset.yAxisID === 'yDuration') {
                    return ` Durasi: ${context.parsed.y} menit`;
                  }
                  const gap = context.parsed.y - targetRom;
                  const gapNote = gap >= 0 ? ` (tercapai +${gap}%)` : ` (kurang ${Math.abs(gap)}% dari target)`;
                  return ` ROM: ${context.parsed.y}%${gapNote}`;
                }
              }
            }
          },
          scales: {
            x: {
              offset: true,
              grid: { display: false },
              border: { color: CHART_COLORS.grid },
              ticks: {
                color: CHART_COLORS.muted,
                maxRotation: 0,
                autoSkip: isNarrow || displayLogs.length > 10,
                maxTicksLimit: isNarrow ? 4 : 10,
                padding: 6,
                font: {
                  family: "'IBM Plex Sans', sans-serif",
                  size: isNarrow ? 10 : 11,
                  weight: '500'
                }
              }
            },
            yDuration: {
              type: 'linear',
              position: 'left',
              beginAtZero: true,
              border: { display: false },
              title: {
                display: !isNarrow,
                text: 'Menit',
                color: CHART_COLORS.muted,
                font: { weight: '600', size: 11 }
              },
              min: 0,
              max: durationAxisMax,
              ticks: {
                color: CHART_COLORS.muted,
                stepSize: durationStep,
                maxTicksLimit: isNarrow ? 3 : 5,
                padding: isNarrow ? 4 : 6,
                font: { size: isNarrow ? 10 : 11 },
                callback(val) {
                  return isNarrow ? `${val}m` : val;
                }
              },
              grid: {
                color: CHART_COLORS.grid,
                tickLength: 0
              }
            },
            yRom: {
              type: 'linear',
              position: 'right',
              beginAtZero: true,
              border: { display: false },
              title: {
                display: !isNarrow,
                text: 'ROM %',
                color: CHART_COLORS.rom,
                font: { weight: '600', size: 11 }
              },
              min: 0,
              max: 110,
              ticks: {
                color: CHART_COLORS.rom,
                stepSize: isNarrow ? 25 : 20,
                padding: isNarrow ? 4 : 6,
                font: { size: isNarrow ? 10 : 11, weight: '600' },
                callback(val) {
                  return val <= 100 ? val + '%' : '';
                }
              },
              grid: {
                drawOnChartArea: false,
                tickLength: 0
              }
            }
          }
        }
      });
    }

    function handleChartResize() {
      if (!activeChartCanvasId) return;
      clearTimeout(chartResizeTimer);
      chartResizeTimer = setTimeout(() => {
        if (activeChartCanvasId && document.getElementById(activeChartCanvasId)) {
          renderExerciseChart(activeChartCanvasId);
        }
      }, 150);
    }

    function setChartRange(range) {
      if (chartRange.value === range) return;
      chartRange.value = range;
      isChartSwitching.value = true;
      clearTimeout(chartSwitchTimer);
      const targetCanvas = isPatientRole.value ? 'patientPortalChartCanvas' : 'exerciseChartCanvas';
      nextTick(() => {
        renderExerciseChart(targetCanvas);
        chartSwitchTimer = setTimeout(() => {
          isChartSwitching.value = false;
        }, 120);
      });
    }

    function buildPortalUrl(patientId) {
      const origin = window.location.origin;
      const path = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
      return `${origin}${path}?p=${encodeURIComponent(patientId)}&qr=1`;
    }

    function rememberFocusAndMoveTo(dialogId) {
      if (document.activeElement instanceof HTMLElement) {
        focusStack.push(document.activeElement);
      }
      nextTick(() => {
        const dialog = document.getElementById(dialogId);
        if (!dialog) return;
        const focusable = dialog.querySelectorAll(FOCUSABLE_SELECTOR);
        if (focusable.length) {
          focusable[0].focus();
        }
      });
    }

    function restoreFocusIfNoModal() {
      const target = focusStack.pop();
      if (target && typeof target.focus === 'function' && document.contains(target)) {
        nextTick(() => target.focus());
      }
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
      rememberFocusAndMoveTo('qr-modal-dialog');
    }

    function closeQrModal() {
      isQrModalOpen.value = false;
      restoreFocusIfNoModal();
    }

    function copyQrUrl() {
      if (!qrPortalUrl.value) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(qrPortalUrl.value).then(() => {
          showToast('Tautan portal pasien disalin.', 'success');
        }).catch(() => {
          showToast(qrPortalUrl.value, 'info');
        });
      } else {
        showToast(qrPortalUrl.value, 'info');
      }
    }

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

    const targetGapText = computed(() => {
      const target = Number(selectedPatient.value?.targetRom) || 85;
      const avg = averageRom.value;
      if (!dailyLogs.value.length) return `Target terapis ${target}%`;
      if (avg >= target) return `Melampaui target ${target}% (+${avg - target}%)`;
      return `Kurang ${target - avg}% dari target ${target}%`;
    });

    const DAILY_AXIS_TARGET = 10;

    const normalizeDateIso = (raw) => {
      const s = String(raw || '').trim();
      const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
      return m ? m[1] : s;
    };

    const selectedDailyDate = ref(todayWibIso);

    const shiftIsoDate = (isoStr, deltaDays) => {
      const m = String(isoStr || todayWibIso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) return todayWibIso;
      const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
      d.setUTCDate(d.getUTCDate() + deltaDays);
      return d.toISOString().slice(0, 10);
    };

    const stepDailyDate = (deltaDays) => {
      const next = shiftIsoDate(selectedDailyDate.value, deltaDays);
      if (next > getTodayWibIso()) return;
      selectedDailyDate.value = next;
    };

    const resetDailyDateToToday = () => {
      selectedDailyDate.value = getTodayWibIso();
    };

    const jumpToLatestHardwareDate = () => {
      const last = latestHardwareSession.value;
      if (last && last.log && last.log.date) {
        selectedDailyDate.value = normalizeDateIso(last.log.date);
      }
    };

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

    const latestHardwareDateIso = computed(() => {
      const d = latestHardwareSession.value?.log?.date;
      return d ? normalizeDateIso(d) : '';
    });

    const isViewingTodayDaily = computed(() => {
      const cur = selectedDailyDate.value || getTodayWibIso();
      return cur >= getTodayWibIso();
    });

    const dailyTargetSummary = computed(() => {
      const targetIso = selectedDailyDate.value || getTodayWibIso();
      const sums = { fleksi: 0, ekstensi: 0, abduksi: 0, aduksi: 0, rotasi: 0 };
      let sessionCount = 0;
      let peakRomDeg = 0;
      let romSum = 0;
      let lastBattery = null;
      let lastStrokeProfile = '';
      let totalDurationMin = 0;
      let historicalTargetDurMin = 0;

      for (let i = 0; i < dailyLogs.value.length; i++) {
        const log = dailyLogs.value[i];
        if (normalizeDateIso(log.date) !== targetIso) continue;
        const hw = window.srKitApi.parseHardwareMetrics(log);
        if (!hw.isHardware) continue;
        sessionCount++;
        sums.fleksi += Number(hw.fleksiReps) || 0;
        sums.ekstensi += Number(hw.ekstensiReps) || 0;
        sums.abduksi += Number(hw.abduksiReps) || 0;
        sums.aduksi += Number(hw.aduksiReps) || 0;
        sums.rotasi += Number(hw.rotasiReps) || 0;
        if ((Number(hw.peakRomDeg) || 0) > peakRomDeg) peakRomDeg = Number(hw.peakRomDeg) || 0;
        romSum += Number(log.romPercentage) || 0;
        totalDurationMin += Number(log.durationMinutes) || 0;
        if (hw.targetDurationMin && Number(hw.targetDurationMin) >= 5) {
          historicalTargetDurMin = Math.min(60, Math.max(5, Number(hw.targetDurationMin)));
        }
        if (hw.watchBattery !== null && hw.watchBattery !== undefined) {
          lastBattery = hw.watchBattery;
        }
        if (hw.strokeProfile) {
          lastStrokeProfile = hw.strokeProfile;
        }
      }

      const defs = [
        { key: 'fleksi', label: 'Fleksi', reps: sums.fleksi },
        { key: 'ekstensi', label: 'Ekstensi', reps: sums.ekstensi },
        { key: 'abduksi', label: 'Abduksi', reps: sums.abduksi },
        { key: 'aduksi', label: 'Aduksi', reps: sums.aduksi },
        { key: 'rotasi', label: 'Rotasi', reps: sums.rotasi }
      ];

      let completedAxes = 0;
      let cappedTotal = 0;
      let totalReps = 0;

      const axes = defs.map((d) => {
        const isDone = d.reps >= DAILY_AXIS_TARGET;
        if (isDone) completedAxes++;
        cappedTotal += Math.min(d.reps, DAILY_AXIS_TARGET);
        totalReps += d.reps;
        return {
          key: d.key,
          label: d.label,
          reps: d.reps,
          target: DAILY_AXIS_TARGET,
          remaining: Math.max(0, DAILY_AXIS_TARGET - d.reps),
          progressPct: d.reps > 0 ? Math.min(100, Math.round((d.reps / DAILY_AXIS_TARGET) * 100)) : 0,
          statusKey: isDone ? 'done' : (d.reps > 0 ? 'progress' : 'pending'),
          statusLabel: isDone ? 'Terpenuhi' : (d.reps > 0 ? 'Proses' : 'Belum')
        };
      });

      const fulfilled = completedAxes === 5;
      const compliancePct = Math.round((cappedTotal / (5 * DAILY_AXIS_TARGET)) * 100);
      const statusBadgeText = `${completedAxes}/5 Sumbu Terpenuhi`;

      const isTodayIso = targetIso === getTodayWibIso();
      const isDeviceOwner = Boolean(
        activeDevicePatient.value &&
        selectedPatient.value &&
        String(activeDevicePatient.value.id) === String(selectedPatient.value.id)
      );
      const primaryDev = devices.value[0] || null;
      const activeTodayTargetMin = Math.max(5, Math.min(60, Number(
        isDeviceOwner
          ? (primaryDev?.defaultDurationMin || liveDevice.targetMin || customTimerMinutes.value || 5)
          : (selectedPatient.value?.defaultDurationMin || customTimerMinutes.value || 5)
      ) || 5));
      // Immutable historical target: past dates retain Target:<N>m recorded on that day
      const isHistoricalTarget = Boolean(!isTodayIso && historicalTargetDurMin >= 5);
      const targetDurationMin = isTodayIso
        ? activeTodayTargetMin
        : (isHistoricalTarget ? historicalTargetDurMin : activeTodayTargetMin);
      const isLiveActiveHere = Boolean(
        isTodayIso &&
        selectedPatient.value &&
        String(liveDevice.timerPatientId) === String(selectedPatient.value.id) &&
        (liveDevice.timerState === 'RUNNING' || liveDevice.timerState === 'PAUSED')
      );
      const liveSessionElapSec = isLiveActiveHere ? Math.max(0, Number(liveDevice.elapSec) || 0) : 0;
      const durationSec = Math.round(totalDurationMin * 60) + liveSessionElapSec;
      const durationMin = Math.floor(durationSec / 60);
      const extraDurationMin = Math.max(0, durationMin - targetDurationMin);
      const hasExtraDuration = extraDurationMin > 0;
      const durationRemainingSec = Math.max(0, targetDurationMin * 60 - durationSec);
      const durationRemainingMin = Math.ceil(durationRemainingSec / 60);
      const durationPct = Math.min(100, Math.round((durationSec * 100) / (targetDurationMin * 60)));
      const durationFulfilled = durationSec >= targetDurationMin * 60;

      return {
        dateIso: targetIso,
        isToday: isTodayIso,
        isHistoricalTarget,
        targetPerAxis: DAILY_AXIS_TARGET,
        sessionCount,
        completedAxes,
        totalAxes: 5,
        totalReps,
        peakRomDeg,
        avgRomPct: sessionCount > 0 ? Math.round(romSum / sessionCount) : 0,
        totalDurationMin,
        targetDurationMin,
        durationSec,
        durationMin,
        extraDurationMin,
        hasExtraDuration,
        durationRemainingSec,
        durationRemainingMin,
        durationPct,
        durationFulfilled,
        isLiveActiveHere,
        lastBattery,
        lastStrokeProfile,
        compliancePct,
        fulfilled,
        statusBadgeText,
        axes
      };
    });

    const STROKE_PROFILE_SPECS = {
      Berat: {
        label: 'Berat',
        romHint: '≥20°',
        shortSpec: 'Fleksi ≥20° · Ekstensi ≥12° · Abduksi ≥20° · Rotasi ≥25°',
        badgeClass: 'bg-rosemark-soft text-rosemark-ink border-rosemark/40'
      },
      Sedang: {
        label: 'Sedang',
        romHint: '≥35°',
        shortSpec: 'Fleksi ≥35° · Ekstensi ≥18° · Abduksi ≥35° · Rotasi ≥40°',
        badgeClass: 'bg-ambermark-soft text-ambermark-ink border-ambermark/40'
      },
      Ringan: {
        label: 'Ringan',
        romHint: '≥55°',
        shortSpec: 'Fleksi ≥55° · Ekstensi ≥28° · Abduksi ≥50° · Rotasi ≥55°',
        badgeClass: 'bg-brand-soft text-brand border-brand/30'
      }
    };

    function getStrokeShortHint(cat) {
      const spec = STROKE_PROFILE_SPECS[String(cat || '').trim()];
      return spec ? spec.romHint : '';
    }

    const activeStrokeProfileInfo = computed(() => {
      const fromDay = dailyTargetSummary.value.lastStrokeProfile;
      const fromLatest = latestHardwareSession.value?.hw?.strokeProfile || '';
      const fromPatient = String(selectedPatient.value?.strokeCategory || '').trim();
      const chosen = fromDay || fromLatest || (STROKE_PROFILE_SPECS[fromPatient] ? fromPatient : 'Sedang');
      const spec = STROKE_PROFILE_SPECS[chosen] || STROKE_PROFILE_SPECS.Sedang;
      return {
        name: chosen,
        label: spec.label,
        shortSpec: spec.shortSpec,
        badgeClass: spec.badgeClass,
        fromHardware: Boolean(fromDay || fromLatest)
      };
    });

    const latestMovementAxes = computed(() => dailyTargetSummary.value.axes);

    const maxAxisReps = computed(() => DAILY_AXIS_TARGET);

    const orderedDailyLogs = computed(() => {
      return [...dailyLogs.value].reverse();
    });

    const displayedDailyLogs = computed(() => {
      return orderedDailyLogs.value.slice(0, visibleLogLimit.value);
    });

    // Period recap state (Daily / Weekly 7d / Monthly / Custom) + A4 Print state
    const recapMode = ref('weekly'); // 'daily' | 'weekly' | 'monthly' | 'custom'
    const recapAnchorDate = ref(todayWibIso);
    const recapMonth = ref(todayWibIso.slice(0, 7));
    const recapCustomStart = ref(shiftIsoDate(todayWibIso, -6));
    const recapCustomEnd = ref(todayWibIso);
    const printRecapMode = ref('weekly');

    function setRecapMode(mode) {
      recapMode.value = mode;
      if (mode === 'daily') {
        recapAnchorDate.value = selectedDailyDate.value || getTodayWibIso();
      } else if (mode === 'monthly' && !recapMonth.value) {
        recapMonth.value = getTodayWibIso().slice(0, 7);
      }
    }

    function shiftMonthYm(ym, deltaMonths) {
      const m = String(ym || getTodayWibIso().slice(0, 7)).match(/^(\d{4})-(\d{2})$/);
      const y = m ? Number(m[1]) : Number(getTodayWibIso().slice(0, 4));
      const mo = m ? (Number(m[2]) - 1) : (Number(getTodayWibIso().slice(5, 7)) - 1);
      const d = new Date(Date.UTC(y, mo + deltaMonths, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    }

    const canStepRecapForward = computed(() => {
      const today = getTodayWibIso();
      if (recapMode.value === 'monthly') {
        return recapMonth.value < today.slice(0, 7);
      }
      if (recapMode.value === 'custom') return false;
      return recapAnchorDate.value < today;
    });

    function stepRecapPeriod(delta) {
      const today = getTodayWibIso();
      if (recapMode.value === 'monthly') {
        const nextYm = shiftMonthYm(recapMonth.value, delta);
        if (nextYm <= today.slice(0, 7)) recapMonth.value = nextYm;
        return;
      }
      const stepDays = recapMode.value === 'weekly' ? (delta * 7) : delta;
      const nextIso = shiftIsoDate(recapAnchorDate.value, stepDays);
      recapAnchorDate.value = nextIso > today ? today : nextIso;
    }

    function resetRecapToCurrent() {
      const today = getTodayWibIso();
      recapAnchorDate.value = today;
      recapMonth.value = today.slice(0, 7);
      recapCustomStart.value = shiftIsoDate(today, -6);
      recapCustomEnd.value = today;
    }

    function computeRecapForMode(mode) {
      const today = getTodayWibIso();
      const isOwner = Boolean(
        activeDevicePatient.value &&
        selectedPatient.value &&
        String(activeDevicePatient.value.id) === String(selectedPatient.value.id)
      );
      const primaryDev = devices.value[0] || null;
      const activeDur = Math.max(5, Math.min(60, Number(
        isOwner
          ? (primaryDev?.defaultDurationMin || liveDevice.targetMin || customTimerMinutes.value || 5)
          : (selectedPatient.value?.defaultDurationMin || customTimerMinutes.value || 5)
      ) || 5));
      const isLiveToday = Boolean(
        selectedPatient.value &&
        String(liveDevice.timerPatientId) === String(selectedPatient.value.id) &&
        (liveDevice.timerState === 'RUNNING' || liveDevice.timerState === 'PAUSED')
      );
      const liveExtraMin = isLiveToday ? Math.floor((Number(liveDevice.elapSec) || 0) / 60) : 0;
      return window.srKitReport.buildPeriodRecap(dailyLogs.value, {
        mode,
        anchorIso: mode === 'daily' ? (selectedDailyDate.value || recapAnchorDate.value) : recapAnchorDate.value,
        todayIso: today,
        monthYm: recapMonth.value,
        customStartIso: recapCustomStart.value,
        customEndIso: recapCustomEnd.value,
        fallbackTargetMin: Number(selectedPatient.value?.defaultDurationMin) || activeDur,
        todayTargetMin: activeDur,
        liveTodayExtraMin: liveExtraMin,
        parseHw: (log) => window.srKitApi.parseHardwareMetrics(log)
      });
    }

    const periodRecap = computed(() => computeRecapForMode(recapMode.value));
    const printPeriodRecap = computed(() => computeRecapForMode(printRecapMode.value));

    const printGeneratedAt = ref('');
    const printDocNumber = computed(() => window.srKitReport.docNumber(selectedPatient.value?.id));
    const printMovementRows = computed(() => window.srKitReport.buildMovementRows(dailyTargetSummary.value.axes));
    const printTotalReps = computed(() => window.srKitReport.totalReps(printMovementRows.value));
    const printLastSessionDate = computed(() => {
      const last = orderedDailyLogs.value[0];
      return last ? formatFullDate(last.date) : '-';
    });
    const printTargetDelta = computed(() => {
      if (!dailyLogs.value.length) return 'Belum ada data';
      const target = Number(selectedPatient.value?.targetRom) || 85;
      const diff = averageRom.value - target;
      return (diff >= 0 ? '+' : '') + diff + '% dari target';
    });
    const printSessionRows = computed(() => {
      const filtered = [...(printPeriodRecap.value.periodLogs || [])].reverse();
      return window.srKitReport.buildSessionRows(
        filtered,
        log => window.srKitApi.parseHardwareMetrics(log),
        formatFullDate,
        formatLocalTime
      );
    });

    function showMoreLogs() {
      visibleLogLimit.value = Math.min(orderedDailyLogs.value.length, visibleLogLimit.value + 10);
    }

    function showAllLogs() {
      visibleLogLimit.value = orderedDailyLogs.value.length;
    }

    function collapseLogs() {
      visibleLogLimit.value = 10;
    }

    function parseLogHw(log) {
      return window.srKitApi.parseHardwareMetrics(log);
    }

    function formatConciseSummary(log) {
      const hw = window.srKitApi.parseHardwareMetrics(log);
      if (hw.isHardware) {
        const parts = [
          `F:${hw.fleksiReps}`,
          `E:${hw.ekstensiReps}`,
          `Ab:${hw.abduksiReps}`,
          `Ad:${hw.aduksiReps}`,
          `R:${hw.rotasiReps}`
        ].join('  ');
        const bat = hw.watchBattery !== null ? `Baterai ${hw.watchBattery}%` : '';
        const profileText = hw.strokeProfile ? `Profil ${hw.strokeProfile}` : '';
        const durationText = hw.targetDurationMin > 0 && hw.durationPct !== null
          ? `Durasi ${Number(log.durationMinutes) || 0}/${hw.targetDurationMin}m (${hw.durationPct}%)`
          : `Durasi ${Number(log.durationMinutes) || 0} mnt`;
        const sessionRepsTotal = (Number(hw.fleksiReps) || 0) + (Number(hw.ekstensiReps) || 0) +
          (Number(hw.abduksiReps) || 0) + (Number(hw.aduksiReps) || 0) + (Number(hw.rotasiReps) || 0);
        const sessionCapped = Math.min(Number(hw.fleksiReps) || 0, DAILY_AXIS_TARGET) +
          Math.min(Number(hw.ekstensiReps) || 0, DAILY_AXIS_TARGET) +
          Math.min(Number(hw.abduksiReps) || 0, DAILY_AXIS_TARGET) +
          Math.min(Number(hw.aduksiReps) || 0, DAILY_AXIS_TARGET) +
          Math.min(Number(hw.rotasiReps) || 0, DAILY_AXIS_TARGET);
        const movePct = Math.round((sessionCapped * 100) / (5 * DAILY_AXIS_TARGET));
        return {
          isHardware: true,
          axesText: parts,
          peakText: `Puncak ${hw.peakRomDeg || 0}°`,
          complianceText: `Target ${sessionRepsTotal}/50 (${movePct}%)`,
          profileText,
          durationText,
          batteryText: bat
        };
      }
      return {
        isHardware: false,
        text: log.notes || 'Evaluasi klinis manual'
      };
    }

    function clearRefreshTimer() {
      if (modalRefreshTimer) {
        clearInterval(modalRefreshTimer);
        modalRefreshTimer = null;
      }
    }

    function switchLoginRoleTab(tab) {
      loginRoleTab.value = tab;
      loginError.value = '';
      if (tab === 'pasien' && qrTargetPatientId.value && !loginForm.identifier) {
        loginForm.identifier = qrTargetPatientId.value;
      }
    }

    function quickLogin(roleType) {
      loginError.value = '';
      if (roleType === 'perawat') {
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
      loginError.value = '';
      if (!loginForm.identifier.trim() || !loginForm.password) {
        loginError.value = 'Masukkan ID Pasien atau Email beserta kata sandi.';
        return;
      }

      isLoading.value = true;
      try {
        const result = await window.srKitApi.login(loginForm.identifier, loginForm.password);
        if (result && result.success && result.user) {
          currentUser.value = result.user;
          showToast(`Masuk sebagai ${result.user.name}.`, 'success');
          await enterAuthenticatedView();
        } else {
          loginError.value = (result && result.message) || 'ID Pasien, Email, atau kata sandi tidak cocok.';
        }
      } catch (err) {
        loginError.value = 'Tidak dapat terhubung ke layanan masuk. Periksa koneksi internet Anda lalu coba kembali.';
      } finally {
        isLoading.value = false;
      }
    }

    function strokeCategoryToProfileNum(cat) {
      const s = String(cat || '').trim().toLowerCase();
      if (s === 'berat') return 0;
      if (s === 'ringan') return 2;
      return 1;
    }

    function formatTimerMMSS(totalSec) {
      const s = Math.max(0, Math.floor(Number(totalSec) || 0));
      const mm = Math.floor(s / 60);
      const ss = s % 60;
      return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    }

    function sumTodayHardwareMinutes(logs, targetIso = getTodayWibIso()) {
      let total = 0;
      for (let i = 0; i < (logs || []).length; i++) {
        const log = logs[i];
        if (normalizeDateIso(log.date) !== targetIso) continue;
        const hw = window.srKitApi.parseHardwareMetrics(log);
        if (!hw.isHardware) continue;
        total += Number(log.durationMinutes) || 0;
      }
      return total;
    }

    async function fetchActiveDeviceTodayDuration(patientId) {
      const pid = String(patientId || '').trim();
      if (!pid || !window.srKitApi || typeof window.srKitApi.getDailyLogs !== 'function') return;
      activeDeviceTodayPatientId = pid;
      const todayIso = getTodayWibIso();
      try {
        const logs = await window.srKitApi.getDailyLogs(pid);
        if (activeDeviceTodayPatientId !== pid) return;
        activeDeviceTodayDurMin.value = sumTodayHardwareMinutes(logs, todayIso);
        activeDeviceTodayDateIso.value = todayIso;
      } catch (e) {
        // Offline-safe fallback
      }
    }

    const liveDurationProgress = computed(() => {
      const primaryDev = devices.value[0] || null;
      const activeTarget = (liveDevice.timerState === 'RUNNING' || liveDevice.timerState === 'PAUSED' || liveDevice.timerState === 'DONE')
        ? (Number(liveDevice.targetMin) || Number(customTimerMinutes.value) || 5)
        : (Number(customTimerMinutes.value) || Number(primaryDev?.defaultDurationMin) || Number(liveDevice.targetMin) || 5);
      const targetMin = Math.max(5, Math.min(60, activeTarget));
      const totalSec = targetMin * 60;
      const activePid = activeDevicePatient.value ? String(activeDevicePatient.value.id) : '';
      const viewingActiveToday = Boolean(
        activePid &&
        selectedPatient.value &&
        String(selectedPatient.value.id) === activePid &&
        isViewingTodayDaily.value
      );
      const dailyBaseMin = viewingActiveToday
        ? (Number(dailyTargetSummary.value.totalDurationMin) || 0)
        : (activeDeviceTodayDateIso.value === getTodayWibIso() && activeDeviceTodayPatientId === activePid
          ? (Number(activeDeviceTodayDurMin.value) || 0)
          : 0);
      const sessionElapSec = (liveDevice.timerState === 'RUNNING' || liveDevice.timerState === 'PAUSED')
        ? Math.max(0, Number(liveDevice.elapSec) || 0)
        : 0;
      const elapSec = Math.round(dailyBaseMin * 60) + sessionElapSec;
      const remTodaySec = Math.max(0, totalSec - elapSec);
      const pct = Math.min(100, Math.round((elapSec * 100) / totalSec));
      const fulfilled = elapSec >= totalSec;
      return {
        targetMin,
        totalSec,
        dailyBaseMin: Math.round(dailyBaseMin),
        sessionElapSec,
        elapSec,
        remTodaySec,
        pct,
        fulfilled
      };
    });

    const activeDevicePatient = computed(() => {
      const primaryDevice = devices.value[0] || null;
      const liveId = liveDevice.timerPatientId || (primaryDevice && primaryDevice.assignedPatientId) || '';
      if (liveId) {
        const found = patients.value.find(p => String(p.id) === String(liveId));
        if (found) return found;
        if (primaryDevice && String(primaryDevice.assignedPatientId) === String(liveId)) {
          return {
            id: primaryDevice.assignedPatientId,
            name: primaryDevice.assignedPatientName || liveId,
            strokeCategory: 'Sedang',
            targetRom: 85
          };
        }
      }
      return patients.value[0] || null;
    });

    function isAssignedPatient(patient) {
      if (!patient || !activeDevicePatient.value) return false;
      return String(patient.id) === String(activeDevicePatient.value.id);
    }

    const isTimerLocked = computed(() => (
      liveDevice.timerState === 'RUNNING' || liveDevice.timerState === 'PAUSED'
    ));

    const isPatientAssignedToStation = computed(() => {
      if (!selectedPatient.value || !liveDevice.timerPatientId) return true;
      return String(liveDevice.timerPatientId) === String(selectedPatient.value.id);
    });

    async function persistTimerDuration(dur, targetPid = '') {
      isSavingTimer.value = true;
      try {
        const res = await window.srKitApi.updateMyTimer(dur, targetPid);
        if (selectedPatient.value && String(selectedPatient.value.id) === String(targetPid || selectedPatient.value.id)) {
          selectedPatient.value.defaultDurationMin = dur;
        }
        if (devices.value.length && (!targetPid || String(devices.value[0].assignedPatientId) === String(targetPid))) {
          devices.value[0].defaultDurationMin = dur;
        }
        return res;
      } catch (e) {
        if (e && e.authRequired) {
          await handleLogout(true);
          return null;
        }
        showToast((e && e.message) || 'Gagal menyimpan durasi timer.', 'warning', 3200);
        return null;
      } finally {
        isSavingTimer.value = false;
      }
    }

    async function selectTimerPreset(min) {
      if (isTimerLocked.value) {
        showToast('Selesaikan timer yang sedang berjalan terlebih dahulu untuk mengganti durasi.', 'warning', 3600);
        return;
      }
      const val = Math.min(60, Math.max(5, Number(min) || 5));
      customTimerMinutes.value = val;
      const targetPid = isPatientRole.value
        ? String(selectedPatient.value?.id || currentUser.value?.patientId || '')
        : String(activeDevicePatient.value?.id || selectedPatient.value?.id || '');
      if (liveDevice.connected && liveDevice.deviceOnline && (!isPatientRole.value || isPatientAssignedToStation.value)) {
        sendDeviceTimerCmd('SET_DURATION', val);
      }
      const saved = await persistTimerDuration(val, targetPid);
      if (saved && saved.updated) {
        showToast(`Durasi timer disimpan ke ${val} menit.`, 'success', 2400);
      }
    }

    async function applyCustomTimerDuration() {
      await selectTimerPreset(customTimerMinutes.value);
    }

    function dismissAssignNotice() {
      if (window.srKitMqtt) {
        window.srKitMqtt.clearPendingAssignNotice();
      }
    }

    async function loadDevicesAndLiveConfig() {
      try {
        if (!isPatientRole.value) {
          devices.value = await window.srKitApi.getDevices();
          const primary = devices.value[0];
          if (primary && primary.assignedPatientId) {
            selectedAssignPatientId.value = primary.assignedPatientId;
            if (primary.defaultDurationMin) {
              customTimerMinutes.value = Math.min(60, Math.max(5, Number(primary.defaultDurationMin) || 5));
            }
          } else if (patients.value[0]) {
            selectedAssignPatientId.value = patients.value[0].id;
          }
        }
      } catch (e) {
        // Keep local fallback intact
      }

      try {
        const cfg = await window.srKitApi.getMqttConfig();
        if (window.srKitMqtt) {
          if (!unsubMqtt) {
            unsubMqtt = window.srKitMqtt.subscribe((snap) => {
              const prevState = lastLiveTimerState;
              Object.assign(liveDevice, snap);
              lastLiveTimerState = snap.timerState || 'IDLE';
              if (snap.targetMin >= 5 && snap.targetMin <= 60 && snap.targetMin !== lastRemoteTargetMin) {
                lastRemoteTargetMin = snap.targetMin;
                customTimerMinutes.value = snap.targetMin;
              }
              if (snap.timerPatientId && snap.timerPatientId !== activeDeviceTodayPatientId) {
                if (!selectedPatient.value || String(selectedPatient.value.id) !== String(snap.timerPatientId)) {
                  fetchActiveDeviceTodayDuration(snap.timerPatientId);
                } else {
                  activeDeviceTodayPatientId = snap.timerPatientId;
                }
              }
              if (snap.timerState === 'DONE' && (prevState === 'RUNNING' || prevState === 'PAUSED')) {
                clearPostDoneTimers();
                const donePid = String(snap.timerPatientId || activeDevicePatient.value?.id || '');
                const viewingDonePatient = Boolean(
                  donePid && selectedPatient.value && String(selectedPatient.value.id) === donePid
                );
                if (viewingDonePatient) {
                  showToast('Sesi selesai. Memperbarui riwayat latihan...', 'info', 3000);
                }
                const prevLogCount = viewingDonePatient ? dailyLogs.value.length : -1;
                postDoneRefreshTimer = setTimeout(async () => {
                  postDoneRefreshTimer = null;
                  if (viewingDonePatient && selectedPatient.value && String(selectedPatient.value.id) === donePid) {
                    await refreshSelectedPatientLogs(true);
                    if (dailyLogs.value.length > prevLogCount) {
                      showToast('Riwayat sesi terbaru berhasil dimuat.', 'success', 2800);
                    } else {
                      // Jaring pengaman bila penulisan ke server masih berjalan (>3,5 detik)
                      postDoneRetryTimer = setTimeout(async () => {
                        postDoneRetryTimer = null;
                        if (selectedPatient.value && String(selectedPatient.value.id) === donePid) {
                          await refreshSelectedPatientLogs(true);
                          if (dailyLogs.value.length > prevLogCount) {
                            showToast('Riwayat sesi terbaru berhasil dimuat.', 'success', 2800);
                          }
                        }
                      }, 5000);
                    }
                  } else if (donePid) {
                    fetchActiveDeviceTodayDuration(donePid);
                  }
                }, 3500);
              }
              if (snap.pendingAssignStatus === 'accepted' || snap.pendingAssignStatus === 'rejected' || snap.pendingAssignStatus === 'timeout') {
                const key = `${snap.pendingAssignSeq}-${snap.pendingAssignStatus}`;
                if (key !== lastNotifiedAssignKey) {
                  lastNotifiedAssignKey = key;
                  if (snap.pendingAssignStatus === 'accepted') {
                    showToast(snap.pendingAssignMessage || 'Pergantian pasien diterima di Station.', 'success', 4800);
                    const acceptedPid = snap.pendingAssignTargetId || selectedAssignPatientId.value;
                    selectedAssignPatientId.value = acceptedPid;
                    if (acceptedPid) {
                      fetchActiveDeviceTodayDuration(acceptedPid);
                    }
                    if (!isPatientRole.value && acceptedPid && window.srKitApi.isLiveMode()) {
                      window.srKitApi.assignDevicePatient({
                        deviceId: liveDevice.deviceId || 'st-01',
                        patientId: acceptedPid,
                        defaultDurationMin: Math.min(60, Math.max(5, Number(customTimerMinutes.value) || 5))
                      }).then((updatedDev) => {
                        devices.value = [updatedDev];
                      }).catch(() => {});
                    }
                  } else if (snap.pendingAssignStatus === 'rejected') {
                    showToast(snap.pendingAssignMessage || 'Pergantian pasien ditolak di Station.', 'warning', 4800);
                  } else {
                    showToast(snap.pendingAssignMessage || 'Waktu konfirmasi di layar Station habis.', 'warning', 4800);
                  }
                }
              }
            });
          }
          window.srKitMqtt.connect(cfg);
        }
      } catch (e) {
        // Offline-safe fallback
      }
      if (!isPatientRole.value && activeDevicePatient.value && activeDevicePatient.value.id) {
        fetchActiveDeviceTodayDuration(activeDevicePatient.value.id);
      }
    }

    async function requestAssignPatient(patient, durationMin = 5) {
      if (!patient || !patient.id || isPatientRole.value) return;
      const dur = Math.min(60, Math.max(5, Number(durationMin) || 5));
      isAssigningDevice.value = true;
      try {
        if (window.srKitMqtt && liveDevice.connected) {
          const seq = window.srKitMqtt.sendPatientAssign({
            patientId: patient.id,
            name: patient.name,
            strokeProfile: strokeCategoryToProfileNum(patient.strokeCategory),
            targetRom: Number(patient.targetRom) || 85,
            defaultDurationMin: dur,
            assignedBy: currentUser.value ? currentUser.value.name : 'Perawat'
          });
          if (seq !== null) {
            showToast(`Permintaan ganti ke ${patient.id} dikirim. Konfirmasi Terima / Tolak di layar Station.`, 'info', 5200);
          }
        } else {
          if (window.srKitApi.isLiveMode()) {
            try {
              const updatedDev = await window.srKitApi.assignDevicePatient({
                deviceId: liveDevice.deviceId || 'st-01',
                patientId: patient.id,
                defaultDurationMin: dur
              });
              devices.value = [updatedDev];
            } catch (saveErr) {
              showToast(saveErr.message || 'Gagal memperbarui penugasan alat.', 'warning', 4200);
            }
          }
          showToast('Alat belum terhubung daring. Pilih atau ganti pasien langsung di layar Station.', 'warning', 4500);
        }
      } finally {
        isAssigningDevice.value = false;
      }
    }

    async function submitDeviceAssignFromCard() {
      const target = patients.value.find(p => String(p.id) === String(selectedAssignPatientId.value));
      if (!target) {
        showToast('Pilih pasien tujuan terlebih dahulu.', 'warning');
        return;
      }
      await requestAssignPatient(target, customTimerMinutes.value);
    }

    function sendDeviceTimerCmd(cmd, minutes = 0) {
      const upperCmd = String(cmd || '').toUpperCase();
      if (upperCmd === 'SET_DURATION' && isTimerLocked.value) {
        showToast('Selesaikan timer aktif terlebih dahulu untuk mengganti durasi.', 'warning', 3600);
        return;
      }
      if (isPatientRole.value) {
        if (!liveDevice.canControlTimer) {
          showToast('Kontrol timer langsung sedang tidak tersedia.', 'warning', 3500);
          return;
        }
        if (liveDevice.timerPatientId && selectedPatient.value &&
            String(liveDevice.timerPatientId) !== String(selectedPatient.value.id)) {
          showToast(`Station saat ini sedang dipakai oleh ${liveDevice.timerPatientId}.`, 'warning', 4000);
          return;
        }
      }
      const targetPid = isPatientRole.value
        ? String(selectedPatient.value?.id || currentUser.value?.patientId || '')
        : (activeDevicePatient.value ? activeDevicePatient.value.id : '');
      if (!window.srKitMqtt || !liveDevice.connected || !liveDevice.deviceOnline) {
        showToast('Station belum terhubung langsung. Tekan Mulai pada layar Station.', 'warning', 4000);
        return;
      }
      const reqMin = Math.min(60, Math.max(5, Number(minutes || customTimerMinutes.value) || 5));
      const seq = window.srKitMqtt.sendTimerCommand(upperCmd, targetPid, reqMin);
      if (seq !== null) {
        const labels = {
          START: `Perintah mulai sesi ${reqMin} menit dikirim.`,
          PAUSE: 'Perintah jeda sesi dikirim ke Station.',
          RESUME: 'Perintah lanjutkan sesi dikirim ke Station.',
          STOP_SAVE: 'Perintah selesai & simpan sesi dikirim ke Station.',
          EXTEND_MIN: `Perintah tambah +${Number(minutes) || 5} menit dikirim.`,
          SET_DURATION: `Durasi timer diatur ke ${reqMin} menit.`
        };
        showToast(labels[upperCmd] || 'Perintah sesi dikirim.', 'info', 2500);
      }
    }

    async function enterAuthenticatedView() {
      visibleLogLimit.value = 10;
      await loadPatients();
      await loadDevicesAndLiveConfig();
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
        if (own.defaultDurationMin) {
          customTimerMinutes.value = Math.min(60, Math.max(5, Number(own.defaultDurationMin) || 5));
        }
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
      clearPostDoneTimers();
      destroyChart();
      isPatientModalOpen.value = false;
      isAddPatientModalOpen.value = false;
      isEditPatientModalOpen.value = false;
      isQrModalOpen.value = false;
      isConfigModalOpen.value = false;
      isStaffModalOpen.value = false;
      staffUsers.value = [];
      staffError.value = '';
      resetPwTarget.value = null;
      resetPwValue.value = '';
      patients.value = [];
      selectedPatient.value = null;
      qrModalPatient.value = null;
      dailyLogs.value = [];
      searchQuery.value = '';
      filterCategory.value = 'Semua';
      selectedDailyDate.value = getTodayWibIso();
      modalActiveTab.value = 'summary';
      portalError.value = '';
      dashboardError.value = '';
      showLoginPassword.value = false;
      focusStack.length = 0;

      await window.srKitApi.logout();
      if (window.location.search && window.history && window.history.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      qrTargetPatientId.value = '';
      if (window.srKitMqtt) {
        window.srKitMqtt.disconnect();
      }
      devices.value = [];
      selectedAssignPatientId.value = '';
      lastNotifiedAssignKey = '';
      activeDeviceTodayDurMin.value = 0;
      activeDeviceTodayDateIso.value = '';
      activeDeviceTodayPatientId = '';
      lastLiveTimerState = 'IDLE';
      clearPostDoneTimers();
      currentUser.value = null;
      currentView.value = 'login';
      loginForm.password = '';
      loginForm.identifier = qrTargetPatientId.value || '';
      showToast(expired ? 'Sesi berakhir. Silakan login kembali.' : 'Anda telah keluar dari sistem.', 'info');
    }

    async function loadPatients() {
      isLoading.value = true;
      dashboardError.value = '';
      try {
        patients.value = await window.srKitApi.getPatients();
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        dashboardError.value = err.message || 'Gagal memuat daftar pasien. Periksa koneksi internet Anda lalu coba lagi.';
        showToast(dashboardError.value, 'error');
      } finally {
        isLoading.value = false;
      }
    }

    async function loadDailyLogsForTarget(patientId, canvasId) {
      isLogsLoading.value = true;
      portalError.value = '';
      try {
        dailyLogs.value = await window.srKitApi.getDailyLogs(patientId);
        if (activeDevicePatient.value && String(activeDevicePatient.value.id) === String(patientId)) {
          const todayIso = getTodayWibIso();
          activeDeviceTodayDurMin.value = sumTodayHardwareMinutes(dailyLogs.value, todayIso);
          activeDeviceTodayDateIso.value = todayIso;
          activeDeviceTodayPatientId = String(patientId);
        }
        nextTick(() => {
          renderExerciseChart(canvasId);
        });
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        portalError.value = err.message || 'Gagal memuat riwayat sesi latihan. Silakan coba lagi.';
        showToast(portalError.value, 'error');
      } finally {
        isLogsLoading.value = false;
      }
    }

    function retryPatientPortalLoad() {
      if (!selectedPatient.value) return;
      loadDailyLogsForTarget(selectedPatient.value.id, 'patientPortalChartCanvas');
    }

    function startAutoRefresh(canvasId) {
      clearRefreshTimer();
      if (isLiveApi.value) {
        modalRefreshTimer = setInterval(() => {
          if (document.hidden) return;
          const active = isPatientRole.value ? currentView.value === 'patient-portal' : isPatientModalOpen.value;
          if (active && selectedPatient.value) {
            refreshSelectedPatientLogs(true, canvasId);
          }
        }, 15000);
      }
    }

    function setModalTab(tab) {
      modalActiveTab.value = tab;
      if (tab === 'history') {
        nextTick(() => renderExerciseChart('exerciseChartCanvas'));
      }
    }

    async function openPatientDetail(patient) {
      if (!selectedPatient.value || String(selectedPatient.value.id) !== String(patient.id)) {
        dailyLogs.value = [];
        destroyChart();
      }
      selectedPatient.value = patient;
      visibleLogLimit.value = 10;
      selectedDailyDate.value = getTodayWibIso();
      modalActiveTab.value = 'summary';
      isPatientModalOpen.value = true;
      rememberFocusAndMoveTo('patient-detail-dialog');

      logForm.date = getTodayWibIso();
      logForm.durationMinutes = 5;
      logForm.romPercentage = 75;
      logForm.session = 'Pagi';
      logForm.notes = '';

      await loadDailyLogsForTarget(patient.id, 'exerciseChartCanvas');
      startAutoRefresh('exerciseChartCanvas');
    }

    async function refreshSelectedPatientLogs(silent = false, canvasId = null) {
      if (!selectedPatient.value) return;
      const targetCanvas = canvasId || (isPatientRole.value ? 'patientPortalChartCanvas' : 'exerciseChartCanvas');
      if (!silent) {
        isLogsLoading.value = true;
      }
      portalError.value = '';
      try {
        const logs = await window.srKitApi.getDailyLogs(selectedPatient.value.id);
        dailyLogs.value = logs;
        if (activeDevicePatient.value && String(activeDevicePatient.value.id) === String(selectedPatient.value.id)) {
          const todayIso = getTodayWibIso();
          activeDeviceTodayDurMin.value = sumTodayHardwareMinutes(logs, todayIso);
          activeDeviceTodayDateIso.value = todayIso;
          activeDeviceTodayPatientId = String(selectedPatient.value.id);
        }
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
          portalError.value = 'Gagal memperbarui data latihan. Periksa koneksi internet Anda lalu coba lagi.';
          showToast(portalError.value, 'error');
        }
      } finally {
        if (!silent) {
          isLogsLoading.value = false;
        }
      }
    }

    function closePatientDetail() {
      isPatientModalOpen.value = false;
      selectedPatient.value = null;
      portalError.value = '';
      destroyChart();
      clearRefreshTimer();
      restoreFocusIfNoModal();
    }

    async function submitDailyLog() {
      if (!selectedPatient.value || isPatientRole.value) return;
      if (!logForm.date || !logForm.durationMinutes) {
        showToast('Tanggal dan durasi latihan wajib diisi.', 'warning');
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
          notes: logForm.notes || 'Evaluasi klinis tambahan oleh Perawat',
          recordedBy: currentUser.value ? currentUser.value.name : 'Perawat',
          source: 'Catatan Perawat'
        });

        dailyLogs.value = await window.srKitApi.getDailyLogs(selectedPatient.value.id);
        if (modalActiveTab.value === 'history') {
          nextTick(() => {
            renderExerciseChart('exerciseChartCanvas');
          });
        }

        logForm.notes = '';
        showToast(`Rekap latihan ${selectedPatient.value.name} tersimpan.`, 'success');
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        showToast(err.message || 'Gagal menyimpan catatan latihan.', 'error');
      } finally {
        isSubmittingLog.value = false;
      }
    }

    function openAddPatientModal(autoAssign = false) {
      patientForm.name = '';
      patientForm.age = 55;
      patientForm.gender = 'Laki-laki';
      patientForm.strokeCategory = 'Sedang';
      patientForm.doctorInCharge = currentUser.value ? currentUser.value.name : 'dr. Farhan Malik, Sp.S';
      patientForm.exerciseStatus = 'Aktif';
      patientForm.targetRom = 85;
      patientForm.defaultDurationMin = 5;
      patientForm.patientPin = '123456';
      assignToDeviceAfterAdd.value = (autoAssign === true);
      isAddPatientModalOpen.value = true;
      rememberFocusAndMoveTo('add-patient-dialog');
    }

    function closeAddPatientModal() {
      isAddPatientModalOpen.value = false;
      restoreFocusIfNoModal();
    }

    async function submitNewPatient() {
      if (!patientForm.name.trim()) {
        showToast('Nama lengkap pasien wajib diisi.', 'warning');
        return;
      }

      isSubmittingPatient.value = true;
      try {
        const defaultDur = Math.min(60, Math.max(5, Number(patientForm.defaultDurationMin) || 5));
        const newPatient = await window.srKitApi.addPatient({
          name: patientForm.name.trim(),
          age: Number(patientForm.age),
          gender: patientForm.gender,
          strokeCategory: patientForm.strokeCategory,
          doctorInCharge: patientForm.doctorInCharge,
          exerciseStatus: patientForm.exerciseStatus,
          targetRom: Number(patientForm.targetRom),
          defaultDurationMin: defaultDur,
          patientPin: patientForm.patientPin || '123456'
        });

        patients.value.push(newPatient);
        const shouldAssignNow = assignToDeviceAfterAdd.value;
        selectedAssignPatientId.value = newPatient.id;
        closeAddPatientModal();
        showToast(
          `Pasien ${newPatient.id} (${newPatient.name}) terdaftar. PIN: ${newPatient.patientPin || '123456'}`,
          'success',
          5500
        );
        if (window.srKitMqtt && liveDevice.connected) {
          window.srKitMqtt.sendPatientsRefresh('PATIENT_ADDED');
        }
        if (shouldAssignNow) {
          await requestAssignPatient(newPatient, defaultDur);
        }
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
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
      rememberFocusAndMoveTo('edit-patient-dialog');
    }

    function closeEditPatientModal() {
      isEditPatientModalOpen.value = false;
      restoreFocusIfNoModal();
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
          patients.value[idx] = { ...patients.value[idx], ...updated };
        }
        if (selectedPatient.value && String(selectedPatient.value.id) === String(updated.id)) {
          selectedPatient.value = { ...selectedPatient.value, ...updated };
          nextTick(() => renderExerciseChart('exerciseChartCanvas'));
        }
        closeEditPatientModal();
        showToast(`Profil ${updated.name} diperbarui.`, 'success');
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        showToast(err.message || 'Gagal memperbarui profil pasien.', 'error');
      } finally {
        isUpdatingPatient.value = false;
      }
    }

    async function removePatient(patient) {
      const target = patient || selectedPatient.value;
      if (!target || !target.id || isPatientRole.value) return;
      if (isAssignedPatient(target)) {
        showToast(`Pasien ${target.id} sedang terpasang di Station. Ganti pasien aktif terlebih dahulu.`, 'warning', 4500);
        return;
      }
      if (!window.confirm(`Hapus pasien ${target.name} (${target.id}) beserta akun login dan seluruh riwayat latihannya? Tindakan ini tidak dapat dibatalkan.`)) {
        return;
      }
      try {
        await window.srKitApi.deletePatient(target.id);
        patients.value = patients.value.filter(p => String(p.id) !== String(target.id));
        if (selectedPatient.value && String(selectedPatient.value.id) === String(target.id)) {
          closePatientDetail();
        }
        if (String(selectedAssignPatientId.value) === String(target.id)) {
          selectedAssignPatientId.value = activeDevicePatient.value?.id || patients.value[0]?.id || '';
        }
        if (window.srKitMqtt && liveDevice.connected) {
          window.srKitMqtt.sendPatientsRefresh('PATIENT_DELETED');
        }
        showToast(`Pasien ${target.id} (${target.name}) dihapus.`, 'info', 4000);
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        showToast(err.message || 'Gagal menghapus pasien.', 'error', 4800);
      }
    }

    function openConfigModal() {
      return;
    }

    function closeConfigModal() {
      isConfigModalOpen.value = false;
      restoreFocusIfNoModal();
    }

    async function loadStaffUsers() {
      isStaffLoading.value = true;
      staffError.value = '';
      try {
        staffUsers.value = await window.srKitApi.getStaffUsers();
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        staffError.value = err.message || 'Gagal memuat daftar akun Perawat.';
      } finally {
        isStaffLoading.value = false;
      }
    }

    async function openStaffModal() {
      staffForm.name = '';
      staffForm.email = '';
      staffForm.role = 'Perawat';
      staffForm.password = '';
      showStaffPassword.value = false;
      resetPwTarget.value = null;
      resetPwValue.value = '';
      staffError.value = '';
      isStaffModalOpen.value = true;
      rememberFocusAndMoveTo('staff-modal-dialog');
      await loadStaffUsers();
    }

    function closeStaffModal() {
      isStaffModalOpen.value = false;
      resetPwTarget.value = null;
      resetPwValue.value = '';
      restoreFocusIfNoModal();
    }

    async function submitNewStaff() {
      staffError.value = '';
      if (!staffForm.name.trim() || !staffForm.email.trim()) {
        staffError.value = 'Nama lengkap dan email wajib diisi.';
        return;
      }
      if (!staffForm.password || staffForm.password.length < 6) {
        staffError.value = 'Kata sandi minimal 6 karakter.';
        return;
      }
      isSubmittingStaff.value = true;
      try {
        const created = await window.srKitApi.addStaffUser({
          name: staffForm.name.trim(),
          email: staffForm.email.trim(),
          role: staffForm.role,
          password: staffForm.password
        });
        staffUsers.value.push(created);
        staffForm.name = '';
        staffForm.email = '';
        staffForm.role = 'Perawat';
        staffForm.password = '';
        showToast(`Akun ${created.email} (${created.role}) ditambahkan.`, 'success', 4200);
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        staffError.value = err.message || 'Gagal menambahkan akun Perawat.';
        showToast(staffError.value, 'error');
      } finally {
        isSubmittingStaff.value = false;
      }
    }

    function openResetStaffPw(user) {
      resetPwTarget.value = user;
      resetPwValue.value = '';
      staffError.value = '';
    }

    function cancelResetStaffPw() {
      resetPwTarget.value = null;
      resetPwValue.value = '';
    }

    async function submitResetStaffPw() {
      if (!resetPwTarget.value) return;
      if (!resetPwValue.value || resetPwValue.value.length < 6) {
        staffError.value = 'Kata sandi baru minimal 6 karakter.';
        return;
      }
      isResettingPw.value = true;
      staffError.value = '';
      try {
        await window.srKitApi.resetStaffPassword(resetPwTarget.value.id, resetPwValue.value);
        showToast(`Kata sandi ${resetPwTarget.value.email} diperbarui.`, 'success');
        resetPwTarget.value = null;
        resetPwValue.value = '';
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        staffError.value = err.message || 'Gagal mengubah kata sandi.';
        showToast(staffError.value, 'error');
      } finally {
        isResettingPw.value = false;
      }
    }

    async function removeStaffUser(user) {
      if (!user || (currentUser.value && String(user.id) === String(currentUser.value.id))) return;
      if (!window.confirm(`Hapus akun Perawat ${user.name} (${user.email})?`)) return;
      staffError.value = '';
      try {
        await window.srKitApi.deleteStaffUser(user.id);
        staffUsers.value = staffUsers.value.filter(u => String(u.id) !== String(user.id));
        if (resetPwTarget.value && String(resetPwTarget.value.id) === String(user.id)) {
          resetPwTarget.value = null;
          resetPwValue.value = '';
        }
        showToast(`Akun ${user.email} dihapus.`, 'info');
      } catch (err) {
        if (err && err.authRequired) {
          await handleLogout(true);
          return;
        }
        staffError.value = err.message || 'Gagal menghapus akun.';
        showToast(staffError.value, 'error');
      }
    }

    function resetTableFilters() {
      searchQuery.value = '';
      filterCategory.value = 'Semua';
    }

    function saveGasConfig() {
      window.srKitApi.setEndpointUrl(gasEndpointInput.value, gasApiKeyInput.value);
      isLiveApi.value = window.srKitApi.isLiveMode();
      closeConfigModal();
      showToast(isLiveApi.value ? 'Konfigurasi koneksi diperbarui.' : 'Mode offline lokal aktif.', 'info');
      if (currentView.value !== 'login') {
        enterAuthenticatedView();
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
      showToast(res.message || 'Pemeriksaan koneksi selesai.', res.success ? 'success' : 'error', 4800);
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
        showToast(res.message || 'Basis data siap digunakan.', 'success', 4500);
      } else {
        showToast((res && (res.message || res.error)) || 'Gagal memverifikasi tabel database.', 'error', 5000);
      }
    }

    function printPatientReport(modeOverride = null) {
      if (!selectedPatient.value) {
        showToast('Pilih pasien terlebih dahulu sebelum mencetak ringkasan.', 'warning');
        return;
      }

      const chosenMode = (typeof modeOverride === 'string' && modeOverride)
        ? modeOverride
        : (modalActiveTab.value === 'recap' ? recapMode.value : 'weekly');
      printRecapMode.value = chosenMode;
      printGeneratedAt.value = window.srKitReport.stamp();

      const modeTagMap = { daily: 'Harian', weekly: 'Mingguan', monthly: 'Bulanan', custom: 'Rentang' };
      const modeTag = modeTagMap[chosenMode] || 'Mingguan';

      nextTick(() => {
        const previousTitle = document.title;
        const endIso = printPeriodRecap.value?.endDateIso || getTodayWibIso();
        document.title = `Laporan_${modeTag}_${selectedPatient.value.id}_${endIso}`;
        const restoreTitle = () => {
          document.title = previousTitle;
          window.removeEventListener('afterprint', restoreTitle);
        };
        window.addEventListener('afterprint', restoreTitle);

        window.print();
      });
    }

    function getActiveModalId() {
      if (isQrModalOpen.value) return 'qr-modal-dialog';
      if (isEditPatientModalOpen.value) return 'edit-patient-dialog';
      if (isStaffModalOpen.value) return 'staff-modal-dialog';
      if (isAddPatientModalOpen.value) return 'add-patient-dialog';
      if (isPatientModalOpen.value) return 'patient-detail-dialog';
      return '';
    }

    function handleGlobalKeydown(e) {
      const activeId = getActiveModalId();
      if (!activeId) return;

      if (e.key === 'Escape') {
        if (activeId === 'qr-modal-dialog') closeQrModal();
        else if (activeId === 'edit-patient-dialog') closeEditPatientModal();
        else if (activeId === 'staff-modal-dialog') closeStaffModal();
        else if (activeId === 'add-patient-dialog') closeAddPatientModal();
        else if (activeId === 'patient-detail-dialog') closePatientDetail();
        return;
      }

      if (e.key === 'Tab') {
        const dialog = document.getElementById(activeId);
        if (!dialog) return;
        const focusables = Array.from(dialog.querySelectorAll(FOCUSABLE_SELECTOR));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    onMounted(async () => {
      window.addEventListener('keydown', handleGlobalKeydown);
      window.addEventListener('resize', handleChartResize);

      const urlParams = new URLSearchParams(window.location.search);
      const qrParam = (urlParams.get('p') || urlParams.get('patient') || '').trim();
      const savedUser = window.srKitApi.getCurrentUser();

      if (qrParam) {
        qrTargetPatientId.value = qrParam;
        loginRoleTab.value = 'pasien';
        loginForm.identifier = qrParam;

        // Jika Perawat sudah login, buka detail pasien langsung; jika belum login / akun Pasien, auto-masuk tanpa password!
        if (savedUser && String(savedUser.role || '').trim().toLowerCase() !== 'pasien') {
          currentUser.value = savedUser;
          await enterAuthenticatedView();
          return;
        }

        isLoading.value = true;
        try {
          const qrRes = await window.srKitApi.qrLogin(qrParam);
          if (qrRes && qrRes.success && qrRes.user) {
            currentUser.value = qrRes.user;
            showToast(`Membuka data latihan ${qrRes.user.name} (${qrRes.user.patientId}).`, 'success', 3600);
            await enterAuthenticatedView();
            return;
          }
          loginError.value = (qrRes && qrRes.message) || 'Tautan QR pasien tidak dapat dibuka.';
        } catch (err) {
          loginError.value = 'Gagal membuka portal dari QR Code. Periksa koneksi internet Anda.';
        } finally {
          isLoading.value = false;
        }
        return;
      }

      if (savedUser) {
        currentUser.value = savedUser;
        await enterAuthenticatedView();
      }
    });

    onUnmounted(() => {
      window.removeEventListener('keydown', handleGlobalKeydown);
      window.removeEventListener('resize', handleChartResize);
      clearTimeout(chartResizeTimer);
      clearTimeout(chartSwitchTimer);
      clearRefreshTimer();
      clearPostDoneTimers();
      destroyChart();
      if (unsubMqtt) { unsubMqtt(); unsubMqtt = null; }
      if (window.srKitMqtt) { window.srKitMqtt.disconnect(); }
    });

    return {
      currentView,
      currentUser,
      loginRoleTab,
      qrTargetPatientId,
      isPatientRole,
      isLoading,
      isLogsLoading,
      isSubmittingLog,
      isSubmittingPatient,
      isUpdatingPatient,
      loginError,
      portalError,
      dashboardError,
      loginForm,
      showLoginPassword,
      patients,
      selectedPatient,
      dailyLogs,
      orderedDailyLogs,
      displayedDailyLogs,
      visibleLogLimit,
      chartRange,
      isChartSwitching,
      isPatientModalOpen,
      modalActiveTab,
      isAddPatientModalOpen,
      isEditPatientModalOpen,
      isQrModalOpen,
      isConfigModalOpen,
      isStaffModalOpen,
      staffUsers,
      isStaffLoading,
      isSubmittingStaff,
      staffError,
      showStaffPassword,
      staffForm,
      resetPwTarget,
      resetPwValue,
      isResettingPw,
      qrModalPatient,
      qrPortalUrl,
      qrSvgMarkup,
      searchQuery,
      filterCategory,
      logForm,
      patientForm,
      editPatientForm,
      devices,
      selectedAssignPatientId,
      customTimerMinutes,
      isAssigningDevice,
      isSavingTimer,
      assignToDeviceAfterAdd,
      liveDevice,
      liveDurationProgress,
      isTimerLocked,
      isPatientAssignedToStation,
      activeDevicePatient,
      isAssignedPatient,
      formatTimerMMSS,
      selectTimerPreset,
      applyCustomTimerDuration,
      dismissAssignNotice,
      requestAssignPatient,
      submitDeviceAssignFromCard,
      sendDeviceTimerCmd,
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
      chartSummary,
      totalMinutesTrained,
      targetGapText,
      latestHardwareSession,
      latestHardwareDateIso,
      dailyTargetSummary,
      activeStrokeProfileInfo,
      selectedDailyDate,
      todayWibIso,
      isViewingTodayDaily,
      stepDailyDate,
      resetDailyDateToToday,
      jumpToLatestHardwareDate,
      getStrokeShortHint,
      setModalTab,
      latestMovementAxes,
      maxAxisReps,
      recapMode,
      recapAnchorDate,
      recapMonth,
      recapCustomStart,
      recapCustomEnd,
      canStepRecapForward,
      setRecapMode,
      stepRecapPeriod,
      resetRecapToCurrent,
      periodRecap,
      printPeriodRecap,
      printGeneratedAt,
      printDocNumber,
      printMovementRows,
      printTotalReps,
      printLastSessionDate,
      printTargetDelta,
      printSessionRows,

      getInitials,
      getAvatarUrl,
      getAxisSvg,
      formatLocalTime,
      formatShortDate,
      formatFullDate,
      formatConciseSummary,
      setChartRange,
      showMoreLogs,
      showAllLogs,
      collapseLogs,
      switchLoginRoleTab,
      quickLogin,
      handleLogin,
      handleLogout,
      loadPatients,
      retryPatientPortalLoad,
      openPatientDetail,
      refreshSelectedPatientLogs,
      closePatientDetail,
      submitDailyLog,
      openAddPatientModal,
      closeAddPatientModal,
      submitNewPatient,
      openEditPatientModal,
      closeEditPatientModal,
      submitEditPatient,
      removePatient,
      openQrModal,
      closeQrModal,
      copyQrUrl,
      openConfigModal,
      closeConfigModal,
      openStaffModal,
      closeStaffModal,
      loadStaffUsers,
      submitNewStaff,
      openResetStaffPw,
      cancelResetStaffPw,
      submitResetStaffPw,
      removeStaffUser,
      parseLogHw,
      resetTableFilters,
      saveGasConfig,
      testGasConnection,
      initGoogleSheetsDb,
      printPatientReport
    };
  }
});

const SRKIT_PARTIALS = [
  { id: 'slot-login', path: 'partials/login.html' },
  { id: 'slot-header', path: 'partials/header.html' },
  { id: 'slot-patient-portal', path: 'partials/patient-portal.html' },
  { id: 'slot-dashboard', path: 'partials/dashboard.html' },
  { id: 'slot-modals', path: 'partials/modals.html' },
  { id: 'slot-print-report', path: 'partials/print-report.html' }
];

async function bootstrapSrKitApp() {
  try {
    const loaded = await Promise.all(
      SRKIT_PARTIALS.map(async (item) => {
        const res = await fetch(item.path, { cache: 'no-cache' });
        if (!res.ok) {
          throw new Error(`Gagal memuat ${item.path} (HTTP ${res.status})`);
        }
        return { id: item.id, html: await res.text() };
      })
    );
    loaded.forEach(({ id, html }) => {
      const slot = document.getElementById(id);
      // outerHTML removes the wrapper div so sticky <header> stays a direct child of #app.
      if (slot) slot.outerHTML = html;
    });
  } catch (err) {
    const root = document.getElementById('app');
    if (root) {
      root.removeAttribute('v-cloak');
      root.innerHTML = `
        <div style="max-width:520px;margin:64px auto;padding:24px;background:#fff;border:1px solid #d8e0e9;border-radius:8px;font-family:'IBM Plex Sans',sans-serif;color:#0f172a">
          <h1 style="font-size:18px;font-weight:700;margin:0 0 8px">Gagal Memuat Komponen Portal</h1>
          <p style="font-size:14px;color:#475569;margin:0">${String((err && err.message) || err)}</p>
          <p style="font-size:12px;color:#475569;margin:12px 0 0">Silakan buka portal melalui tautan resmi klinik.</p>
        </div>
      `;
    }
    return;
  }
  app.mount('#app');
}

bootstrapSrKitApp();
