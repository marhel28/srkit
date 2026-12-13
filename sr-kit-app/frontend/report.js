// Pure helpers for the A4 print document. No Vue, no DOM access.
// app.js owns reactive state; this file only reshapes it into printable rows.

(function () {
  var DASH = '-';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function cell(value) {
    if (value === null || value === undefined || value === '') return DASH;
    return String(value);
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

      return {
        id: log.id || 'row-' + index,
        no: index + 1,
        date: formatDate ? formatDate(log.date) : String(log.date || ''),
        time: formatTime ? (formatTime(log.createdAt) || '') : '',
        session: cell(log.session),
        duration: cell(log.durationMinutes),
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
      var target = Number(axis.target) || 10;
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

  window.srKitReport = {
    docNumber: docNumber,
    stamp: stamp,
    buildSessionRows: buildSessionRows,
    buildMovementRows: buildMovementRows,
    totalReps: totalReps
  };
})();
