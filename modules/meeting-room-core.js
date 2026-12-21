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
    return expandDates(draft, set).filter(function (d) { return set.has(d) && !isWeekend(d); })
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

  var MRCore = {
    ROOMS: ROOMS, TYPES: TYPES, HOURS: HOURS,
    expandDates: expandDates, toMin: toMin, timesOverlap: timesOverlap, findClashes: findClashes,
    holidayHits: holidayHits, validate: validate, bookingsOn: bookingsOn, freeSlots: freeSlots,
    addDays: addDays, isWeekend: isWeekend, dow: dow
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MRCore;
  else root.MRCore = MRCore;
})(this);
