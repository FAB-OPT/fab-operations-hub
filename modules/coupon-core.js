/* Coupon page: pure logic shared by modules/coupon-santafe.html and the Node tests (no DOM). */
(function (g) {
  'use strict';
  var SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var LONG = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  var MRE = LONG.concat(SHORT).map(function (m) { return m.replace(/\./g, '\\.'); }).join('|');
  var DAY = 864e5;
  function year(t) { if (!t) return null; var y = +t; if (y < 100) y += 2500; return y > 2400 ? y - 543 : y; }
  function part(s) {
    var m = new RegExp('(\\d{1,2})?\\s*(' + MRE + ')\\s*(\\d{4}|\\d{2})?').exec(s);
    if (!m) return null;
    var i = LONG.indexOf(m[2]); if (i < 0) i = SHORT.indexOf(m[2]);
    return { d: m[1] ? +m[1] : null, m: i, y: year(m[3]) };
  }
  /* "17 ส.ค. - 28 ก.พ. 70": a missing start year is the end year, or the year before when the start month is later */
  function parseRange(t) {
    var ps = String(t || '').split(/\s*(?:ถึง|-|–|—)\s*/);
    if (ps.length < 2) return null;
    var a = part(ps[0]), b = part(ps[ps.length - 1]);
    if (!a || !b || b.y == null) return null;
    if (a.y == null) a.y = a.m > b.m ? b.y - 1 : b.y;
    var s = new Date(a.y, a.m, a.d || 1), e = new Date(b.y, b.m, b.d || new Date(b.y, b.m + 1, 0).getDate());
    return e < s ? null : { s: s, e: e };
  }
  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function daysBetween(a, b) { return Math.round((b - a) / DAY); }
  function status(c, now) {
    var r = parseRange(c.period), t = midnight(now);
    if (!r) return { k: 'na', t: 'ไม่ระบุวัน', o: 3 };
    if (t < r.s) return { k: 'wait', t: 'ยังไม่เริ่ม', o: 1, r: r };
    if (t > r.e) return { k: 'exp', t: 'หมดอายุ', o: 2, r: r };
    var left = daysBetween(t, r.e);
    return left <= 30 ? { k: 'soon', t: left ? 'เหลือ ' + left + ' วัน' : 'วันนี้วันสุดท้าย', o: 0, r: r, left: left }
      : { k: 'ok', t: 'ใช้ได้', o: 0, r: r, left: left };
  }
  function usable(st) { return st.k === 'ok' || st.k === 'soon'; }
  function fmt(d) { return d.getDate() + ' ' + SHORT[d.getMonth()] + ' ' + String(d.getFullYear() + 543).slice(2); }
  /* the conditions text sometimes names an earlier last day than the period column */
  function condEnd(c) {
    var r = parseRange(c.period), re = new RegExp('(?:ถึง|-|–)\\s*(\\d{1,2}\\s*(?:' + MRE + ')\\s*(?:\\d{4}|\\d{2}))', 'g'), m, last = null;
    while ((m = re.exec(String(c.cond || '')))) { var p = part(m[1]); if (p) { var d = new Date(p.y, p.m, p.d); if (!last || d > last) last = d; } }
    return r && last && last < r.e ? last : null;
  }
  /* conditions as list items. The sheet's own numbers are kept; a line without a marker continues the item above,
     unless it is a "heading : text" line. Text with no markers at all stays one item per line. */
  function condItems(t) {
    var ls = String(t || '').split('\n').map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    var re = /^(?:(\d{1,2})[.)](?!\d)|[-*•·])\s*/, marked = ls.some(function (l) { return re.test(l); }), out = [];
    ls.forEach(function (l) {
      var m = re.exec(l), own = !marked || !out.length || (/^[^:]{2,30}:/.test(l) && !/^หรือ/.test(l));
      if (m) out.push({ n: m[1] || '', t: l.slice(m[0].length) });
      else if (own) out.push({ n: '', t: l });
      else out[out.length - 1].t += ' ' + l;
    });
    return out;
  }
  /* Santa Fe' Easy branches start with 55 */
  function easyExcluded(c, branchCode) {
    return /^55/.test(String(branchCode || '')) && /ยกเว้น[^\n]*(อีซี่|easy)/i.test(String(c.cond || ''));
  }
  function parseIso(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  /* What to tell the cashier. ai = server answer, list = all coupons.
     kind: ok | bad | check | no */
  function verdict(ai, list, now, branchCode) {
    var hits = list.filter(function (c) { return (ai.matches || []).indexOf(c.id) >= 0; });
    var t = midnight(now), exp = parseIso(ai.read && ai.read.expiry), ids = hits.map(function (c) { return c.id; });
    var out = function (kind, title, sub) { return { kind: kind, title: title, sub: sub, ids: ids }; };
    if (!ai.is_coupon) return out('no', 'รูปนี้ไม่ใช่คูปอง', 'ถ่ายใหม่ให้เห็นหน้าคูปองทั้งใบ');
    if (ai.marked_used) return out('bad', 'คูปองขึ้นว่าใช้ไปแล้ว', 'หน้าคูปองมีสถานะใช้แล้วหรือหมดสิทธิ์');
    if (exp && exp < t) return out('bad', 'หมดอายุแล้ว', 'วันหมดอายุบนคูปอง ' + fmt(exp));
    if (!hits.length) return out('no', 'ไม่ตรงกับโปรไหนในชีต', 'ดูคูปองเอง หรือถามหลังบ้านก่อนรับ');
    /* ai.on = clues that agreed (older backends do not send it). One clue alone never says the coupon is fine. */
    var on = ai.on || ['name', 'value'], n = hits.length > 1 ? 'เข้ากับ ' + hits.length + ' โปรด้านล่าง ' : '';
    if (on.indexOf('name') < 0 && on.indexOf('value') < 0) return out('check', 'ไม่เห็นชื่อโปรกับมูลค่าในภาพ', n + 'เทียบกับคูปองเองก่อนรับ หรือถ่ายใหม่ให้ชัด');
    if (on.indexOf('name') < 0) return out('check', 'มูลค่าตรง แต่ไม่เห็นชื่อโปรในภาพ', n + 'ดูชื่อแอปหรือโปรบนจอลูกค้าก่อนรับ');
    if (on.indexOf('value') < 0) return out('check', 'ชื่อโปรตรง แต่ไม่เห็นมูลค่าในภาพ', n + 'ดูมูลค่าบนจอลูกค้าก่อนรับ');
    var name = hits[0].name, sts = hits.map(function (c) { return status(c, now); });
    if (hits.every(function (c) { return easyExcluded(c, branchCode); })) return out('bad', 'สาขา Easy ใช้โปรนี้ไม่ได้ · ' + name, 'เงื่อนไขยกเว้นร้านซานตา เฟ่ อีซี่');
    var good = hits.filter(function (c, i) { return usable(sts[i]) && !easyExcluded(c, branchCode); });
    if (!good.length) {
      if (sts.every(function (s) { return s.k === 'exp'; })) return out('bad', 'หมดอายุแล้ว · ' + name, 'โปรนี้ใช้ได้ถึง ' + fmt(new Date(Math.max.apply(null, sts.map(function (s) { return +s.r.e; })))));
      if (sts.every(function (s) { return s.k === 'wait'; })) return out('bad', 'ยังไม่ถึงวันใช้ · ' + name, 'เริ่ม ' + fmt(new Date(Math.min.apply(null, sts.map(function (s) { return +s.r.s; })))));
      return out('check', 'ต้องดูวันใช้เอง · ' + name, 'ชีตไม่ได้ระบุช่วงใช้ที่อ่านได้');
    }
    var ce = good.map(condEnd).filter(function (d) { return d && d < t; });
    if (ce.length === good.length) return out('check', 'วันในชีตไม่ตรงกัน · ' + name, 'เงื่อนไขเขียนว่าใช้ได้ถึง ' + fmt(ce[0]) + ' ถามหลังบ้านก่อนรับ');
    if (ai.confidence === 'low') return out('check', 'AI ไม่ค่อยมั่นใจ · ' + name, 'เทียบกับคูปองเองก่อนรับ หรือถ่ายใหม่ให้ชัด');
    if (good.length < hits.length && !exp) return out('check', 'ดูวันหมดอายุบนคูปองก่อน · ' + name, 'ตรงกับ ' + hits.length + ' โปร บางโปรใช้วันนี้ไม่ได้');
    var end = exp || new Date(Math.min.apply(null, good.map(function (c) { return +parseRange(c.period).e; })));
    var left = daysBetween(t, end);
    return out('ok', 'โปรนี้ใช้ได้วันนี้ · ' + name, 'มูลค่า ' + good[0].value + ' · ถึง ' + fmt(end) + (left ? ' (เหลือ ' + left + ' วัน)' : ' (วันสุดท้าย)')
      + (hits.length > 1 ? ' · ตรงกับ ' + hits.length + ' โปรที่เหมือนกัน' : ''));
  }
  g.CouponCore = { parseRange: parseRange, status: status, usable: usable, fmt: fmt, condEnd: condEnd, condItems: condItems, easyExcluded: easyExcluded, parseIso: parseIso, verdict: verdict };
})(typeof window !== 'undefined' ? window : globalThis);
