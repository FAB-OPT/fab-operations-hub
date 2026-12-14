/* =======================================================================
   doc-library-core.js — ตรรกะล้วนของคลังเอกสาร (ไม่แตะหน้าจอ / เน็ต)
   ใช้ได้ทั้งในเบราว์เซอร์ (window.DLCore) และ node (ใช้ทดสอบ)
   · ช่องกรอก: ค่าอัตโนมัติ · ตรวจตัวเลข · รวมคะแนน + เกรด
   · ฟอร์ม: ตรวจความครบของเวอร์ชัน · ใบที่กรอก (ประวัติ) · ใช้ซ้ำ · ค้นหา
   · คำขอเคลือบ: ลำดับสถานะ ใครกดอะไรได้
   ======================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DLCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FIELD_TYPES = ['text', 'multiline', 'date', 'number', 'check', 'sum'];
  var ID_RE = /^[A-Za-z0-9_.:\-]{1,80}$/;
  var CELL_RE = /^[A-Z]{1,3}[0-9]{1,7}$/;

  function s(v) { return v == null ? '' : String(v); }

  /* พ.ศ. dd/mm/yyyy จาก YYYY-MM-DD */
  function beDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s(iso));
    return m ? m[3] + '/' + m[2] + '/' + (Number(m[1]) + 543) : '';
  }

  function autoValue(auto, ctx) {
    ctx = ctx || {};
    switch (auto) {
      case 'branchName': return s(ctx.branchName);
      case 'branchCode': return s(ctx.branchCode);
      case 'filler':     return s(ctx.filler);
      case 'today':      return beDate(ctx.todayISO);
    }
    return '';
  }

  function clampNumber(v, field) {
    var t = s(v).trim();
    if (t === '') return { value: '', error: '' };
    var n = Number(t);
    if (!isFinite(n)) return { value: t, error: 'ต้องเป็นตัวเลข' };
    if (field && field.min != null && field.min !== '' && n < Number(field.min)) return { value: t, error: 'ต่ำสุด ' + field.min };
    if (field && field.max != null && field.max !== '' && n > Number(field.max)) return { value: t, error: 'สูงสุด ' + field.max };
    return { value: t, error: '' };
  }

  /* ปัดเศษทศนิยมลอย (0.1+0.2) แล้วตัดศูนย์ท้าย */
  function fmtNum(n) { return String(Math.round(n * 1e6) / 1e6); }

  function gradeText(grade, total) {
    if (total === '' || !Array.isArray(grade)) return '';
    var n = Number(total);
    for (var i = 0; i < grade.length; i++) {
      var g = grade[i];
      if (n >= Number(g.min) && n <= Number(g.max)) return s(g.text);
    }
    return '';
  }

  /* ค่าทั้งหมดที่จะแสดง/พิมพ์: ค่าที่กรอก + ช่องรวม (sum) + ช่องเกรด (gradeOf) คำนวณสด */
  function computeValues(fields, values) {
    var out = {}, k;
    values = values || {};
    for (k in values) if (Object.prototype.hasOwnProperty.call(values, k)) out[k] = values[k];
    (fields || []).forEach(function (f) {
      if (f.type !== 'sum') return;
      var any = false, tot = 0;
      (f.of || []).forEach(function (key) {
        var t = s(values[key]).trim();
        if (t === '') return;
        var n = Number(t);
        if (isFinite(n)) { any = true; tot += n; }
      });
      out[f.key] = any ? fmtNum(tot) : '';
    });
    (fields || []).forEach(function (f) {
      if (f.gradeOf) out[f.key] = gradeText(f.grade, s(out[f.gradeOf]));
    });
    return out;
  }

  function isComputed(f) { return f.type === 'sum' || !!f.gradeOf; }

  function currentVersion(tpl) { return versionOf(tpl, tpl && tpl.current); }
  function versionOf(tpl, v) {
    var list = (tpl && tpl.versions) || [];
    for (var i = 0; i < list.length; i++) if (Number(list[i].v) === Number(v)) return list[i];
    return null;
  }

  function validateTemplate(tpl) {
    var err = [];
    if (!tpl || !s(tpl.name).trim()) err.push('ยังไม่ได้ตั้งชื่อฟอร์ม');
    var ver = currentVersion(tpl);
    if (!ver) { err.push('ยังไม่มีไฟล์ฟอร์ม'); return err; }
    if (!ver.pdfFileId && !ver.xlsxFileId) err.push('ต้องมีไฟล์ PDF หรือ Excel อย่างน้อยหนึ่งไฟล์');
    var seen = {}, byKey = {};
    (ver.fields || []).forEach(function (f) { byKey[f.key] = f; });
    (ver.fields || []).forEach(function (f, i) {
      var label = f.label || f.key || ('ช่องที่ ' + (i + 1));
      if (!f.key || !/^[A-Za-z0-9_]{1,40}$/.test(f.key)) err.push(label + ': รหัสช่องใช้ได้แค่ a-z 0-9 _');
      if (seen[f.key]) err.push(label + ': รหัสช่องซ้ำ (' + f.key + ')');
      seen[f.key] = 1;
      if (FIELD_TYPES.indexOf(f.type) < 0) err.push(label + ': ชนิดช่องไม่ถูกต้อง');
      if (f.type === 'sum') {
        if (!f.of || !f.of.length) err.push(label + ': ยังไม่ได้เลือกช่องที่จะรวม');
        (f.of || []).forEach(function (k) {
          if (!byKey[k] || byKey[k].type !== 'number') err.push(label + ': รวมได้เฉพาะช่องตัวเลข (' + k + ')');
        });
      }
      if (f.gradeOf && (!byKey[f.gradeOf] || (byKey[f.gradeOf].type !== 'sum' && byKey[f.gradeOf].type !== 'number')))
        err.push(label + ': เกรดต้องอิงช่องรวมหรือช่องตัวเลข');
      if (ver.pdfFileId) {
        if (!(f.page >= 0) || !isFinite(f.x) || !isFinite(f.y) || !(f.w > 0) || !(f.h > 0)) err.push(label + ': ยังไม่ได้วางตำแหน่งบน PDF');
      }
      if (ver.xlsxFileId && !ver.pdfFileId) {
        if (!f.sheet || !CELL_RE.test(s(f.cell))) err.push(label + ': ยังไม่ได้ผูกเซลล์ Excel (เช่น B12)');
      } else if (ver.xlsxFileId && f.cell && !CELL_RE.test(s(f.cell))) {
        err.push(label + ': เซลล์ Excel ไม่ถูกต้อง (เช่น B12)');
      }
    });
    return err;
  }

  function buildFill(tpl, values, ctx) {
    ctx = ctx || {};
    var ver = currentVersion(tpl), fields = (ver && ver.fields) || [];
    var keep = {}, title = '';
    fields.forEach(function (f) {
      if (isComputed(f)) return;
      var v = values && values[f.key];
      if (v == null || v === '') return;
      keep[f.key] = f.type === 'check' ? !!v : s(v);
      if (!title && (f.type === 'text' || f.type === 'multiline')) title = s(v).trim();
    });
    return {
      tpl: tpl.id, v: ver ? ver.v : null, branch: s(ctx.branchCode), values: keep,
      title: title.slice(0, 80), at: ctx.nowISO || new Date().toISOString(), by: s(ctx.filler)
    };
  }

  function reuseValues(oldFill, tpl) {
    var ver = currentVersion(tpl), keys = {}, values = {}, dropped = [];
    ((ver && ver.fields) || []).forEach(function (f) { keys[f.key] = isComputed(f) ? 0 : (f.auto ? 2 : 1); });
    var old = (oldFill && oldFill.values) || {};
    // auto (วันที่วันนี้ ผู้กรอก สาขา) ไม่ใช้ค่าเก่า ให้เติมใหม่ตอนเปิดฟอร์ม
    Object.keys(old).forEach(function (k) { if (keys[k] === 1) values[k] = old[k]; else if (keys[k] !== 2) dropped.push(k); });
    return { values: values, dropped: dropped };
  }

  /* วันตามเวลาเครื่อง (ไทย) ของ ISO timestamp · ไม่ใช่วัน UTC */
  function localDay(iso) {
    var t = new Date(s(iso));
    if (isNaN(t)) return s(iso).slice(0, 10);
    return t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
  }

  /* ฉบับที่มีใบกรอกแล้ว: ห้ามลบ/เปลี่ยนรหัส/ชนิด/สูตรของช่องเดิม เพราะใบเก่าต้องพิมพ์ซ้ำได้หน้าตาเดิม
     ชื่อช่อง ตำแหน่ง ขนาด และช่องใหม่ แก้ได้ · คืน array ข้อความ error */
  function lockedFieldErrors(oldFields, newFields) {
    var by = {}, errs = [];
    (newFields || []).forEach(function (f) { by[f.key] = f; });
    function same(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b); }
    (oldFields || []).forEach(function (o) {
      var n = by[o.key], name = '"' + (o.label || o.key) + '" (' + o.key + ')';
      if (!n) { errs.push('ช่อง ' + name + ' ลบหรือเปลี่ยนรหัสไม่ได้ เพราะฉบับนี้มีใบที่กรอกแล้ว'); return; }
      if (n.type !== o.type) { errs.push('ช่อง ' + name + ' เปลี่ยนชนิดไม่ได้ เพราะฉบับนี้มีใบที่กรอกแล้ว'); return; }
      if (!same(n.of, o.of) || !same(n.gradeOf, o.gradeOf) || !same(n.grade, o.grade))
        errs.push('ช่อง ' + name + ' เปลี่ยนสูตรรวม/เกรดไม่ได้ เพราะฉบับนี้มีใบที่กรอกแล้ว');
    });
    return errs;
  }

  function searchFills(fills, opt) {
    opt = opt || {};
    var q = s(opt.q).trim().toLowerCase();
    return (fills || []).filter(function (f) {
      if (opt.branch && s(f.branch) !== s(opt.branch)) return false;
      if (opt.tpl && s(f.tpl) !== s(opt.tpl)) return false;
      var d = localDay(f.at);
      if (opt.from && d < opt.from) return false;
      if (opt.to && d > opt.to) return false;
      if (!q) return true;
      var hay = [f.title, f.tplName].concat(Object.keys(f.values || {}).map(function (k) { return s(f.values[k]); }))
        .join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    }).sort(function (a, b) { return s(b.at).localeCompare(s(a.at)); });
  }

  /* คำขอเคลือบ: pending → approved/rejected/cancelled · approved → making → sent → received */
  var REQ_FLOW = { pending: ['approved', 'rejected', 'cancelled'], approved: ['making'], making: ['sent'], sent: ['received'] };
  var BRANCH_STEPS = { cancelled: 1, received: 1 };
  function nextStatuses(req, role) {
    var all = REQ_FLOW[req && req.status] || [];
    if (role === 'branch') return all.filter(function (x) { return BRANCH_STEPS[x]; });
    if (role === 'hq') return all.filter(function (x) { return !BRANCH_STEPS[x]; });
    return all.slice();
  }
  function applyStatus(req, to, info, role) {
    info = info || {};
    if (nextStatuses(req, role).indexOf(to) < 0) throw new Error('เปลี่ยนสถานะนี้ไม่ได้');
    if (to === 'rejected' && !s(info.reason).trim()) throw new Error('ต้องใส่เหตุผลที่ไม่อนุมัติ');
    var entry = { s: to, at: info.at || new Date().toISOString(), by: s(info.by) };
    if (s(info.reason).trim()) entry.reason = s(info.reason).trim();
    return { status: to, statusLog: ((req && req.statusLog) || []).concat([entry]) };
  }

  var _seq = 0;
  function newId(prefix) {
    _seq = (_seq + 1) % 1296;
    var id = s(prefix).replace(/[^A-Za-z0-9_]/g, '') + Date.now().toString(36) + _seq.toString(36) + Math.random().toString(36).slice(2, 6);
    return id.slice(0, 80);
  }

  return {
    FIELD_TYPES: FIELD_TYPES, ID_RE: ID_RE, CELL_RE: CELL_RE, REQ_FLOW: REQ_FLOW,
    beDate: beDate, autoValue: autoValue, clampNumber: clampNumber, computeValues: computeValues, isComputed: isComputed,
    validateTemplate: validateTemplate, currentVersion: currentVersion, versionOf: versionOf,
    buildFill: buildFill, reuseValues: reuseValues, searchFills: searchFills, localDay: localDay, lockedFieldErrors: lockedFieldErrors,
    nextStatuses: nextStatuses, applyStatus: applyStatus, newId: newId
  };
});
