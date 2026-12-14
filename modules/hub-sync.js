/* =======================================================================
   hub-sync.js — ตัวนับการเปลี่ยนแปลง (ลด Egress) · ใช้คู่กับ supabase/hub-sync-versions.sql
   ก่อนดึงข้อมูลชุดใหญ่ซ้ำตามรอบ ให้ถามตัวนับก่อน (อ่านทั้งตารางตัวนับ ไม่กี่ร้อยไบต์)
   ตัวนับไม่ขยับตั้งแต่ดึงครั้งก่อน = ข้ามรอบนั้นได้

     var sync = HubSync.make(function () { return supabaseClient; });
     sync.check('planner', ['planner_docs']).then(function (c) {
       if (!c.go) return;                         // ไม่มีอะไรเปลี่ยน
       return loadAll().then(c.commit);           // ดึงสำเร็จแล้วค่อยจำตัวนับ
     });

   ปลอดภัยไว้ก่อน: ยังไม่รัน SQL / อ่านตัวนับไม่ได้ / คีย์ไม่มีในตาราง → go = true (ดึงเหมือนเดิม)
   อ่านตัวนับก่อนดึงข้อมูลเสมอ → มีคนเขียนระหว่างดึง รอบหน้าตัวนับจะใหม่กว่า แล้วดึงซ้ำเอง
   หลายตัวในหน้าเดียวกันถามพร้อมกัน → อ่านตัวนับครั้งเดียว (จำไว้ 3 วินาที)
   ======================================================================= */
(function (g) {
  'use strict';
  function make(getClient) {
    var last = null, lastAt = 0, inflight = null, seen = {};
    function versions() {
      if (inflight) return inflight;
      if (lastAt && Date.now() - lastAt < 3000) return Promise.resolve(last);
      var c = null;
      try { c = typeof getClient === 'function' ? getClient() : getClient; } catch (e) { c = null; }
      if (!c || !c.from) return Promise.resolve(null);
      inflight = Promise.resolve(c.from('sync_versions').select('k,v')).then(function (r) {
        if (!r || r.error || !Array.isArray(r.data) || !r.data.length) return null;
        var m = {};
        r.data.forEach(function (x) { m[x.k] = Number(x.v); });
        return m;
      }, function () { return null; }).then(function (m) {
        inflight = null; last = m; lastAt = Date.now(); return m;
      });
      return inflight;
    }
    function check(tag, keys) {
      return versions().then(function (m) {
        var noop = function () {};
        if (!m) return { go: true, commit: noop, known: false };
        var sig = [];
        for (var i = 0; i < keys.length; i++) {
          if (!Object.prototype.hasOwnProperty.call(m, keys[i])) return { go: true, commit: noop, known: false };
          sig.push(m[keys[i]]);
        }
        var s = sig.join(',');
        return { go: seen[tag] !== s, known: true, commit: function (x) { seen[tag] = s; return x; } };
      });
    }
    /* ลืมสิ่งที่จำไว้ = รอบหน้าดึงแน่นอน (ใช้หลังเขียนเองแล้วอยากเห็นของสดทันที) */
    function forget(tag) { if (tag) delete seen[tag]; else seen = {}; lastAt = 0; }
    return { check: check, versions: versions, forget: forget };
  }
  g.HubSync = { make: make };
})(window);
