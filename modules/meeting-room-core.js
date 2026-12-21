/* Meeting room: pure logic shared by modules/meeting-room.html and the Node tests.
   Dates are 'YYYY-MM-DD' strings handled in UTC so no time zone can shift a day. */
(function (root) {
  'use strict';
  var ROOMS = [
    { id: 'r1', label: 'Training Room 1 (ห้องใหญ่)', short: 'ห้องใหญ่' },
    { id: 'r2', label: 'Training Room 2 (ห้องเล็ก)', short: 'ห้องเล็ก' }
  ];
  var TYPES = [
    { id: 'train', label: 'อบรม', color: '#2f7d5b' },
    { id: 'kt', label: 'OPT-Meeting KT', color: '#c0392b' },
    { id: 'fs', label: 'OPT-Meeting FS', color: '#d35400' },
    { id: 'tr', label: 'OPT-Meeting TR', color: '#8e44ad' },
    { id: 'jumnua', label: 'OPT-Meeting Jumnua', color: '#b7950b' },
    { id: 'opsmeet', label: 'Operation Meeting', color: '#2471a3' },
    { id: 'other', label: 'อื่นๆ', color: '#5d6d7e' },
    { id: 'closed', label: 'ปิดห้อง', color: '#7f8c8d' }
  ];
  var HOURS = { start: '08:00', end: '18:00' };

  function d2t(s) { var p = String(s).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function t2d(t) { return new Date(t).toISOString().slice(0, 10); }
  function dow(s) { return new Date(d2t(s)).getUTCDay(); }
  function isWeekend(s) { var w = dow(s); return w === 0 || w === 6; }
  function addDays(s, n) { return t2d(d2t(s) + n * 86400000); }

  function expandDates(b, holidaySet) {
    var out = [], from = b.from, to = b.to || b.from, skip = b.skip || 'none';
    if (!from || to < from) return out;
    for (var d = from, guard = 0; d <= to && guard < 800; d = addDays(d, 1), guard++) {
      if ((skip === 'weekend' || skip === 'weekend+holiday') && isWeekend(d)) continue;
      if (skip === 'weekend+holiday' && holidaySet && holidaySet.has(d)) continue;
      out.push(d);
    }
    return out;
  }
  function toMin(hm) { var p = String(hm || '').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function whole(b) { return !!b.allDay || b.type === 'closed'; }
  function timesOverlap(a, b) {
    if (whole(a) || whole(b)) return true;
    return toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);
  }
  function findClashes(draft, bookings, holidaySet) {
    var days = expandDates(draft, holidaySet), set = {}, out = [];
    days.forEach(function (d) { set[d] = 1; });
    (bookings || []).forEach(function (b) {
      if (!b || b.id === draft.id || b.room !== draft.room) return;
      expandDates(b, holidaySet).forEach(function (d) {
        if (set[d] && timesOverlap(draft, b)) out.push({ id: b.id, date: d, topic: b.topic, start: b.start, end: b.end, allDay: !!b.allDay });
      });
    });
    return out;
  }
  function holidayHits(draft, holidays) {
    var hs = holidays || [], set = new Set(hs.map(function (h) { return h.date; }));
    /* named holidays warn even on a weekend; plain weekends never warn */
    return expandDates(draft, set).filter(function (d) { return set.has(d); })
      .map(function (d) { return hs.filter(function (h) { return h.date === d; })[0]; });
  }
  function validate(b) {
    var e = [];
    b = b || {};
    if (!b.room) e.push('เลือกห้อง');
    if (!b.from) e.push('เลือกวัน');
    if (b.from && b.to && b.to < b.from) e.push('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม');
    if (!b.allDay) {
      if (!b.start || !b.end) e.push('ใส่เวลาเริ่มและเวลาจบ (หรือเลือกทั้งวัน)');
      else if (toMin(b.end) <= toMin(b.start)) e.push('เวลาจบต้องหลังเวลาเริ่ม');
    }
    if (!b.type) e.push('เลือกประเภท');
    if (!String(b.topic || '').trim()) e.push('ใส่เรื่อง');
    if (!String(b.team || '').trim()) e.push('ใส่ทีมที่ใช้ห้อง');
    return e;
  }
  function bookingsOn(bookings, date, holidaySet) {
    return (bookings || []).filter(function (b) { return expandDates(b, holidaySet).indexOf(date) >= 0; })
      .sort(function (a, b) {
        if (a.room !== b.room) return a.room < b.room ? -1 : 1;
        if (whole(a) !== whole(b)) return whole(a) ? -1 : 1;
        return toMin(a.start) - toMin(b.start);
      });
  }
  function hm(m) { return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  function freeSlots(list) {
    if ((list || []).some(whole)) return [];
    var s = toMin(HOURS.start), e = toMin(HOURS.end), cur = s, out = [];
    list.slice().sort(function (a, b) { return toMin(a.start) - toMin(b.start); }).forEach(function (b) {
      var bs = Math.max(s, toMin(b.start)), be = Math.min(e, toMin(b.end));
      if (bs > cur) out.push({ start: hm(cur), end: hm(bs) });
      if (be > cur) cur = be;
    });
    if (cur < e) out.push({ start: hm(cur), end: hm(e) });
    return out;
  }

  /* ── import from the pasted Google Sheet ('Meeting-Planner' tab, month blocks of 8 columns, 2 rows per day) ── */
  function parseTime(cell) {
    var s = String(cell == null ? '' : cell).trim().replace(':', '.');
    var m = /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(s);
    if (!m) return null;
    var h = +m[1], mi = m[2] == null ? 0 : (m[2].length === 1 ? +m[2] * 10 : +m[2]);
    if (h > 23 || mi > 59) return null;
    return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }
  var TEAM_WORDS = ['QA/RD', 'RD', 'MKT', 'IT', 'จัดซื้อ', 'CRM', 'NOMI', 'ยามะจัง', 'คาเฟ่', 'OPT', 'Training'];
  function guessTeam(text) {
    var s = String(text || ''), up = s.toUpperCase();
    for (var i = 0; i < TEAM_WORDS.length; i++) if (up.indexOf(TEAM_WORDS[i].toUpperCase()) >= 0) return TEAM_WORDS[i];
    return 'อื่นๆ';
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }
  function typeOf(cell) {
    var s = String(cell || '').trim();
    if (!s) return { id: 'other', multi: false };
    var multi = s.indexOf(',') >= 0, first = multi ? s.split(',')[0] : s, n = norm(first);
    for (var i = 0; i < TYPES.length; i++) if (norm(TYPES[i].label) === n) return { id: TYPES[i].id, multi: multi };
    if (n.indexOf('jumnua') >= 0) return { id: 'jumnua', multi: multi };
    return { id: 'other', multi: multi };
  }
  function bookingKey(b) {
    var w = !!b.allDay;
    return [b.room, b.from, b.to || b.from, w ? '' : b.start || '', w ? '' : b.end || '', b.topic || ''].join('|');
  }
  function labelOf(id) { for (var i = 0; i < TYPES.length; i++) if (TYPES[i].id === id) return TYPES[i].label; return id; }
  /* Google Sheets copies cells holding a tab, a newline or a quote as "..." with "" for a quote: keep those in one cell */
  function splitTSV(text) {
    var t = String(text || ''), rows = [], row = [], cell = '', i = 0, n = t.length, atStart = true;
    while (i < n) {
      var ch = t[i];
      if (atStart && ch === '"') {
        i++;
        while (i < n) {
          if (t[i] === '"') { if (t[i + 1] === '"') { cell += '"'; i += 2; continue; } i++; break; }
          cell += t[i++];
        }
        atStart = false; continue;
      }
      if (ch === '\t') { row.push(cell); cell = ''; atStart = true; i++; continue; }
      if (ch === '\r' || ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; atStart = true; i += (ch === '\r' && t[i + 1] === '\n') ? 2 : 1; continue; }
      cell += ch; atStart = false; i++;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function normYear(y) {
    y = +y; if (y >= 2400 && y <= 2700) y -= 543;   /* typed in Buddhist era */
    if (!(y >= 2000 && y <= 2100)) throw new Error('ปีไม่ถูกต้อง · ใส่ปี ค.ศ. เช่น 2026 หรือ พ.ศ. เช่น 2569');
    return y;
  }
  function parseSheet(tsv, yearOverride) {
    var rows = splitTSV(tsv), year = null, i, j;
    if (yearOverride) year = normYear(yearOverride);   /* a filled year field wins */
    for (i = 0; i < Math.min(3, rows.length) && !year; i++) {
      var ym = /(?:^|\D)(20\d\d)(?:\D|$)/.exec(rows[i].join('\t')); if (ym) year = +ym[1];
    }
    if (!year) throw new Error('ไม่พบปีในข้อมูลที่วาง · ใส่ปี ค.ศ. ในช่องปี');
    var hdr = -1, starts = [];
    for (i = 0; i < rows.length && hdr < 0; i++) {
      var st = [];
      for (j = 0; j < rows[i].length; j++) if (String(rows[i][j]).trim() === 'Day') st.push(j);
      if (st.length) { hdr = i; starts = st; }
    }
    if (hdr < 0) throw new Error('ไม่พบแถวหัวตาราง (Day / Room / เวลา) · คัดลอกทั้งแท็บมาวางใหม่');
    var holidays = [], raw = [], closedRaw = [];
    var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    starts.forEach(function (c, bi) {
      /* month from the name row above the header (any cell inside the block); block position as fallback */
      var m = bi, nameRow = rows[hdr - 1] || [];
      for (var k = c; k < c + 8; k++) {
        var mn = String(nameRow[k] || '').trim().toLowerCase().slice(0, 3);
        if (MONTHS.indexOf(mn) >= 0) { m = MONTHS.indexOf(mn); break; }
      }
      var len = new Date(Date.UTC(year, m + 1, 0)).getUTCDate(), day = 0, roomIdx = 0, off = false;
      for (var r = hdr + 1; r < rows.length; r++) {
        var row = rows[r], cell = function (k) { return String(row[c + k] == null ? '' : row[c + k]).trim(); };
        var dn = cell(1);
        if (/^\d{1,2}$/.test(dn)) { day = +dn; roomIdx = 0; } else { if (!day) continue; roomIdx++; }
        if (day < 1 || day > len || roomIdx > 1) continue;
        var date = year + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        var room = roomIdx === 0 ? 'r1' : 'r2', roomCell = cell(2), sCell = cell(3), eCell = cell(4), tCell = cell(5), note = cell(6);
        if (roomIdx === 0) off = roomCell.toUpperCase() === 'OFF';
        if (roomIdx === 0 && off) {
          if (note) holidays.push({ date: date, name: note });
          if (tCell) raw.push({ b: { room: room, from: date, to: date, skip: 'none', allDay: false, start: '', end: '', type: typeOf(tCell).id, topic: tCell, team: guessTeam(tCell), note: '' }, issues: ['on-holiday', 'no-time'] });
          continue;
        }
        /* a note typed in the Room cell instead of the room name = room closed that day */
        if (roomCell && !/training\s*room/i.test(roomCell)) { closedRaw.push({ room: room, date: date, text: roomCell }); continue; }
        var s = parseTime(sCell), e = parseTime(eCell);
        if (sCell && !s && !e && !tCell) { closedRaw.push({ room: room, date: date, text: sCell }); continue; }
        if (!sCell && !eCell && !tCell && !note) continue;
        var ty = typeOf(tCell), iss = [];
        if (ty.multi) iss.push('multi-type');
        if (!s || !e) iss.push('no-time');
        if (!tCell && !note) iss.push('no-topic');
        raw.push({ b: { room: room, from: date, to: date, skip: 'none', allDay: false, start: s || '', end: e || '', type: ty.id,
          topic: note || (tCell ? labelOf(ty.id) : ''), team: guessTeam(note), note: '' }, issues: iss });
      }
    });
    /* merge storage-style notes on consecutive working days into one closed range */
    var hset = new Set(holidays.map(function (h) { return h.date; }));
    closedRaw.sort(function (a, b) { return a.room === b.room ? (a.date < b.date ? -1 : 1) : (a.room < b.room ? -1 : 1); });
    var merged = [];
    closedRaw.forEach(function (x) {
      var last = merged[merged.length - 1];
      if (last && last.room === x.room && last.topic === x.text) {
        var d = addDays(last.to, 1);
        while (d < x.date && (isWeekend(d) || hset.has(d))) d = addDays(d, 1);
        if (d === x.date) { last.to = x.date; return; }
      }
      merged.push({ room: x.room, from: x.date, to: x.date, skip: 'weekend+holiday', allDay: true, start: '', end: '', type: 'closed', topic: x.text, team: guessTeam(x.text), note: '' });
    });
    var bookings = [], issues = [];
    raw.concat(merged.map(function (b) { return { b: b, issues: [] }; })).forEach(function (x) {
      var idx = bookings.push(x.b) - 1;
      x.issues.forEach(function (k) { issues.push({ kind: k, i: idx, text: x.b.from + ' ' + (x.b.topic || '') }); });
    });
    bookings.forEach(function (b, k) {
      if (!b.allDay && (!b.start || !b.end)) return;
      var earlier = bookings.slice(0, k).filter(function (o) { return o.allDay || (o.start && o.end); });
      if (findClashes(b, earlier, hset).length) issues.push({ kind: 'clash', i: k, text: b.from + ' ' + (b.topic || '') });
    });
    return { year: year, bookings: bookings, holidays: holidays, issues: issues };
  }

  var MRCore = {
    parseTime: parseTime, parseSheet: parseSheet, splitTSV: splitTSV, normYear: normYear, bookingKey: bookingKey, guessTeam: guessTeam, labelOf: labelOf,
    ROOMS: ROOMS, TYPES: TYPES, HOURS: HOURS,
    expandDates: expandDates, toMin: toMin, timesOverlap: timesOverlap, findClashes: findClashes,
    holidayHits: holidayHits, validate: validate, bookingsOn: bookingsOn, freeSlots: freeSlots,
    addDays: addDays, isWeekend: isWeekend, dow: dow
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MRCore;
  else root.MRCore = MRCore;
})(this);
