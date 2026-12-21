// Pure helpers for the A4 print document & Daily/Weekly/Monthly/Custom clinical recaps.
// No Vue, no DOM access. app.js owns reactive state; this file only computes & reshapes data.

(function () {
  var DASH = '-';
  var DAILY_AXIS_TARGET = 10;
  var DAILY_REPS_TARGET = 50;
  var DAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  var MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function cell(value) {
    if (value === null || value === undefined || value === '') return DASH;
    return String(value);
  }

  function normalizeIso(raw) {
    var s = String(raw || '').trim();
    var m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    return m ? m[1] : '';
  }

  function parseUtcDate(iso) {
    var m = normalizeIso(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  }

  function toIsoUtc(d) {
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function shiftIso(iso, deltaDays) {
    var d = parseUtcDate(iso);
    if (!d) return iso;
    d.setUTCDate(d.getUTCDate() + deltaDays);
    return toIsoUtc(d);
  }

  function formatDayShort(iso) {
    var d = parseUtcDate(iso);
    if (!d) return iso || DASH;
    return DAY_SHORT_ID[d.getUTCDay()] + ', ' + pad2(d.getUTCDate()) + ' ' + MONTH_SHORT_ID[d.getUTCMonth()];
  }

  function formatDateCompact(iso) {
    var d = parseUtcDate(iso);
    if (!d) return iso || DASH;
    return pad2(d.getUTCDate()) + ' ' + MONTH_SHORT_ID[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  function formatMonthLabel(ym) {
    var m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return String(ym || DASH);
    var idx = Number(m[2]) - 1;
    return (MONTH_SHORT_ID[idx] || m[2]) + ' ' + m[1];
  }

  function enumerateDates(startIso, endIso, maxDays) {
    var limit = Math.max(1, Number(maxDays) || 62);
    var start = parseUtcDate(startIso);
    var end = parseUtcDate(endIso);
    if (!start || !end) return [];
    if (start.getTime() > end.getTime()) {
      var tmp = start;
      start = end;
      end = tmp;
    }
    var out = [];
    var cur = new Date(start.getTime());
    while (cur.getTime() <= end.getTime() && out.length < limit) {
      out.push(toIsoUtc(cur));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return out;
  }

  function getPeriodDateRange(mode, anchorIso, todayIso, monthYm, customStartIso, customEndIso) {
    var today = normalizeIso(todayIso) || toIsoUtc(new Date());
    var anchor = normalizeIso(anchorIso) || today;
    if (anchor > today) anchor = today;

    var m = String(mode || 'weekly').toLowerCase();
    var startIso = anchor;
    var endIso = anchor;
    var modeLabel = 'Mingguan (7 Hari)';

    if (m === 'daily') {
      startIso = anchor;
      endIso = anchor;
      modeLabel = 'Harian';
    } else if (m === 'monthly') {
      var ym = String(monthYm || anchor.slice(0, 7));
      var mm = ym.match(/^(\d{4})-(\d{2})$/);
      var year = mm ? Number(mm[1]) : Number(today.slice(0, 4));
      var monthIdx = mm ? (Number(mm[2]) - 1) : (Number(today.slice(5, 7)) - 1);
      var firstDay = new Date(Date.UTC(year, monthIdx, 1));
      var lastDay = new Date(Date.UTC(year, monthIdx + 1, 0));
      startIso = toIsoUtc(firstDay);
      endIso = toIsoUtc(lastDay);
      if (endIso > today && startIso <= today) {
        endIso = today;
      }
      modeLabel = 'Bulanan (' + formatMonthLabel(year + '-' + pad2(monthIdx + 1)) + ')';
    } else if (m === 'custom') {
      var cStart = normalizeIso(customStartIso) || shiftIso(today, -6);
      var cEnd = normalizeIso(customEndIso) || today;
      if (cStart > cEnd) {
        var sw = cStart;
        cStart = cEnd;
        cEnd = sw;
      }
      startIso = cStart;
      endIso = cEnd;
      modeLabel = 'Rentang Tanggal';
    } else {
      m = 'weekly';
      endIso = anchor;
      startIso = shiftIso(endIso, -6);
      modeLabel = 'Mingguan (7 Hari)';
    }

    var dates = enumerateDates(startIso, endIso, 62);
    var actualStart = dates.length ? dates[0] : startIso;
    var actualEnd = dates.length ? dates[dates.length - 1] : endIso;
    var rangeLabel = actualStart === actualEnd
      ? formatDateCompact(actualStart)
      : (formatDateCompact(actualStart) + ' – ' + formatDateCompact(actualEnd));

    return {
      mode: m,
      modeLabel: modeLabel,
      startDateIso: actualStart,
      endDateIso: actualEnd,
      rangeLabel: rangeLabel,
      dates: dates
    };
  }

  function round1(val) {
    return Math.round((Number(val) || 0) * 10) / 10;
  }

  function buildPeriodRecap(logs, opts) {
    var options = opts || {};
    var parseHw = typeof options.parseHw === 'function' ? options.parseHw : function () { return { isHardware: false }; };
    var todayIso = normalizeIso(options.todayIso) || toIsoUtc(new Date());
    var fallbackTargetMin = Math.min(60, Math.max(5, Number(options.fallbackTargetMin) || 5));
    var todayTargetMin = Math.min(60, Math.max(5, Number(options.todayTargetMin) || fallbackTargetMin));
    var liveTodayExtraMin = Math.max(0, Number(options.liveTodayExtraMin) || 0);

    var range = getPeriodDateRange(
      options.mode,
      options.anchorIso,
      todayIso,
      options.monthYm,
      options.customStartIso,
      options.customEndIso
    );

    // Group hardware logs by WIB date ISO
    var byDate = {};
    var list = Array.isArray(logs) ? logs : [];
    for (var i = 0; i < list.length; i++) {
      var log = list[i];
      var dIso = normalizeIso(log.date);
      if (!dIso) continue;
      var hw = parseHw(log);
      if (!hw || !hw.isHardware) continue;
      if (!byDate[dIso]) {
        byDate[dIso] = {
          sessionCount: 0,
          completedDurationMin: 0,
          lastLoggedTargetMin: 0,
          fleksi: 0,
          ekstensi: 0,
          abduksi: 0,
          aduksi: 0,
          rotasi: 0,
          romSum: 0,
          peakRomDeg: 0,
          logs: []
        };
      }
      var bucket = byDate[dIso];
      bucket.sessionCount++;
      bucket.completedDurationMin += Number(log.durationMinutes) || 0;
      if (hw.targetDurationMin && Number(hw.targetDurationMin) >= 5) {
        bucket.lastLoggedTargetMin = Math.min(60, Math.max(5, Number(hw.targetDurationMin)));
      }
      bucket.fleksi += Number(hw.fleksiReps) || 0;
      bucket.ekstensi += Number(hw.ekstensiReps) || 0;
      bucket.abduksi += Number(hw.abduksiReps) || 0;
      bucket.aduksi += Number(hw.aduksiReps) || 0;
      bucket.rotasi += Number(hw.rotasiReps) || 0;
      bucket.romSum += Number(log.romPercentage) || 0;
      var pk = Number(hw.peakRomDeg) || 0;
      if (pk > bucket.peakRomDeg) bucket.peakRomDeg = pk;
      bucket.logs.push(log);
    }

    var rows = [];
    var activeDays = 0;
    var durationMetDays = 0;
    var movementMetDays = 0;
    var fullBothMetDays = 0;
    var totalSessions = 0;
    var totalDurationMin = 0;
    var totalExtraDurationMin = 0;
    var sumActiveTargetMin = 0;
    var sumDurationPctAll = 0;
    var sumMovementPctAll = 0;
    var totalReps = 0;
    var sumActiveRomPct = 0;
    var peakRomDeg = 0;
    var axisTotals = { fleksi: 0, ekstensi: 0, abduksi: 0, aduksi: 0, rotasi: 0 };

    for (var idx = 0; idx < range.dates.length; idx++) {
      var iso = range.dates[idx];
      var b = byDate[iso] || null;
      var isToday = (iso === todayIso);
      var sessionCount = b ? b.sessionCount : 0;
      var completedDurationMin = Math.round((b ? b.completedDurationMin : 0) + (isToday ? liveTodayExtraMin : 0));

      // Immutable daily target snapshot: past days keep their recorded Target:Xm; today uses active setting
      var hasHistoricalTarget = Boolean(!isToday && b && b.lastLoggedTargetMin > 0);
      var targetDurationMin = isToday
        ? todayTargetMin
        : (hasHistoricalTarget ? b.lastLoggedTargetMin : fallbackTargetMin);

      var extraDurationMin = Math.max(0, completedDurationMin - targetDurationMin);
      var remainingDurationMin = Math.max(0, targetDurationMin - completedDurationMin);
      var durationPct = completedDurationMin > 0
        ? Math.min(100, Math.round((completedDurationMin * 100) / Math.max(1, targetDurationMin)))
        : 0;
      var durationMet = completedDurationMin >= targetDurationMin && completedDurationMin > 0;

      var f = b ? b.fleksi : 0;
      var e = b ? b.ekstensi : 0;
      var ab = b ? b.abduksi : 0;
      var ad = b ? b.aduksi : 0;
      var r = b ? b.rotasi : 0;
      var dayReps = f + e + ab + ad + r;
      var capped = Math.min(f, DAILY_AXIS_TARGET) + Math.min(e, DAILY_AXIS_TARGET) +
        Math.min(ab, DAILY_AXIS_TARGET) + Math.min(ad, DAILY_AXIS_TARGET) + Math.min(r, DAILY_AXIS_TARGET);
      var completedAxes = (f >= DAILY_AXIS_TARGET ? 1 : 0) + (e >= DAILY_AXIS_TARGET ? 1 : 0) +
        (ab >= DAILY_AXIS_TARGET ? 1 : 0) + (ad >= DAILY_AXIS_TARGET ? 1 : 0) + (r >= DAILY_AXIS_TARGET ? 1 : 0);
      var movementPct = Math.round((capped * 100) / DAILY_REPS_TARGET);
      var movementMet = completedAxes === 5;
      var avgRomPct = (b && b.sessionCount > 0) ? Math.round(b.romSum / b.sessionCount) : 0;
      var dayPeakRom = b ? b.peakRomDeg : 0;
      var isActive = sessionCount > 0 || completedDurationMin > 0;

      var statusKey = 'empty';
      var statusLabel = 'Tidak Latihan';
      if (isActive) {
        if (durationMet && movementMet) {
          statusKey = 'done';
          statusLabel = 'Tercapai Penuh';
        } else if (durationMet || movementMet) {
          statusKey = 'partial';
          statusLabel = durationMet ? 'Durasi Tercapai' : '5×10 Tercapai';
        } else {
          statusKey = 'progress';
          statusLabel = 'Sebagian';
        }
      }

      if (isActive) {
        activeDays++;
        sumActiveTargetMin += targetDurationMin;
        sumActiveRomPct += avgRomPct;
      }
      if (durationMet) durationMetDays++;
      if (movementMet) movementMetDays++;
      if (durationMet && movementMet) fullBothMetDays++;

      totalSessions += sessionCount;
      totalDurationMin += completedDurationMin;
      totalExtraDurationMin += extraDurationMin;
      sumDurationPctAll += durationPct;
      sumMovementPctAll += movementPct;
      totalReps += dayReps;
      if (dayPeakRom > peakRomDeg) peakRomDeg = dayPeakRom;
      axisTotals.fleksi += f;
      axisTotals.ekstensi += e;
      axisTotals.abduksi += ab;
      axisTotals.aduksi += ad;
      axisTotals.rotasi += r;

      rows.push({
        dateIso: iso,
        dayLabel: formatDayShort(iso),
        isToday: isToday,
        isActive: isActive,
        sessionCount: sessionCount,
        targetDurationMin: targetDurationMin,
        hasHistoricalTarget: hasHistoricalTarget,
        completedDurationMin: completedDurationMin,
        extraDurationMin: extraDurationMin,
        remainingDurationMin: remainingDurationMin,
        durationPct: durationPct,
        durationMet: durationMet,
        targetReps: DAILY_REPS_TARGET,
        completedReps: dayReps,
        completedAxes: completedAxes,
        movementPct: movementPct,
        movementMet: movementMet,
        avgRomPct: avgRomPct,
        peakRomDeg: dayPeakRom,
        statusKey: statusKey,
        statusLabel: statusLabel
      });
    }

    var totalDays = rows.length || 1;
    var activeDiv = activeDays > 0 ? activeDays : 1;
    var axisDefs = [
      { key: 'fleksi', label: 'Fleksi', total: axisTotals.fleksi },
      { key: 'ekstensi', label: 'Ekstensi', total: axisTotals.ekstensi },
      { key: 'abduksi', label: 'Abduksi', total: axisTotals.abduksi },
      { key: 'aduksi', label: 'Aduksi', total: axisTotals.aduksi },
      { key: 'rotasi', label: 'Rotasi', total: axisTotals.rotasi }
    ];
    var axes = axisDefs.map(function (a) {
      return {
        key: a.key,
        label: a.label,
        totalReps: a.total,
        avgPerActiveDay: activeDays > 0 ? round1(a.total / activeDiv) : 0,
        avgPerCalendarDay: round1(a.total / totalDays),
        targetPerDay: DAILY_AXIS_TARGET
      };
    });

    var periodLogs = [];
    for (var j = 0; j < list.length; j++) {
      var lIso = normalizeIso(list[j].date);
      if (lIso >= range.startDateIso && lIso <= range.endDateIso) {
        periodLogs.push(list[j]);
      }
    }

    return {
      mode: range.mode,
      modeLabel: range.modeLabel,
      startDateIso: range.startDateIso,
      endDateIso: range.endDateIso,
      rangeLabel: range.rangeLabel,
      rows: rows,
      periodLogs: periodLogs,
      axes: axes,
      summary: {
        totalDays: rows.length,
        activeDays: activeDays,
        consistencyPct: Math.round((activeDays * 100) / totalDays),
        durationMetDays: durationMetDays,
        movementMetDays: movementMetDays,
        fullBothMetDays: fullBothMetDays,
        totalSessions: totalSessions,
        totalDurationMin: totalDurationMin,
        totalExtraDurationMin: totalExtraDurationMin,
        avgDurationPerActiveDay: activeDays > 0 ? round1(totalDurationMin / activeDiv) : 0,
        avgTargetDurationPerActiveDay: activeDays > 0 ? round1(sumActiveTargetMin / activeDiv) : fallbackTargetMin,
        avgDurationPct: Math.round(sumDurationPctAll / totalDays),
        totalReps: totalReps,
        avgRepsPerActiveDay: activeDays > 0 ? round1(totalReps / activeDiv) : 0,
        avgMovementPct: Math.round(sumMovementPctAll / totalDays),
        avgRomPct: activeDays > 0 ? Math.round(sumActiveRomPct / activeDiv) : 0,
        peakRomDeg: peakRomDeg
      }
    };
  }

  function docNumber(patientId, when) {
    var d = when instanceof Date ? when : new Date();
    var id = String(patientId || DASH).trim() || DASH;
    return 'RPT/' + id + '/' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }

  function stamp(when) {
    var d = when instanceof Date ? when : new Date();
    return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear() +
      ' ' + pad2(d.getHours()) + '.' + pad2(d.getMinutes()) + ' WIB';
  }

  function buildSessionRows(logs, parseHw, formatDate, formatTime) {
    var list = Array.isArray(logs) ? logs : [];
    return list.map(function (log, index) {
      var hw = typeof parseHw === 'function' ? parseHw(log) : { isHardware: false };
      var hardware = !!hw.isHardware;
      var battery = hardware && hw.watchBattery !== null && hw.watchBattery !== undefined
        ? hw.watchBattery + '%'
        : DASH;
      var targetStr = hardware && hw.targetDurationMin > 0
        ? (hw.targetDurationMin + 'm')
        : DASH;

      return {
        id: log.id || 'row-' + index,
        no: index + 1,
        date: formatDate ? formatDate(log.date) : String(log.date || ''),
        time: formatTime ? (formatTime(log.createdAt) || '') : '',
        session: cell(log.session),
        duration: cell(log.durationMinutes),
        targetDur: targetStr,
        rom: cell(log.romPercentage),
        f: hardware ? cell(hw.fleksiReps) : DASH,
        e: hardware ? cell(hw.ekstensiReps) : DASH,
        ab: hardware ? cell(hw.abduksiReps) : DASH,
        ad: hardware ? cell(hw.aduksiReps) : DASH,
        r: hardware ? cell(hw.rotasiReps) : DASH,
        battery: battery,
        recordedBy: cell(log.recordedBy)
      };
    });
  }

  function buildMovementRows(axes) {
    var list = Array.isArray(axes) ? axes : [];
    var total = list.reduce(function (sum, axis) {
      return sum + (Number(axis.reps) || 0);
    }, 0);

    return list.map(function (axis) {
      var reps = Number(axis.reps) || 0;
      var target = Number(axis.target) || DAILY_AXIS_TARGET;
      var statusText = reps >= target ? 'Sudah terpenuhi' : (reps > 0 ? 'Proses (' + reps + '/' + target + ')' : 'Belum dilakukan');
      return {
        key: axis.key,
        label: axis.label,
        reps: reps,
        target: target,
        share: total > 0 ? Math.round((reps / total) * 100) : 0,
        status: statusText
      };
    });
  }

  function totalReps(rows) {
    var list = Array.isArray(rows) ? rows : [];
    return list.reduce(function (sum, row) {
      return sum + (Number(row.reps) || 0);
    }, 0);
  }

  var exported = {
    docNumber: docNumber,
    stamp: stamp,
    shiftIso: shiftIso,
    formatDayShort: formatDayShort,
    formatDateCompact: formatDateCompact,
    getPeriodDateRange: getPeriodDateRange,
    buildPeriodRecap: buildPeriodRecap,
    buildSessionRows: buildSessionRows,
    buildMovementRows: buildMovementRows,
    totalReps: totalReps
  };

  if (typeof window !== 'undefined') {
    window.srKitReport = exported;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
})();
