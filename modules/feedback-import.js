/* =======================================================================
   feedback-import.js — แปลงไฟล์ดิบจากแพลตฟอร์มแบบสำรวจ (rawdata_*.xlsx ชีต "Raw Data")
   เป็นแถวคอมเมนต์ + CSAT/NPS รายเดือน สำหรับ "ชุดตรวจสอบ" (ยังไม่ลงระบบจนกว่าแอดมินอนุมัติ)

   1 ใบสำรวจ → ได้ถึง 3 แถว:  csat_pos → พอใจ · csat_neg → ไม่พอใจ · Suggestion → ข้อเสนอแนะ (ข้ามไว้ก่อน)
   หัวข้อ = หมวดแรกของใบนั้น (poscat1 / negcat1 / sugcat1) แปลงเป็นหัวข้อย่อย/หลักชุดเดียวกับแดชบอร์ด VOC
   CSAT = คะแนนเฉลี่ย x10 · NPS = %ผู้ให้ 9-10 − %ผู้ให้ 0-6   (รายเดือน ต่อ BZM; FS ต่อ Owner)
   ======================================================================= */
(function (global) {
  "use strict";

  var clean = function (s) { return s == null ? '' : String(s).replace(/\s+/g, ' ').trim(); };
  var person = function (s) { return clean(s).replace(/\s*\(\s*/, ' (').replace(/\s*\)/, ')'); };

  var M_Q = 'หมวดคุณภาพ', M_S = 'หมวดพนักงานและการบริการ', M_O = 'หมวดอื่นๆ';
  /* ชื่อหมวดจากแพลตฟอร์ม → [หัวข้อย่อย, หัวข้อหลัก, หมวดใหม่?]
     ที่ใช้อยู่ในแดชบอร์ดเดิม (ชีต Google) = ใช้ชื่อเดิมทุกตัวอักษร · หมวดที่แดชบอร์ดไม่เคยมี = true (ติดธง "หมวดใหม่" ให้แอดมินตรวจ) */
  var CAT = {
    'Staff Attentiveness': ['Staff Attentiveness (ความเอาใจใส่ของพนักงาน)', M_S],
    'Staff Manner': ['Staff Manner (มารยาทของพนักงาน)', M_S],
    'Staff Service Quality': ['Staff Service Quality (คุณภาพการบริการ)', M_S],
    'Staff Knowledge and Competency': ['Staff Knowledge and Competency (ความเข้าใจในสินค้าและวัตถุดิบของพนักงาน)', M_S],
    'Staff Recommendation': ['Staff Benefit Suggestion (การแนะนำสินค้าและบริการ)', M_S],
    'Staff Speed': ['Convenience and Speed (ความรวดเร็วในการบริการ)', M_S],
    'Overall Service': ['Overall Service (การบริการโดยรวม)', M_S],
    'Staff Availability': ['Staff Availability (จำนวนพนักงานให้บริการ)', M_S, true],
    'Queue Time': ['Queue Time (เวลารอคิว)', M_S, true],
    'Ordering System': ['Ordering System (ระบบสั่งอาหาร)', M_S, true],
    'Food Taste': ['Food Taste (รสชาติอาหาร)', M_Q],
    'Cooked Food Quality': ['Cooked Food Quality (คุณภาพของอาหาร)', M_Q],
    'Food Waiting Time': ['Food Waiting Time (เวลารออาหาร)', M_Q],
    'Food Freshness': ['Food Freshness & Expiry Date (ความสดใหม่ของอาหาร)', M_Q],
    'Food Hygiene': ['Food Hygiene and Cleanliness  (สุขอนามัยของอาหาร)', M_Q],
    'Food Ingredient': ['Food Raw Material (วัตถุดิบ)', M_Q],
    'Food Portion': ['Food Portion (ส่วนประกอบของอาหาร)', M_Q],
    'Food Variety': ['Food Range Variety (ความหลากหลายของอาหาร)', M_Q],
    'Food Overall': ['Food Overall (อาหารโดยรวม)', M_Q, true],
    'Food Temperature': ['Food Temperature (อุณหภูมิอาหาร)', M_Q, true],
    'Food Presentation': ['Food Presentation (การจัดจานอาหาร)', M_Q, true],
    'Food Availability': ['Food Availability (อาหารหมด/ไม่มีเมนู)', M_Q, true],
    'Food Container and Cutlery': ['Food Container and Cutlery (ภาชนะและอุปกรณ์)', M_Q, true],
    'Cleanliness': ['Cleanliness (ความสะอาด)', M_O],
    'Dining Facility': ['Dining Facility (สิ่งอำนวยความสะดวก)', M_O],
    'Price': ['Price (ราคาอาหาร)', M_O],
    'Restaurant Policy': ['Restaurant Policy (นโยบายร้าน)', M_O],
    'Promotion': ['Other Promotion (โปรโมชั่นอื่นๆ)', M_O],
    'Atmosphere': ['Atmosphere (บรรยากาศ)', M_O, true],
    'Style and layout': ['Style and Layout (การตกแต่งและผังร้าน)', M_O, true],
    'Sound': ['Sound (เสียงในร้าน)', M_O, true],
    'Brightness': ['Brightness (แสงสว่าง)', M_O, true],
    'Temperature': ['Temperature (อุณหภูมิในร้าน)', M_O, true],
    'Location Access Convenience': ['Location Access Convenience (การเดินทาง/ที่ตั้ง)', M_O, true],
    'Branch Number': ['Branch Number (จำนวนสาขา)', M_O, true],
    'Payment': ['Payment (การชำระเงิน)', M_O, true],
    'Loyalty Program': ['Loyalty Program (สะสมแต้ม/สมาชิก)', M_O, true],
    'Giveaway': ['Giveaway (ของแถม)', M_O, true],
    'Special Deal': ['Special Deal (ดีลพิเศษ)', M_O, true],
    'Promotion Frequency': ['Promotion Frequency (ความถี่โปรโมชั่น)', M_O, true],
    'Discount': ['Discount (ส่วนลด)', M_O, true],
    'Advertising': ['Advertising (การโฆษณา)', M_O, true],
    'Signage': ['Signage (ป้ายร้าน)', M_O, true],
    'Miscellaneous': ['Miscellaneous (อื่นๆ)', M_O, true]
  };

  var KNOWN_SUB = {};
  Object.keys(CAT).forEach(function (k) { if (!CAT[k][2]) KNOWN_SUB[CAT[k][0]] = 1; });

  /* Location_Meta6 (Branch Zone) ของไฟล์แพลตฟอร์ม: FS เป็นป้ายชื่อผู้ติดต่อ → แมปเป็น Owner (กำหนดโดยผู้ใช้)
     SKF Cuisine มี 2 ป้าย: CSAT/NPS = เฉลี่ยค่าของสองป้าย (รวมกันหาร 2) · KT "คุณบิ๊ก" = สาขา 5077 ของ BZM ณธวรรท (บิ๊ก) */
  var OWNER_OF = {
    'คุณพล, คุณจันทร์': 'Nopparod', 'คุณอ๋อ, คุณกวง': 'LS Food', 'คุณตู่': 'Watthawee Food', 'คุณอาร์ม': 'Surat&Nakhon',
    'คุณมั้น': 'Priyasit', 'คุณโอ, หลุยส์': 'Suwanphulae', 'คุณก๊ะ': 'Eastwins', 'คุณเหมียว': 'M.A Food',
    'คุณปุ้ย, คุณยอด': 'Attachairungjaroensuk', 'คุณนุ่น, เปรี้ยว': 'SBK Restaurant', 'คุณนก, คุณโท': 'SKF Cuisine', 'พี่นก, พี่โท, พี่หลุยส์': 'SKF Cuisine'
  };
  /* ป้าย BZM ที่สะกดต่างจากข้อมูลย้อนหลัง → ชื่อเดียวกับของเดิม (เพื่อให้ CSAT/NPS ต่อเนื่อง) */
  var KT_LABEL = { 'คุณบิ๊ก': 'ณธวรรท (บิ๊ก)', 'พัธนดลย์ (ปิ๊ก)': 'พัทธดนย์ (ปิ๊ก)', 'พี่อีฟ': 'จุรีพร (อีฟ)', 'พี่อ้อย': 'พิมพ์พิชชา (อ้อย)' };
  /* Business Zone (Santa Fe FS) Ver.25/8/2026: รหัสสาขา → Owner + BZM (ใช้เป็นหลักแทนป้ายผู้ติดต่อจากแพลตฟอร์ม) */
  var FS_ZONE = (function () {
    var G = [
      ['พลเดช (หลุยส์)', 'SKF Cuisine', '8009 8017 8025 8027 8032 8034 8058 8063 8068 8069'],
      ['พลเดช (หลุยส์)', 'Suwanphulae', '8002 8029 8053 8065'],
      ['ปราณี (เปรี้ยว)', 'Nopparod', '8001 8013 8015 8016 8019 8033'],
      ['ปราณี (เปรี้ยว)', 'Surat&Nakhon', '8010 8021 8035 8045 8059'],
      ['ปราณี (เปรี้ยว)', 'M.A Food', '8036'],
      ['ปราณี (เปรี้ยว)', 'SBK Restaurant', '8037 8064'],   /* ไม่อยู่ในตาราง 25/8/2026 — ตาม Looker เดิม */
      ['คณสวรรณ (เฟิร์น)', 'Watthawee Food', '8051 8055 8061'],
      ['ณธวรรท (บิ๊ก)', 'Eastwins', '8004 8018'],
      ['ณธวรรท (บิ๊ก)', 'Priyasit', '8006 8008 8020 8043'],
      ['ณธวรรท (บิ๊ก)', 'Attachairungjaroensuk', '8062 8067'],
      ['ณธวรรท (บิ๊ก)', 'LS Food', '8011 8014 8054 8056 8066'],
      ['ณธวรรท (บิ๊ก)', 'กันกานต์', '8070']
    ], out = {};
    G.forEach(function (g) { g[2].split(' ').forEach(function (c) { out[c] = { z: g[0], o: g[1] }; }); });
    return out;
  })();
  var normLab = function (z) { return clean(z).replace(/\s*,\s*/g, ', '); };

  var NOISE = /^(?:[-.\s_/\\]*|ไม่มี(?:ค่ะ|ครับ|คะ|ครับผม|อะไร|ละ|แล้ว)?|ยังไม่มี|ไม่|ไม่ค่ะ|ไม่ครับ|no|none|n\/a|na|nil|ok|-+)$/i;
  var PHONE = /(?<![\d])(?:\+?66|0)\d{1,2}[-\s.]?\d{3}[-\s.]?\d{3,4}(?![\d])/g;
  var EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

  function isNoise(t) { var s = clean(t); return s.length < 2 || NOISE.test(s); }
  function maskPii(t) {
    var hit = false;
    var out = String(t).replace(EMAIL, function () { hit = true; return '[อีเมล]'; })
      .replace(PHONE, function () { hit = true; return '[เบอร์โทร]'; });
    return { text: out, masked: hit };
  }
  function hasPii(t) { PHONE.lastIndex = 0; EMAIL.lastIndex = 0; var r = PHONE.test(String(t)) || EMAIL.test(String(t)); PHONE.lastIndex = 0; EMAIL.lastIndex = 0; return r; }

  function pad(n) { return String(n).padStart(2, '0'); }
  function parseDT(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') {
      var ms = Math.round((v - 25569) * 864e5), dt = new Date(ms);
      return { d: dt.toISOString().slice(0, 10), t: pad(dt.getUTCHours()) + ':' + pad(dt.getUTCMinutes()) };
    }
    var s = String(v).trim(), x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
    if (x) return { d: x[1] + '-' + pad(x[2]) + '-' + pad(x[3]), t: x[4] ? pad(x[4]) + ':' + x[5] : '' };
    x = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (x) { var y = +x[3]; if (y > 2400) y -= 543; if (+x[2] < 1 || +x[2] > 12 || +x[1] < 1 || +x[1] > 31) return null; return { d: y + '-' + pad(x[2]) + '-' + pad(x[1]), t: x[4] ? pad(x[4]) + ':' + x[5] : '' }; }
    return null;
  }
  function brandOf(type, brand) {
    var u = (clean(type) + ' ' + clean(brand)).toUpperCase();
    if (/\bKT\b|-\s*KT\b/.test(u)) return 'KT';
    if (/\bFS\b|-\s*FS\b/.test(u)) return 'FS';
    if (/เจ๊แดง|JAEDAENG|\bJD\b/.test(u.replace(/\s/g, ' ')) || /เจ๊แดง/.test(clean(type))) return 'JD';
    return '';
  }
  function catOf(cats) {
    var list = cats.map(clean).filter(function (c) { return c && c.toLowerCase() !== 'none'; });
    if (!list.length) return { sub: '', main: '', newcat: false, more: [] };
    var hit = CAT[list[0]];
    if (hit) return { sub: hit[0], main: hit[1], newcat: !!hit[2], more: list.slice(1) };
    return { sub: list[0], main: M_O, newcat: true, more: list.slice(1) };
  }
  var r1 = function (x) { return Math.round(x * 10) / 10; };

  /* aoa = แถวของชีต Raw Data (แถวแรกเป็นหัวคอลัมน์) · opts.skipSrc = {src_id:1} ที่เคยนำเข้าแล้ว */
  function parseRaw(aoa, opts) {
    opts = opts || {};
    var hi = -1;
    for (var i = 0; i < Math.min(aoa.length, 10); i++) {
      var h = (aoa[i] || []).map(clean);
      if (h.indexOf('RD ID') >= 0 && h.indexOf('csat') >= 0) { hi = i; break; }
    }
    if (hi < 0) throw new Error('ไม่พบหัวคอลัมน์ RD ID / csat — ต้องเป็นชีต "Raw Data" จากไฟล์ rawdata');
    var H = aoa[hi].map(clean), ix = function (n) { return H.indexOf(n); };
    var C = {
      rd: ix('RD ID'), bid: ix('Branch ID'), bname: ix('Branch Name'), btype: ix('Branch Type'), brand: ix('Brand'), zone: ix('Branch Zone'),
      td: ix('Transaction Date'), cd: ix('Completed Date'), csat: ix('csat'), nps: ix('nps'),
      pos: ix('csat_pos'), neg: ix('csat_neg'), sug: ix('Suggestion')
    };
    ['rd', 'bid', 'btype', 'csat', 'pos', 'neg', 'sug'].forEach(function (k) { if (C[k] < 0) throw new Error('ไฟล์ขาดคอลัมน์ที่ต้องใช้: ' + k); });
    var cat = function (p) { var a = []; for (var k = 1; k <= 5; k++) { var j = ix(p + k); if (j >= 0) a.push(j); } return a; };
    var P = cat('poscat'), N = cat('negcat'), S = cat('sugcat');
    var skip = opts.skipSrc || {};

    var st = { responses: 0, noBrand: 0, noDate: 0, dupSrc: 0, sugEmpty: 0, noise: 0, dupText: 0, masked: 0, byBrand: { KT: 0, FS: 0, JD: 0 }, types: { 'พอใจ': 0, 'ไม่พอใจ': 0, 'ข้อเสนอแนะ': 0 }, newcat: {}, dmin: '9999', dmax: '0000' };
    var rows = [], seen = {}, agg = {};

    for (var r = hi + 1; r < aoa.length; r++) {
      var a = aoa[r]; if (!a) continue;
      var rd = clean(a[C.rd]); if (!rd) continue;
      st.responses++;
      var b = brandOf(a[C.btype], C.brand >= 0 ? a[C.brand] : '');
      if (!b) { st.noBrand++; continue; }
      var dt = parseDT(a[C.td]) || parseDT(C.cd >= 0 ? a[C.cd] : null);
      if (!dt) { st.noDate++; continue; }
      if (dt.d < st.dmin) st.dmin = dt.d; if (dt.d > st.dmax) st.dmax = dt.d;
      var code = clean(a[C.bid]), br = (code + ' ' + clean(C.bname >= 0 ? a[C.bname] : '')).trim();
      var zone = clean(C.zone >= 0 ? a[C.zone] : '');
      var lab = normLab(zone), fz = b === 'FS' ? FS_ZONE[code] : null;
      /* FS: ตามตารางเขตตามรหัสสาขาก่อน · ไม่มีในตาราง → แมปป้ายผู้ติดต่อ · ป้ายที่เป็นชื่อ BZM (มีวงเล็บ) นับเป็น BZM ไม่ใช่ Owner */
      var asBzm = b === 'FS' && !fz && !OWNER_OF[lab] && /\(.+\)/.test(lab);
      var owner = b === 'FS' ? (fz ? fz.o : asBzm ? '' : (OWNER_OF[lab] || zone)) : '';
      var z = b === 'FS' ? (fz ? fz.z : asBzm ? (KT_LABEL[lab] || KT_LABEL[person(zone)] || person(zone)) : '') : KT_LABEL[lab] || KT_LABEL[person(zone)] || person(zone), o = owner;
      var score = a[C.csat] === '' || a[C.csat] == null || isNaN(+a[C.csat]) ? null : +a[C.csat];

      /* CSAT / NPS รายเดือน — นับทุกใบสำรวจ ไม่ว่าจะมีคอมเมนต์หรือไม่ */
      var k = b === 'FS' ? owner : z;                                   // FS = Owner (แมปจากป้าย Location_Meta6) · KT/JD = BZM
      if (k && score != null) {
        var mk = b + '|' + k + '|' + dt.d.slice(0, 7), ak = b === 'FS' ? mk + '|' + lab : mk;   // FS แยกตามป้าย เพื่อเฉลี่ยของ Owner ที่มีหลายป้าย
        var g = agg[ak] || (agg[ak] = { mk: mk, b: b, k: k, n: 0, sum: 0, nn: 0, pro: 0, det: 0, d1: dt.d, d2: dt.d });
        g.n++; g.sum += score;
        var np = a[C.nps] === '' || a[C.nps] == null || isNaN(+a[C.nps]) ? null : +a[C.nps];
        if (np != null) { g.nn++; if (np >= 9) g.pro++; else if (np <= 6) g.det++; }
        if (dt.d < g.d1) g.d1 = dt.d; if (dt.d > g.d2) g.d2 = dt.d;
      }

      var kinds = [['p', a[C.pos], P, 'พอใจ'], ['n', a[C.neg], N, 'ไม่พอใจ'], ['s', a[C.sug], S, 'ข้อเสนอแนะ']];
      kinds.forEach(function (kd) {
        var text = clean(kd[1]); if (!text) return;
        var isSug = kd[0] === 's', noise = isNoise(text);
        if (isSug && noise) { st.sugEmpty++; return; }                 // "ไม่มี" "-" ในช่องข้อเสนอแนะ = ไม่มีเนื้อหา ไม่สร้างแถว
        var src = rd + '|' + kd[0];
        if (skip[src]) { st.dupSrc++; return; }
        var m = maskPii(text); if (m.masked) st.masked++;
        var c = catOf(kd[2].map(function (j) { return a[j]; }));
        if (c.newcat) st.newcat[c.sub] = (st.newcat[c.sub] || 0) + 1;
        /* หัวข้อนอกรายการที่กำหนด/ไม่มีหัวข้อ → วางไว้ในหัวข้อที่กำหนดที่ใกล้ที่สุดตามข้อความ (ติดธง "หัวข้อแนะนำ" แอดมินเปลี่ยนได้) */
        var g0 = (c.newcat || !c.sub) ? suggestSub(m.text, { cats: c.more }) : null;
        if (g0) c = { sub: g0.sub, main: g0.main, newcat: false, more: c.more, sug: g0.sub, was: c.sub };
        var key = b + '|' + dt.d + '|' + code + '|' + kd[0] + '|' + m.text.toLowerCase();
        var dup = !!seen[key]; seen[key] = 1; if (dup) st.dupText++;
        if (noise && !isSug) st.noise++;
        var state = (isSug || noise || dup) ? 'drop' : 'staging';
        var extra = {};
        if (m.masked) extra.masked = true; if (c.newcat) extra.newcat = true; if (dup) extra.dup = true; if (noise) extra.noise = true;
        if (c.more.length) extra.cats = c.more;
        if (c.sug) { extra.sug = c.sug; extra.was = c.was; }
        /* ประเภทมีแค่ พอใจ / ไม่พอใจ ตัดจากคะแนน: 0–4 = ไม่พอใจ · 5–10 = พอใจ · ไม่มีคะแนน = ตามช่องที่ตอบ (ข้อเสนอแนะ → พอใจ) */
        var ty = kd[3];
        if (score != null) ty = score <= 4 ? 'ไม่พอใจ' : 'พอใจ'; else if (isSug) ty = 'พอใจ';
        if (isSug) st.sugRows = (st.sugRows || 0) + 1;
        rows.push({ src_id: src, state: state, b: b, d: dt.d, t: dt.t, ty: ty, br: br, z: z, o: o, s: score, c: m.text, sub: c.sub, main: c.main, extra: extra, edited: false });
        st.byBrand[b]++; st.types[ty]++;
      });
    }

    var byMk = {};
    Object.keys(agg).forEach(function (key) {
      var g = agg[key];
      (byMk[g.mk] = byMk[g.mk] || []).push({ b: g.b, k: g.k, d1: g.d1, d2: g.d2, n: g.n, cs: g.sum / g.n * 10, np: g.nn ? (g.pro - g.det) / g.nn * 100 : 0 });
    });
    var csat = Object.keys(byMk).map(function (mk) {
      var L = byMk[mk], f = L[0];
      /* Owner ที่มีหลายป้าย (SKF Cuisine): เฉลี่ยค่าของแต่ละป้าย (รวมกันหาร จำนวนป้าย) */
      var cs = L.reduce(function (a, x) { return a + x.cs; }, 0) / L.length, np = L.reduce(function (a, x) { return a + x.np; }, 0) / L.length;
      return { state: 'staging', b: f.b, k: f.k, d_from: L.reduce(function (a, x) { return x.d1 < a ? x.d1 : a; }, f.d1), d_to: L.reduce(function (a, x) { return x.d2 > a ? x.d2 : a; }, f.d2),
               n: L.reduce(function (a, x) { return a + x.n; }, 0), cs: r1(cs), np: r1(np), edited: false };
    }).sort(function (x, y) { return (x.b + x.k + x.d_from).localeCompare(y.b + y.k + y.d_from, 'th'); });

    return { rows: rows, csat: csat, stats: st };
  }


  /* ───────── Facebook: ไฟล์ "สรุป_Complain_FB" (ชีต "รายละเอียด Complaint" + ชีต "สาขา") ─────────
     1 เคส = 1 แถว (ประเภท ไม่พอใจ = ข้อร้องเรียน) · หมวดตามช่องที่ทำเครื่องหมายในไฟล์ (คุณภาพ/บริการ/ความสะอาด/ความเร็ว/อื่นๆ)
     มีวันที่ปิดเคส = ปิดเรื่องแล้ว · สถานะ/ผู้รับผิดชอบ/ค่าใช้จ่าย/เลขที่เอกสาร เก็บใน extra */
  /* ติ๊กช่อง "สเต๊กไม่สุก" = หมวด วัตถุดิบไม่สุก (มาก่อนหมวดอื่น ช่องอื่นที่ติ๊กเก็บใน extra.cats) */
  var FB_CATS = [['สเต๊กไม่สุก', 'วัตถุดิบไม่สุก'], ['คุณภาพ', 'คุณภาพอาหาร'], ['บริการ', 'การบริการ'], ['ความสะอาด', 'ความสะอาด'], ['ความเร็ว', 'ความเร็ว'], ['อื่นๆ', 'อื่นๆ']];
  /* ฟอร์มใหม่ (ตั้งแต่ Nov 26): หัวข้อ 10 ช่อง → รวมเข้า 6 หมวดเดิม (แดชบอร์ดเทียบเดือนเก่าได้) · ชื่อช่องจริงเก็บใน extra.topics */
  var FB_CATS_V2 = [['คุณภาพอาหาร', 'คุณภาพอาหาร'], ['สิ่งแปลกปลอมในอาหาร', 'คุณภาพอาหาร'], ['แพ้อาหาร', 'คุณภาพอาหาร'],
    ['การให้บริการ', 'การบริการ'], ['อาหารออกช้า', 'ความเร็ว'], ['ได้อาหารไม่ครบ (ทุกช่องทาง)', 'การบริการ'],
    ['ความสะอาดภายในร้าน', 'ความสะอาด'], ['การสั่งอาหารผ่านช่องทาง Delivery', 'อื่นๆ'], ['ระบบสมาชิก', 'อื่นๆ']];
  /* ชื่อสาขาในไฟล์ → รหัสตามทะเบียนฮับ (list = [{code, name}]) · ไม่สนช่องว่าง · ตรงทั้งชื่อก่อน แล้วค่อยชื่อที่มีคำนี้อยู่ (ต้องเจอที่เดียว) */
  function matchBranchName(name, list) {
    var k = function (x) { return String(x || '').replace(/\s+/g, '').toLowerCase(); }, n = k(name);
    if (n.length < 3 || !list) return '';
    var ex = list.filter(function (b) { return k(b.name) === n; });
    if (ex.length === 1) return String(ex[0].code);
    var part = list.filter(function (b) { var bn = k(b.name); return bn && (bn.indexOf(n) >= 0 || (bn.length >= 4 && n.indexOf(bn) >= 0)); });
    return part.length === 1 ? String(part[0].code) : '';
  }
  /* ชื่อสาขาเขียนได้หลายแบบ (สาขาโลตัสศรีนครินทร์ · Lotus's ศรีนครินทร์ · แปซิฟิคปาร์ค/แปซิฟิกพาร์ค)
     branchKey = รูปที่ใช้เทียบ: ตัดคำว่าสาขา/ชื่อแบรนด์ · ชื่อห้างภาษาอังกฤษเป็นไทย · ตัดวรรณยุกต์ การันต์ ช่องว่าง · ค ข → ก */
  var CHAIN = [[/lotus'?s|tesco\s*lotus|เทสโก้\s*โลตัส|เทสโก้/g, 'โลตัส'], [/big\s*c/g, 'บิ๊กซี'], [/central/g, 'เซ็นทรัล'], [/robinson/g, 'โรบินสัน'],
    [/the\s*mall/g, 'เดอะมอลล์'], [/ปาร์ค|park/g, 'พาร์ค']];
  function branchKey(name) {
    var t = String(name || '').toLowerCase();
    CHAIN.forEach(function (c) { t = t.replace(c[0], c[1]); });
    t = t.replace(/สาขา|ซานตาเฟ่|ซานต้าเฟ่|santa\s*fe|ห้าง/g, '').replace(/[\u0E47-\u0E4E]/g, '').replace(/[^a-z0-9\u0E00-\u0E7F]/g, '');
    return t.replace(/[คข]/g, 'ก').replace(/มอลล/g, 'มอล');
  }
  function bigrams(t) { var m = {}; for (var i = 0; i < t.length - 1; i++) { var g = t.substr(i, 2); m[g] = (m[g] || 0) + 1; } return m; }
  function dice(a, b) {
    if (a.length < 2 || b.length < 2) return 0;
    var A = bigrams(a), B = bigrams(b), n = 0, tot = a.length - 1 + b.length - 1;
    for (var g in A) if (B[g]) n += Math.min(A[g], B[g]);
    return 2 * n / tot;
  }
  /* → {code, name, score, how, auto, pick} หรือ null · learned = {branchKey: code} ที่ผู้ใช้เคยจับคู่
     auto = มั่นใจพอให้ใส่รหัสตอนนำเข้า · pick = เลือกไว้ให้ในหน้าจับคู่ (ยังแก้ได้) */
  function suggestBranch(name, list, learned) {
    var k = branchKey(name); if (k.length < 3 || !list || !list.length) return null;
    var byCode = {}; list.forEach(function (b) { byCode[String(b.code)] = b; });
    var lc = learned && learned[k];
    if (lc && byCode[lc]) return { code: String(lc), name: byCode[lc].name, score: 1, how: 'เคยจับคู่', auto: true, pick: true };
    var sc = list.map(function (b) {
      var bk = branchKey(b.name), v = bk === k ? 1 : (bk.length >= 4 && k.length >= 4 && (bk.indexOf(k) >= 0 || k.indexOf(bk) >= 0)) ? 0.9 : dice(k, bk);
      return { b: b, v: v };
    }).sort(function (x, y) { return y.v - x.v; });
    var best = sc[0], gap = best.v - (sc[1] ? sc[1].v : 0);
    if (best.v < 0.55) return null;
    var sure = gap >= 0.1;
    return { code: String(best.b.code), name: best.b.name, score: Math.round(best.v * 100) / 100, how: best.v === 1 ? 'ตรงทะเบียน' : 'ใกล้เคียง ' + Math.round(best.v * 100) + '%',
      auto: sure && best.v >= 0.8, pick: sure && best.v >= 0.6 };
  }
  /* ทะเบียนฮับไม่มีสาขา Santa Fe FS → ชื่อสาขา FS เอาจากเคสที่ลงระบบแล้ว ("8036 ยูเนียนมอลล์") ชื่อที่ใช้บ่อยสุดต่อรหัส */
  function branchNamesFromRows(brs) {
    var cnt = {}, out = {};
    (brs || []).forEach(function (s) {
      var m = String(s || '').match(/^(\d{4})\s+(.+)$/); if (!m) return;
      var n = clean(m[2]); (cnt[m[1]] = cnt[m[1]] || {})[n] = (cnt[m[1]][n] || 0) + 1;
    });
    Object.keys(cnt).forEach(function (c) { var best = '', bn = 0; for (var n in cnt[c]) if (cnt[c][n] > bn) { best = n; bn = cnt[c][n]; } out[c] = best; });
    return out;
  }
  /* รายชื่อสาขา FS = รหัสในตาราง Business Zone + รหัส 8xxx ที่เคยพบในข้อมูล → {code, name, brand, z (BZM), o (Owner)} */
  function fsList(names) {
    names = names || {}; var codes = {};
    Object.keys(FS_ZONE).forEach(function (c) { codes[c] = 1; });
    Object.keys(names).forEach(function (c) { if (/^8\d{3}$/.test(c)) codes[c] = 1; });
    return Object.keys(codes).sort().map(function (c) { var f = FS_ZONE[c] || {}; return { code: c, name: names[c] || '', brand: 'FS', z: f.z || '', o: f.o || '' }; });
  }
  /* เดือนจากชื่อชีต เช่น "Nov 26" → 2026-11 (ชีตชื่อเดือนอย่างเดียว = ไม่รู้ปี → ว่าง) */
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function monthFromSheet(name) {
    var m = String(name || '').trim().toLowerCase().match(/^([a-z]{3})[a-z]*\.?\s*'?(\d{2}|\d{4})$/);
    if (!m || !MON[m[1]]) return '';
    var y = +m[2]; if (y < 100) y += y > 50 ? 2500 : 2000; if (y > 2400) y -= 543;
    return y + '-' + pad(MON[m[1]]);
  }
  function hash(str) { var h = 5381; for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function parseFb(aoa, branchAoa, opts) {
    opts = opts || {};
    var hi = -1;
    for (var i = 0; i < Math.min(aoa.length, 12); i++) {
      var h = (aoa[i] || []).map(clean);
      if (h.indexOf('complain') >= 0 && h.indexOf('รหัส') >= 0) { hi = i; break; }
    }
    if (hi < 0) throw new Error('ไม่พบหัวคอลัมน์ complain / รหัส — ต้องเป็นชีต "รายละเอียด Complaint" จากไฟล์สรุป Complain FB');
    var H = aoa[hi].map(clean), ix = function (n) { return H.indexOf(n); };
    var C = { no: ix('NO.'), brand: ix('แบรนด์'), d: ix('วันที่'), code: ix('รหัส'), br: ix('สาขา'), t: ix('complain'), cost: ix('ค่าใช้จ่าย'), doc: ix('เลขที่เอกสาร'), sev: ix('ระดับความรุนแรง'), closed: ix('วันที่ปิดเคส'), days: ix('จำนวนวันรวม'), note: ix('หมายเหตุ'), raw: ix('สเต๊กไม่สุก') };
    var cats = FB_CATS.concat(FB_CATS_V2).map(function (c) { return [ix(c[0]), c[1], c[0]]; }).filter(function (c) { return c[0] >= 0; });
    var v2 = FB_CATS_V2.some(function (c) { return ix(c[0]) >= 0; });
    /* ไม่มีคอลัมน์แบรนด์และไม่มีรหัส → ดูชื่อไฟล์บนหัวตาราง ("สรุปเรื่อง complain ซานตาเฟ่") ทะเบียนฮับมีแต่สาขา KT */
    var title = aoa.slice(0, hi).map(function (r) { return (r || []).map(clean).join(' '); }).join(' ');
    var fileBrand = /ซานตา|santa\s*fe/i.test(title) ? 'KT' : /เจ๊แดง/.test(title) ? 'JD' : '';
    var reg = {};
    (branchAoa || []).forEach(function (r) { if (r && /^\d{4}$/.test(clean(r[0]))) reg[clean(r[0])] = { name: clean(r[1]), bzm: clean(r[2]) }; });
    var bzmFb = opts.bzmMap || {}, month = opts.month || '';   // ไฟล์ .xls รุ่นเก่าไม่มี BZM → ใช้ BZM ล่าสุดที่ระบบจำไว้จากไฟล์รุ่นใหม่
    var skip = opts.skipSrc || {}, st = { cases: 0, dupSrc: 0, noBrand: 0, noDate: 0, dmin: '9999', dmax: '0000', byBrand: { KT: 0, FS: 0, JD: 0 }, closed: 0, nocat: 0, dateFix: 0, bzmGuess: 0, byName: 0, noCode: 0 };
    var nameCode = typeof opts.branchCode === 'function' ? opts.branchCode : null;
    var rows = [], seen = {};
    for (var r = hi + 1; r < aoa.length; r++) {
      var a = aoa[r]; if (!a) continue;
      var text = clean(a[C.t]); if (!text) continue;
      /* แถวสรุปท้ายตาราง ("เปอร์เซ็นต์แต่ละเรื่อง") มีแต่ข้อความ ไม่มีเลขที่ วันที่ รหัส สาขา → ไม่ใช่เคส */
      if ([C.no, C.d, C.code, C.br, C.brand].every(function (k) { return k < 0 || clean(a[k]) === ''; })) continue;
      st.cases++;
      var fileCode = clean(a[C.code]), code = fileCode, byName = false;
      if (!code && nameCode && clean(a[C.br])) { code = nameCode(clean(a[C.br])) || ''; byName = !!code; }
      var b = brandOf(a[C.brand], '') || (/^8/.test(code) ? 'FS' : /^5/.test(code) ? 'KT' : '') || fileBrand;
      if (!b) { st.noBrand++; continue; }
      var dt = parseDT(a[C.d]), dateNote = '';
      /* ปีพิมพ์เป็น 2 หลัก (13/4/69) Excel อ่านเป็น ค.ศ. 1969 → พ.ศ. 2569 = 2026 */
      if (dt && +dt.d.slice(0, 4) < 2000) { dt = { d: (1957 + +dt.d.slice(2, 4)) + dt.d.slice(4), t: dt.t }; st.dateFix++; }
      /* พิมพ์ปี พ.ศ. ลงช่องวันที่ (Excel เก็บเป็นปี 2568) → ลบ 543 · ปีไม่ตรงเดือนของไฟล์ (พิมพ์ 2568 ในไฟล์ 11.69) → ใช้ปีของไฟล์ ถ้าเดือนห่างไม่เกิน 1 เดือน */
      if (dt && +dt.d.slice(0, 4) > 2400) {
        var orig = dt.d.slice(8, 10) + '/' + dt.d.slice(5, 7) + '/' + dt.d.slice(0, 4);
        dt = { d: (+dt.d.slice(0, 4) - 543) + dt.d.slice(4), t: dt.t };
        if (month && dt.d.slice(0, 4) !== month.slice(0, 4)) {
          var fy = +month.slice(0, 4), fm = +month.slice(5, 7), dm = +dt.d.slice(5, 7), near = [-1, 0, 1].some(function (k) { return ((fm - 1 + k + 12) % 12) + 1 === dm; });
          var yy = dm === 12 && fm === 1 ? fy - 1 : dm === 1 && fm === 12 ? fy + 1 : fy;
          if (near && Math.abs(yy - +dt.d.slice(0, 4)) === 1) { dt = { d: yy + dt.d.slice(4), t: dt.t }; dateNote = orig; st.dateFix++; }
        }
      }
      /* วันที่ว่างหรือพิมพ์ผิด (01/0/2026) → ใช้วันที่ 1 ของเดือนตามชื่อไฟล์ และบอกไว้ในหมายเหตุ */
      if (!dt && month) { dateNote = clean(a[C.d]) || 'ว่าง'; dt = { d: month + '-01', t: '' }; st.dateFix++; }
      if (!dt) { st.noDate++; continue; }
      if (dt.d < st.dmin) st.dmin = dt.d; if (dt.d > st.dmax) st.dmax = dt.d;
      var m = maskPii(text), c = [];
      var topics = [];
      cats.forEach(function (k) { var v = a[k[0]]; if (v != null && clean(v) !== '' && clean(v) !== '0') { if (c.indexOf(k[1]) < 0) c.push(k[1]); topics.push(k[2]); } });
      var raw = C.raw >= 0 && a[C.raw] != null && clean(a[C.raw]) !== '' && clean(a[C.raw]) !== '0';
      if (!c.length) st.nocat++;
      var info = reg[code] || {}, closed = C.closed >= 0 ? parseDT(a[C.closed]) : null;
      if (!closed && C.closed >= 0 && clean(a[C.closed])) closed = { d: clean(a[C.closed]) };
      var extra = { status: closed ? 'done' : 'new' };
      if (dateNote) extra.dateInFile = dateNote;
      if (closed) { extra.closedAt = closed.d; st.closed++; }
      if (C.cost >= 0 && clean(a[C.cost])) extra.cost = clean(a[C.cost]);
      if (C.doc >= 0 && clean(a[C.doc])) extra.docNo = clean(a[C.doc]);
      if (C.sev >= 0 && clean(a[C.sev])) extra.severity = clean(a[C.sev]);
      if (C.days >= 0 && clean(a[C.days])) extra.days = clean(a[C.days]);
      if (C.note >= 0 && clean(a[C.note])) extra.note = clean(a[C.note]);
      if (raw) extra.undercooked = true;
      if (c.length > 1) extra.cats = c.slice(1);
      if (v2 && topics.length) extra.topics = topics;
      if (byName) { extra.codeFrom = 'name'; st.byName++; } else if (!code) st.noCode++;
      if (!fileCode && clean(a[C.br])) extra.brInFile = clean(a[C.br]);
      if (m.masked) extra.masked = true;
      var src = 'fb|' + dt.d + '|' + fileCode + '|' + hash(m.text.toLowerCase()), n = (seen[src] = (seen[src] || 0) + 1);
      if (n > 1) src += '#' + n;
      if (skip[src]) { st.dupSrc++; continue; }
      var nm = info.name || clean(a[C.br]), z = info.bzm || '';
      if (!z && bzmFb[code]) { z = bzmFb[code]; extra.bzmFrom = 'map'; st.bzmGuess++; }
      rows.push({ src_id: src, state: 'staging', b: b, d: dt.d, t: '', ty: 'ไม่พอใจ', br: (code + ' ' + nm).trim(), z: z, o: '', s: null, c: m.text, sub: c[0] || '', main: '', extra: extra, edited: false });
      st.byBrand[b]++;
    }
    return { rows: rows, csat: [], stats: st };
  }


  /* ───────── ไฟล์สรุป CSAT/NPS ตามป้าย Location_Meta6 (เช่น "csat 6.69.xlsx") ─────────
     คอลัมน์: Location_Meta6 · csat_score · nps_score · n  → CSAT/NPS รายเดือนต่อ BZM (KT/เจ๊แดง) หรือ Owner (FS)
     FS แมปป้ายผู้ติดต่อเป็น Owner · Owner ที่มีหลายป้าย (SKF Cuisine) เฉลี่ยค่าของแต่ละป้าย (รวมกันหาร จำนวนป้าย)
     BZM ที่ซ้ำหลายแถว (เช่น นพชัย) รวมโดยถ่วงน้ำหนักด้วยจำนวนใบ */
  var JD_NAMES = /จุรีพร|พิมพ์พิชชา|พิมพ์พัชชา|^พี่อีฟ$|^พี่อ้อย$/;
  function parseCsatSummary(aoa) {
    var hi = -1;
    for (var i = 0; i < Math.min(aoa.length, 10); i++) {
      var h = (aoa[i] || []).map(clean);
      if (h.indexOf('Location_Meta6') >= 0 && h.indexOf('csat_score') >= 0) { hi = i; break; }
    }
    if (hi < 0) throw new Error('ไม่พบหัวคอลัมน์ Location_Meta6 / csat_score');
    var H = aoa[hi].map(clean), iL = H.indexOf('Location_Meta6'), iC = H.indexOf('csat_score'), iN = H.indexOf('nps_score'), iNn = H.indexOf('n');
    var groups = {}, unknown = [], blank = 0;
    for (var r = hi + 1; r < aoa.length; r++) {
      var a = aoa[r]; if (!a) continue;
      var lab = normLab(a[iL]), has = a[iC] != null && a[iC] !== '' && !isNaN(+a[iC]);
      if (!lab || !has) { if (lab || a[iC] != null) blank++; continue; }
      var b, k;
      if (OWNER_OF[lab]) { b = 'FS'; k = OWNER_OF[lab]; }
      else if (KT_LABEL[lab] || KT_LABEL[person(lab)] || /\(.+\)/.test(lab)) { k = KT_LABEL[lab] || KT_LABEL[person(lab)] || person(lab); b = JD_NAMES.test(k) ? 'JD' : 'KT'; }
      else { unknown.push(lab); continue; }
      var key = b + '|' + k;
      (groups[key] = groups[key] || { b: b, k: k, list: [] }).list.push({
        cs: +a[iC], np: iN >= 0 && a[iN] != null && !isNaN(+a[iN]) ? +a[iN] : 0, n: iNn >= 0 ? (parseInt(a[iNn], 10) || 0) : 0 });
    }
    var csat = Object.keys(groups).sort().map(function (key) {
      var g = groups[key], L = g.list, n = L.reduce(function (x, y) { return x + y.n; }, 0), cs, np;
      if (g.b === 'FS' && L.length > 1) {
        cs = L.reduce(function (x, y) { return x + y.cs; }, 0) / L.length; np = L.reduce(function (x, y) { return x + y.np; }, 0) / L.length;
      } else {
        var w = n || L.length;
        cs = L.reduce(function (x, y) { return x + y.cs * (n ? y.n : 1); }, 0) / w; np = L.reduce(function (x, y) { return x + y.np * (n ? y.n : 1); }, 0) / w;
      }
      return { b: g.b, k: g.k, n: n, cs: r1(cs), np: r1(np), labels: L.length };
    });
    return { csat: csat, unknown: unknown, blank: blank };
  }
  /* เดาเดือนจากชื่อไฟล์ เช่น "csat 6.69" = มิ.ย. 2569 → 2026-06 (ไม่เจอ = ว่าง) */
  function monthFromName(name) {
    var m = String(name || '').match(/(\d{1,2})[.\-\/](\d{2,4})/); if (!m) return '';
    var mo = +m[1], y = +m[2]; if (mo < 1 || mo > 12) return '';
    if (y < 100) y += 2500; if (y > 2400) y -= 543;
    return y + '-' + pad(mo);
  }


  /* ───────── หัวข้อที่กำหนด (ตามรายงานสรุป Comment ของ Looker) — ใช้เป็นตัวเลือกในดรอปดาวน์ ───────── */
  var DEFINED_ORDER = [
    'Food Taste', 'Food Waiting Time', 'Cooked Food Quality', 'Food Variety', 'Food Ingredient', 'Food Freshness', 'Food Portion', 'Food Hygiene',
    'Staff Manner', 'Staff Service Quality', 'Overall Service', 'Staff Attentiveness', 'Staff Recommendation', 'Staff Speed', 'Staff Knowledge and Competency',
    'Cleanliness', 'Price', 'Promotion', 'Dining Facility', 'Restaurant Policy'
  ];
  var DEFINED_SUBS = DEFINED_ORDER.map(function (k) { return [CAT[k][0], CAT[k][1]]; });

  /* แนะนำหัวข้อจากข้อความ — เลือกได้เฉพาะ "หัวข้อที่กำหนด" · กติกาเรียงตามลำดับ ตัวแรกที่ตรงชนะ
     1) หัวข้ออื่นในใบสำรวจเดียวกันที่แพลตฟอร์มติดไว้ (extra.cats) ถ้าเป็นหัวข้อที่กำหนด  2) คำสำคัญในข้อความ */
  var RULES = [
    ['Food Hygiene', /แมลง|เส้นผม|ผมใน|มีผม|ขนใน|หนอน|สิ่งแปลกปลอม|ท้องเสีย|ท้องร่วง|อาหารเป็นพิษ|ปวดท้อง|เศษพลาสติก|เศษกระดูก|เศษแก้ว|ลวด|อาหารสกปรก/],
    ['Food Freshness', /ไม่สด|ความสด|สดใหม่|หมดอายุ|บูด|เน่า|หืน|ค้างคืน|อาหารเก่า|ไม่ใหม่/],
    ['Food Waiting Time', /รอ.{0,8}(?:นาน|ช้า)|อาหาร.{0,6}(?:ช้า|นาน)|(?:ช้า|นาน).{0,6}อาหาร|กว่าจะได้|รอ\s*\d+\s*นาที|ออกช้า|เสิร์ฟช้า|ทำช้า|รอนาน/],
    ['Cooked Food Quality', /ไม่สุก|ดิบ|สุกเกิน|สุกไป|สุกพอดี|ไหม้|แห้ง|แข็ง|เหนียว|ชืด|อาหารเย็น|ไม่ร้อน|ร้อนๆ|นุ่ม|ฉ่ำ|กรอบ|เละ|คุณภาพอาหาร|คุณภาพของอาหาร|มาตรฐานอาหาร/],
    ['Food Taste', /อร่อย|รสชาติ|รสจัด|เค็ม|หวาน|จืด|เผ็ด|เปรี้ยว|กลมกล่อม|หอม|ถูกปาก|แซ่บ|ปรุงรส|เลิศรส|น้ำซุป|น้ำจิ้ม|ซอส/],
    ['Food Variety', /หลากหลาย|เมนู(?:น้อย|เยอะ|ใหม่|เพิ่ม)|เพิ่มเมนู|อยากให้มีเมนู|ตัวเลือก|เมนูให้เลือก/],
    ['Food Ingredient', /วัตถุดิบ|ส่วนผสม|เนื้อสัตว์|ผัก/],
    ['Food Portion', /ปริมาณ|น้อยไป|น้อยมาก|เยอะ|จานเล็ก|ชิ้นเล็ก|ชิ้นใหญ่|ไม่อิ่ม|ให้น้อย|ให้เยอะ|พอดีคำ|ขนาด/],
    ['Price', /ราคา|แพง|ถูก(?!ปาก)|คุ้ม|ค่าใช้จ่าย|ค่าบริการ|vat|service\s*charge|บาท/i],
    ['Promotion', /โปร|ส่วนลด|คูปอง|แถม|แต้ม|สมาชิก|voucher|ดีล|promotion|บัตรกำนัล/i],
    ['Restaurant Policy', /นโยบาย|กฎ|ระเบียบ|จองโต๊ะ|การจอง|เวลา(?:เปิด|ปิด)|ปิดร้าน|ไม่รับ|ขั้นต่ำ|ต้องสั่ง|บัตรเครดิต|โอนเงิน|ใบเสร็จ|ใบกำกับ/],
    ['Staff Speed', /รวดเร็ว|ทันใจ|ฉับไว|บริการเร็ว|เร็วมาก/],
    ['Cleanliness', /สะอาด|สกปรก|เลอะ|ฝุ่น|เหม็น|คราบ/],
    ['Dining Facility', /แอร์|โต๊ะ|เก้าอี้|ที่นั่ง|จอดรถ|ห้องน้ำ|เสียงดัง|เพลง|wifi|ไวไฟ|ปลั๊ก|ชาร์จ|บรรยากาศ|แสง|พื้นที่|ตกแต่ง|ลิฟต์|สิ่งอำนวย/i],
    ['Staff Manner', /สุภาพ|ยิ้ม|มารยาท|พูดจา|พูดไม่ดี|หน้าบึ้ง|น่ารัก|ใจดี|เป็นกันเอง|กิริยา|อัธยาศัย|หยาบ|ตวาด|ใจเย็น|ใจร้อน|ทัศนคติ|น้ำเสียง|ท่าทาง|ไหว้|ต้อนรับ|ทักทาย/],
    ['Staff Attentiveness', /เอาใจใส่|ใส่ใจ|ดูแล|เติมน้ำ|ถามไถ่|ไม่สนใจ|ไม่มาดู|เรียก(?:แล้ว)?ไม่|เช็คโต๊ะ|เก็บจาน|กระตือรือร้น/],
    ['Staff Knowledge and Competency', /ความรู้|รู้เมนู|ไม่รู้|อธิบาย|ตอบคำถาม|ชำนาญ|เก่ง|เชี่ยวชาญ|ให้ข้อมูล|ไม่เข้าใจ|ตอบไม่ได้/],
    ['Staff Recommendation', /พนักงาน.{0,8}แนะนำ|แนะนำ(?:เมนู|อาหาร|สินค้า)/],
    ['Staff Speed', /รวดเร็ว|เร็ว|ทันใจ|ฉับไว|ช้า|นาน/],
    ['Staff Service Quality', /บริการ|พนักงาน|service|เสิร์ฟ|แคชเชียร์|ผู้จัดการ|น้อง/i],
    ['Overall Service', /ทุกอย่าง|โดยรวม|ประทับใจ|เยี่ยม|ดีมาก|ชอบ|โอเค|เหมือนเดิม|ดีเลย|ดีค่ะ|ดีครับ|\bgood\b|excellent/i]
  ];
  /* → { sub, main, how } หรือ null ถ้าไม่เข้ากติกาใดเลย (how = ที่มาของคำแนะนำ ไว้โชว์ในหน้าตรวจ) */
  function suggestSub(text, extra) {
    var cats = extra && extra.cats || [];
    for (var i = 0; i < cats.length; i++) {
      var h = CAT[clean(cats[i])];
      if (h && !h[2]) return { sub: h[0], main: h[1], how: 'หัวข้ออื่นในใบสำรวจเดียวกัน' };
    }
    var t = clean(text).toLowerCase(); if (!t) return null;
    /* ข้อความพูดหลายเรื่อง → เอากติกาที่ตรงก่อนตามลำดับด้านบน (เฉพาะเจาะจงมาก่อน กว้างไว้ท้าย) */
    for (var j = 0; j < RULES.length; j++) {
      var m = RULES[j][1].exec(t);
      if (m) { var c = CAT[RULES[j][0]]; return { sub: c[0], main: c[1], how: 'พบคำว่า “' + m[0] + '”' }; }
    }
    return null;
  }

  /* ธงที่คำนวณสดจากเนื้อหาปัจจุบันของแถว (แก้แล้วธงหายเอง) */
  var FLAG_LABEL = {
    pii: 'อาจมีข้อมูลส่วนตัว', noise: 'ข้อความไม่มีเนื้อหา', nosub: 'ไม่มีหัวข้อ', nobranch: 'สาขาไม่อยู่ในทะเบียนฮับ',
    noz: 'ไม่มี BZM', newcat: 'หมวดใหม่', sugtopic: 'แก้หัวข้อให้แล้ว (เปลี่ยนได้)', dup: 'ซ้ำ', sug: 'ข้อเสนอแนะ', badty: 'ประเภทไม่ถูกต้อง'
  };
  function flagsOf(r, hubCodes) {
    var f = [], ex = r.extra || {};
    if (hasPii(r.c)) f.push('pii');
    if (isNoise(r.c)) f.push('noise');
    if (!r.sub) f.push('nosub');
    if (r.b === 'KT' && hubCodes && hubCodes.size) { var m = String(r.br).match(/^(\d{4})/); if (!m || !hubCodes.has(m[1])) f.push('nobranch'); }
    if (!r.z && !r.o) f.push('noz');      /* FS: ไฟล์ดิบมีชื่อผู้ติดต่อของโซน (ใส่ช่อง Owner ให้แล้ว) แต่ไม่มี BZM */
    if (ex.newcat && r.sub && !KNOWN_SUB[r.sub]) f.push('newcat');
    if (ex.sug && r.sub === ex.sug) f.push('sugtopic');
    if (ex.dup) f.push('dup');
    if (r.ty === 'ข้อเสนอแนะ') f.push('sug');
    else if (r.ty !== 'พอใจ' && r.ty !== 'ไม่พอใจ') f.push('badty');
    return f;
  }

  /* ───────── ไฟล์สรุป "Complain Voc" (คอมเมนต์ไม่พอใจทั้งชุด) ─────────
     parts = [{kind:'cls'|'det', aoa}] · cls = ชีตจัดหัวข้อแล้ว (หัวข้อหลัก/หัวข้อย่อย) · det = ชีตรายละเอียด (จำนวนหมวดคุณภาพ/บริการ)
     ทุกแถวเป็นไม่พอใจ · รหัสสาขาเลขแรก 5=KT 8=FS 4=JD · ชีตที่ซ้ำกันข้ามไป (ชีต cls มาก่อน) */
  var VS_MAIN = { 'คุณภาพอาหาร': 'หมวดคุณภาพ', 'หมวดคุณภาพอาหาร': 'หมวดคุณภาพ', 'หมวดคุณภาพ': 'หมวดคุณภาพ',
                  'การบริการ': 'หมวดพนักงานและการบริการ', 'หมวดพนักงานและการบริการ': 'หมวดพนักงานและการบริการ' };
  function vsCode(v) { return v == null ? '' : String(v).trim().replace(/\.0+$/, ''); }
  function vsBrandByCode(code) { return { '5': 'KT', '8': 'FS', '4': 'JD' }[String(code).charAt(0)] || ''; }
  function vsKind(aoa) {
    for (var i = 0; i < Math.min(aoa.length, 10); i++) {
      var h = (aoa[i] || []).map(clean);
      if (h.indexOf('หัวข้อหลัก') >= 0 && h.indexOf('รหัส') >= 0) return 'cls';
      if (h.indexOf('คอมเม้นท์') >= 0 && h.some(function (x) { return x.indexOf('จำนวน หมวดคุณภาพ') === 0; })) return 'det';
    }
    return '';
  }
  function parseVocSummary(parts, opts) {
    opts = opts || {};
    var skip = opts.skipSrc || {}, st = { cases: 0, dupSrc: 0, noBrand: 0, noDate: 0, dmin: '9999', dmax: '0000', byBrand: { KT: 0, FS: 0, JD: 0 }, closed: 0, nocat: 0, amb: 0 };
    var rows = [], seen = {}, keys = {};
    var order = parts.slice().sort(function (x, y) { return (x.kind === 'cls' ? 0 : 1) - (y.kind === 'cls' ? 0 : 1); });
    order.forEach(function (part) {
      var aoa = part.aoa, hi = -1, H = null;
      for (var i = 0; i < Math.min(aoa.length, 10); i++) {
        var h = (aoa[i] || []).map(clean);
        if (part.kind === 'cls' ? (h.indexOf('หัวข้อหลัก') >= 0 && h.indexOf('รหัส') >= 0) : (h.indexOf('คอมเม้นท์') >= 0)) { hi = i; H = h; break; }
      }
      if (hi < 0) return;
      var ix = function (n) { return H.indexOf(n); };
      var iD = ix('วันที่'), iK = ix('รหัส'), iBr = ix('สาขา'), iZ = ix('BZM');
      var iB = part.kind === 'cls' ? iZ - 1 : ix('Branch type');
      var iC = part.kind === 'cls' ? ix('หัวข้อย่อย') - 1 : ix('คอมเม้นท์');
      var iSub = part.kind === 'cls' ? ix('หัวข้อย่อย') : ix('อื่นๆ');
      var iMain = part.kind === 'cls' ? ix('หัวข้อหลัก') : -1;
      var iQ = ix('จำนวน หมวดคุณภาพ'), iS = ix('จำนวน หมวดบริการ');
      var g = function (a, k) { return k >= 0 ? a[k] : null; };
      for (var r = hi + 1; r < aoa.length; r++) {
        var a = aoa[r]; if (!a) continue;
        var text = clean(g(a, iC)); if (!text) continue;
        var code = vsCode(g(a, iK));
        var bv = clean(g(a, iB)).toUpperCase();
        var b = (bv === 'KT' || bv === 'FS' || bv === 'JD') ? bv : (brandOf(clean(g(a, iB)), '') || vsBrandByCode(code));
        if (!b) { st.noBrand++; continue; }
        var dt = parseDT(g(a, iD)); if (!dt) { st.noDate++; continue; }
        if (dt.d < st.dmin) st.dmin = dt.d; if (dt.d > st.dmax) st.dmax = dt.d;
        var m = maskPii(text);
        var key = dt.d + '|' + code + '|' + m.text.replace(/\s+/g, '').slice(0, 24);
        if (keys[key]) { st.dupSrc++; continue; }
        keys[key] = 1;
        var sub = '', main = '', amb = false;
        if (part.kind === 'cls') {
          sub = clean(g(a, iSub));
          main = VS_MAIN[clean(g(a, iMain))] || 'หมวดอื่นๆ';
        } else {
          var q = Number(g(a, iQ)) || 0, sv = Number(g(a, iS)) || 0;
          amb = !!(q && sv);
          main = q ? 'หมวดคุณภาพ' : (sv ? 'หมวดพนักงานและการบริการ' : 'หมวดอื่นๆ');
          var raw = clean(g(a, iSub));
          if (CAT[raw]) { sub = CAT[raw][0]; main = CAT[raw][1]; } else sub = raw;
        }
        if (!main) st.nocat++;
        if (amb) st.amb++;
        var info = { name: clean(g(a, iBr)), bzm: clean(g(a, iZ)) };
        var src = 'vs|' + dt.d + '|' + code + '|' + hash(m.text.toLowerCase());
        var n = (seen[src] = (seen[src] || 0) + 1); if (n > 1) src += '#' + n;
        if (skip[src]) { st.dupSrc++; continue; }
        var extra = { status: 'new', src: 'summary' };
        if (amb) extra.amb = true;
        if (m.masked) extra.masked = true;
        st.cases++;
        rows.push({ src_id: src, state: 'staging', b: b, d: dt.d, t: '', ty: 'ไม่พอใจ', br: (code + ' ' + info.name).trim(),
          z: person(info.bzm), o: '', s: null, c: m.text, sub: sub, main: main, extra: extra, edited: false });
        st.byBrand[b]++;
      }
    });
    return { rows: rows, csat: [], stats: st };
  }

  /* ───────── รายงานคอมเมนต์ (แบบ "รายละเอียด Comment ต่างๆ" ของแดชบอร์ด) ─────────
     ชีตละแบรนด์ (ชื่อชีต KT / FS) · คอลัมน์: ลำดับ · ประเภท · สาขา · BZM · (Owner) · วันที่ · เวลา · คะแนน · คอมเมนต์ · หัวข้อย่อย · หัวข้อหลัก
     ไม่มีเลขใบสำรวจ → กันซ้ำด้วย วันที่ + รหัสสาขา + ข้อความ (opts.skipText = คอมเมนต์ที่มีในระบบแล้ว) · ไม่มี CSAT/NPS ในไฟล์ */
  var SUB_MAIN = {};
  Object.keys(CAT).forEach(function (k) { SUB_MAIN[CAT[k][0]] = CAT[k][1]; });
  function rptHead(aoa) {
    for (var i = 0; i < Math.min(aoa.length, 10); i++) {
      var h = (aoa[i] || []).map(clean);
      if (h.indexOf('ประเภท') >= 0 && h.indexOf('สาขา') >= 0 && h.indexOf('วันที่') >= 0 && (h.indexOf('คอมเมนต์') >= 0 || h.indexOf('คอมเม้นท์') >= 0)) return i;
    }
    return -1;
  }
  function rptKind(aoa) { return rptHead(aoa) >= 0; }
  function textKey(d, code, text) { return d + '|' + code + '|' + clean(text).replace(/\s+/g, '').toLowerCase(); }
  function rptDate(v) {
    if (typeof v === 'string') {
      var x = v.trim().match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2})$/);   // 30/11/26 · ปี 2 หลัก: ≤ 50 = ค.ศ. 20xx · มากกว่า = พ.ศ. 25xx
      if (x) { var y = +x[3]; y = y <= 50 ? 2000 + y : 2500 + y - 543; v = x[1] + '/' + x[2] + '/' + y; }
    }
    return parseDT(v);
  }
  function rptTime(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') { var m = Math.round((v % 1) * 1440); return pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60); }
    var x = String(v).match(/(\d{1,2})[:.](\d{2})/);
    return x ? pad(x[1]) + ':' + x[2] : '';
  }
  function rptMain(sub, main) {
    if (SUB_MAIN[sub]) return SUB_MAIN[sub];
    var t = clean(main);
    if (/คุณภาพ|อาหาร/.test(t)) return M_Q;
    if (/พนักงาน|บริการ/.test(t)) return M_S;
    return t ? M_O : '';
  }
  function parseVocReport(parts, opts) {
    opts = opts || {};
    var skip = opts.skipSrc || {}, skipText = opts.skipText || {};
    var st = { responses: 0, cases: 0, noBrand: 0, noDate: 0, dupSrc: 0, dupText: 0, noise: 0, masked: 0, sugEmpty: 0, byBrand: { KT: 0, FS: 0, JD: 0 }, types: { 'พอใจ': 0, 'ไม่พอใจ': 0, 'ข้อเสนอแนะ': 0 }, newcat: {}, dmin: '9999', dmax: '0000' };
    var rows = [], seen = {}, dupKey = {};
    parts.forEach(function (part) {
      var aoa = part.aoa, hi = rptHead(aoa); if (hi < 0) return;
      var H = aoa[hi].map(clean), ix = function (n) { return H.indexOf(n); };
      var C = { d: ix('วันที่'), t: ix('เวลา'), ty: ix('ประเภท'), br: ix('สาขา'), z: ix('BZM'), o: ix('Owner'), s: ix('คะแนน'),
                c: ix('คอมเมนต์') >= 0 ? ix('คอมเมนต์') : ix('คอมเม้นท์'), sub: ix('หัวข้อย่อย'), main: ix('หัวข้อหลัก') };
      var g = function (a, k) { return C[k] >= 0 ? a[C[k]] : null; };
      var sheetBrand = brandOf(part.name, '');
      for (var r = hi + 1; r < aoa.length; r++) {
        var a = aoa[r]; if (!a) continue;
        var text = clean(g(a, 'c')); if (!text) continue;
        st.responses++;
        var br = clean(g(a, 'br')), code = (br.match(/^(\d{4})/) || [])[1] || '';
        var b = sheetBrand || vsBrandByCode(code);
        if (!b) { st.noBrand++; continue; }
        var dt = rptDate(g(a, 'd'));
        if (!dt) { st.noDate++; continue; }
        if (dt.d < st.dmin) st.dmin = dt.d; if (dt.d > st.dmax) st.dmax = dt.d;
        var m = maskPii(text);
        if (skipText[textKey(dt.d, code, m.text)]) { st.dupSrc++; continue; }
        var src = 'vr|' + dt.d + '|' + code + '|' + hash(m.text.toLowerCase()), n = (seen[src] = (seen[src] || 0) + 1);
        if (n > 1) src += '#' + n;
        if (skip[src]) { st.dupSrc++; continue; }
        if (m.masked) st.masked++;
        var sv = g(a, 's'), score = sv == null || sv === '' || isNaN(+sv) ? null : +sv;
        var ty = score != null ? (score <= 4 ? 'ไม่พอใจ' : 'พอใจ') : (clean(g(a, 'ty')) === 'ไม่พอใจ' ? 'ไม่พอใจ' : 'พอใจ');
        var sub = clean(g(a, 'sub')), main = rptMain(sub, g(a, 'main')), extra = {};
        if (CAT[sub]) { main = CAT[sub][1]; sub = CAT[sub][0]; }
        if (!sub) { var g0 = suggestSub(m.text, {}); if (g0) { sub = g0.sub; main = g0.main; extra.sug = g0.sub; extra.was = ''; } }
        else if (!SUB_MAIN[sub]) { extra.newcat = true; st.newcat[sub] = (st.newcat[sub] || 0) + 1; }
        var noise = isNoise(text), k = b + '|' + dt.d + '|' + code + '|' + ty + '|' + m.text.toLowerCase(), dup = !!dupKey[k];
        dupKey[k] = 1;
        if (noise) { st.noise++; extra.noise = true; }
        if (dup) { st.dupText++; extra.dup = true; }
        if (m.masked) extra.masked = true;
        var z = clean(g(a, 'z')), o = clean(g(a, 'o'));
        if (b === 'FS') { var fz = FS_ZONE[code]; if (fz) { z = fz.z; o = fz.o; } else if (!o && OWNER_OF[normLab(z)]) o = OWNER_OF[normLab(z)]; }
        else z = KT_LABEL[z] || KT_LABEL[person(z)] || person(z);
        rows.push({ src_id: src, state: (noise || dup) ? 'drop' : 'staging', b: b, d: dt.d, t: rptTime(g(a, 't')) || dt.t, ty: ty, br: br, z: z, o: b === 'FS' ? o : '',
          s: score, c: m.text, sub: sub, main: main, extra: extra, edited: false });
        st.cases++; st.byBrand[b]++; st.types[ty]++;
      }
    });
    return { rows: rows, csat: [], stats: st };
  }

  /* ชีต → ตาราง (แบบ sheet_to_json header:1) และเติมค่าในช่องที่ผสานเซลล์ (merge) ให้ทุกแถว
     Excel เก็บค่าไว้แค่ช่องบนซ้ายของช่องผสาน แถวอื่นอ่านได้ค่าว่าง เช่น วันที่ผสาน 3 แถว
     → แถว 2-3 ไม่มีวันที่ แล้วถูกเดาเป็นวันที่ 1 ของเดือน */
  function sheetAoa(X, ws) {
    var aoa = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
    var ms = ws['!merges'] || [];
    if (!ms.length || !ws['!ref']) return aoa;
    var o = X.utils.decode_range(ws['!ref']).s;
    ms.forEach(function (m) {
      var top = aoa[m.s.r - o.r], v = top ? top[m.s.c - o.c] : null;
      if (v == null || v === '') return;
      for (var r = m.s.r; r <= m.e.r; r++) {
        var row = aoa[r - o.r]; if (!row) continue;
        for (var c = m.s.c; c <= m.e.c; c++) if (c - o.c >= 0 && (row[c - o.c] == null || row[c - o.c] === '')) row[c - o.c] = v;
      }
    });
    return aoa;
  }

  var api = { sheetAoa: sheetAoa, rptKind: rptKind, parseVocReport: parseVocReport, textKey: textKey, vsKind: vsKind, parseVocSummary: parseVocSummary, OWNER_OF: OWNER_OF, FS_ZONE: FS_ZONE, DEFINED_SUBS: DEFINED_SUBS, suggestSub: suggestSub, parseRaw: parseRaw, parseFb: parseFb, parseCsatSummary: parseCsatSummary, monthFromName: monthFromName, monthFromSheet: monthFromSheet, matchBranchName: matchBranchName, suggestBranch: suggestBranch, branchKey: branchKey, branchNamesFromRows: branchNamesFromRows, fsList: fsList, FB_CATS: FB_CATS, flagsOf: flagsOf, FLAG_LABEL: FLAG_LABEL, CAT: CAT, isNoise: isNoise, maskPii: maskPii, hasPii: hasPii, parseDT: parseDT, MAINS: [M_Q, M_S, M_O] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else global.FBImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
