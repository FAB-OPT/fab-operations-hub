/* =======================================================================
   hub-docstore.js — ของใช้ร่วมของโมดูลเล็กในฮับ (เบิกเงินประชุมร้าน · อุปกรณ์ออกบูธ)
   · HubMod.Hub      = ตัวตนจาก fab_session ที่ฮับส่งต่อมา (สาขา / ทีมบริหาร)
   · HubMod.Cfg      = ทะเบียนสาขา · สิทธิ์ปุ่ม · แบรนด์ จาก ?action=config ของฮับ
   · HubMod.Branches = รายชื่อสาขาที่ยังเปิด แยกแบรนด์ (ฮับเป็นเจ้าของ ห้ามพิมพ์รายชื่อเอง)
   · HubMod.can      = ตัดสินสิทธิ์: ห้ามรายคน > อนุญาตรายคน > ตำแหน่ง (เหมือนโมดูลอื่นของฮับ)
   · HubMod.Store    = อ่าน/เขียนเอกสาร (Supabase FAB HUB ตาราง hub_docs) + รูปขึ้น Drive ผ่าน Apps Script

   ย้ายเอกสารจากชีต MeetExpense / BoothEquipment มา Supabase เมื่อ 22 ก.ย. 2569 (supabase/hub-docs.sql)
   · ยังไม่ได้รัน SQL / โหลดไลบรารีไม่ขึ้น → ใช้ชีตแบบเดิมทั้งหมด
   · เครื่องที่เคยต่อ Supabase ได้แล้ว ห้ามถอยไปเขียนชีต (อีกเครื่องจะไม่เห็น) ให้บอกว่าบันทึกไม่สำเร็จแทน
   · เขียนสำเร็จแล้วเขียนสำเนาลงชีตตามหลังแบบไม่รอ ชีตจึงยังเป็นที่สำรอง
   ======================================================================= */
(function (global) {
  "use strict";

  var SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyjGvhSuDrnnOkWdwoq4CsR5jM3__lp58ZWe_BjcrxDIoOtnlFaiEdKUXX10EANUFCRXA/exec';
  /* หลังบ้านรุ่นก่อนหน้านี้ไม่รู้จัก action=mod-docs แล้วจะตอบรายชื่อใบรับรองทั้งก้อนกลับมาแทน
     เช็คเลขรุ่นจาก counts (ก้อนเล็ก) ก่อน จะได้บอกผู้ใช้ตรง ๆ ว่ารออัปเดตหลังบ้าน */
  var MIN_BACKEND = '2026-09-14';

  /* ───────── Supabase FAB HUB ───────── */
  var SB_URL = 'https://pzspcjqlxoqnbtvlfjsy.supabase.co';
  var SB_KEY = 'sb_publishable_n1w7k8mdxGbtaHKZ4xnNWA_wxUHhEtP';
  var SB_EVER = 'hubmod_sb_ever_v1';
  var SB = {
    on: null, err: '', _p: null, _at: 0, _c: null,
    ever: function () { try { return localStorage.getItem(SB_EVER) === '1'; } catch (e) { return false; } },
    client: function () {
      if (this._c) return this._c;
      if (!global.supabase || !global.supabase.createClient) return null;
      this._c = global.supabase.createClient(SB_URL, SB_KEY);
      return this._c;
    },
    /* ล็อกอินครั้งเดียวแล้วใช้ต่อ (มี session ค้างอยู่ก็ไม่ขอผู้ใช้ใหม่) + ลองเรียกฟังก์ชันดูว่ารัน SQL แล้ว */
    ready: function () {
      var self = this;
      if (this._p && !(this.on === false && Date.now() - this._at > 5 * 60 * 1000)) return this._p;
      this._at = Date.now();
      var c = this.client();
      var go = !c ? Promise.reject(new Error('โหลดไลบรารี Supabase ไม่ขึ้น')) :
        c.auth.getSession().then(function (s) {
          if (s && s.data && s.data.session) return null;
          return c.auth.signInAnonymously().then(function (r) { if (r && r.error) throw r.error; });
        }).then(function () {
          return c.rpc('mod_docs', { p_app: '__probe__' });
        }).then(function (r) { if (r.error) throw r.error; return true; });
      var cap = new Promise(function (_, no) { setTimeout(function () { no(new Error('ต่อฐานข้อมูลช้าเกิน 20 วินาที')); }, 20000); });
      this._p = Promise.race([go, cap]).then(function () {
        self.on = true; self.err = '';
        try { localStorage.setItem(SB_EVER, '1'); } catch (e) {}
        return true;
      }, function (e) { self.on = false; self.err = (e && e.message) || String(e); return false; });
      return this._p;
    },
    /* true = Supabase · false = ชีต · throw = เคยต่อได้แต่ตอนนี้ไม่ได้ */
    mode: function () {
      var self = this;
      return this.ready().then(function (ok) {
        if (ok) return true;
        if (self.ever()) throw new Error('ต่อฐานข้อมูลไม่ได้ — ' + self.err);
        return false;
      });
    },
    rpc: function (fn, args) {
      return this.client().rpc(fn, args).then(function (r) {
        if (r.error) throw new Error(r.error.message || String(r.error));
        return r.data;
      });
    }
  };

  function lsGet(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  /* ───────── ตัวตน ───────── */
  var Hub = {
    session: function () { return lsGet('fab_session'); },
    role: function () { try { return sessionStorage.getItem('fab_role') || ''; } catch (e) { return ''; } },
    /* ไม่มี session ของฮับ = เปิดไฟล์นี้ตรง ๆ → ส่งกลับไปล็อกอินที่ฮับ */
    guard: function () {
      if (this.role() && this.session()) return true;
      location.href = '../index.html';
      return false;
    },
    isBranch: function () { var s = this.session(); return !!(s && s.role === 'branch'); },
    userRole: function () { var s = this.session(); return (s && s.role) || ''; },
    /* real Hub position: board signs in with role 'vp' but position 'board' */
    userPosition: function () { var s = this.session(); return (s && (s.position || s.role)) || ''; },
    roleLabel: function () {
      var p = this.userPosition();
      return ({ admin: 'Admin', board: 'BOARD', coo: 'COO', vp: 'VP', bzm: 'BZM', support: 'Support', branch: 'สาขา' })[p] || String(p || '').toUpperCase();
    },
    userCode: function () { var s = this.session(); return String((s && s.code) || ''); },
    branchCode: function () { var s = this.session(); return String((s && (s.branchCode || s.code)) || ''); },
    branchName: function () {
      var s = this.session();
      return (s && (s.branchName || s.name)) || (function () { try { return sessionStorage.getItem('fab_branch_name') || ''; } catch (e) { return ''; } })();
    },
    /* ชื่อ-นามสกุลตามโปรไฟล์ฮับ — ใช้บันทึกว่าใครทำรายการ (อ่านย้อนหลังแล้วรู้ตัวคนจริง) */
    fullName: function () {
      var s = this.session();
      if (!s) return '';
      if (s.role === 'branch') return String(s.branchCode || s.code || '') + ' ' + String(s.branchName || s.name || '');
      return String(s.name || s.nick || '').trim();
    },
    back: function () { location.href = '../index.html'; }
  };

  /* ───────── config ของฮับ ───────── */
  var CFG_KEY = 'hubmod_config_v1';
  var Cfg = {
    data: lsGet(CFG_KEY),
    /* ฮับอ่านทะเบียนสาขา/สิทธิ์จาก Supabase (hub_config) ก่อน — ต้องอ่านที่เดียวกัน ไม่งั้นสาขาที่ลบ/ปิดไปแล้วยังโผล่ (Sheets เก่า) */
    loadSb: function () {
      var self = this;
      return SB.ready().then(function () {
        return SB.client().from('hub_config').select('key,value').in('key', ['branches', 'perms', 'brands', 'jaedaengBranches']);
      }).then(function (r) {
        if (r.error) throw r.error;
        var m = {}; (r.data || []).forEach(function (x) { m[x.key] = x.value; });
        if (!m.branches) throw new Error('hub_config ไม่มี branches');
        var prev = self.data || {};
        /* เจ๊แดง: ทะเบียนจริงของฮับคือรายการ jaedaengBranches (ชื่อร้าน) — เก็บเฉพาะชื่อไว้ใช้กรองรหัส 40xx ที่ถูกลบออกจากฮับแล้ว */
        var jd = Array.isArray(m.jaedaengBranches) ? m.jaedaengBranches.map(function (x) { return String((x && x.name) || x || ''); }) : null;
        self.data = { branches: m.branches, perms: m.perms || prev.perms || null, brands: m.brands || prev.brands || null, jaedaengBranches: jd };
        lsSet(CFG_KEY, self.data); lsSet(CFG_KEY + '_at', Date.now());
        return self.data;
      });
    },
    /* โหลดสิทธิ์ล่าสุดจากฮับไม่เกิน maxMs ที่แล้ว (หน้าแม่โหลดไว้ให้แล้ว) — ใช้ข้ามการรอตอนเปิดหน้าซ้อน */
    fresh: function (maxMs) { var at = +lsGet(CFG_KEY + '_at') || 0; return !!(this.data && at && Date.now() - at < (maxMs || 120000)); },
    load: function () {
      var self = this;
      return this.loadSb().catch(function () { return self.loadSheets(); });
    },
    loadSheets: function () {
      var self = this;
      return fetch(SCRIPT_URL + '?action=config&_=' + Date.now())
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok) {
            /* เก็บเฉพาะที่ใช้ ไม่เก็บทะเบียนผู้ใช้ — localStorage ของโดเมนนี้ใช้ร่วมกันทุกระบบ */
            self.data = { branches: res.branches || null, perms: res.perms || null, brands: res.brands || null };
            lsSet(CFG_KEY, self.data);
          }
          return self.data;
        })
        .catch(function () { return self.data; });
    }
  };

  /* ───────── สาขา ───────── */
  var BRAND_TH = { santafe: 'ซานตาเฟ่', jaedaeng: 'เจ๊แดง', yamachan: 'ยามะจัง' };
  var FALLBACK_PREFIX = { '40': 'jaedaeng', '50': 'santafe', '55': 'santafe', '60': 'yamachan' };
  var Branches = {
    raw: function () { return (Cfg.data && Cfg.data.branches) || lsGet('fab_branches_v1') || null; },
    brandOf: function (code) {
      code = String(code || '');
      var raw = this.raw() || {}, brands = (Cfg.data && Cfg.data.brands) || [];
      var over = raw.brandMap && raw.brandMap[code];
      var pre = over || code.slice(0, 2);
      for (var i = 0; i < brands.length; i++) {
        if (brands[i].key === pre) return pre;
        if ((brands[i].prefixes || []).indexOf(pre) >= 0) return brands[i].key;
      }
      return FALLBACK_PREFIX[pre] || BRAND_TH[pre] && pre || '';
    },
    brandName: function (key) { return BRAND_TH[key] || key || 'อื่น ๆ'; },
    /* สาขาที่ยังเปิดอยู่ · closed ไม่ถูกลบจากทะเบียน (รายงานเก่ายังต้องแปลงรหัสเป็นชื่อ) */
    list: function (includeClosed) {
      var raw = this.raw();
      if (!raw || !raw.branches) return [];
      var st = raw.statusMap || {}, self = this;
      return Object.keys(raw.branches)
        .filter(function (c) { return includeClosed || st[c] !== 'closed'; })
        .filter(function (c) {
          /* รหัส 40xx (เจ๊แดง จุ่มนัว) ที่ไม่อยู่ในรายการร้านของฮับแล้ว = ถูกลบออกจากฮับ → ไม่แสดง */
          var jd = Cfg.data && Cfg.data.jaedaengBranches;
          if (includeClosed || !jd || !jd.length || c.slice(0, 2) !== '40') return true;
          return jd.some(function (n) { return n.indexOf(c) === 0; });
        })
        .sort()
        .map(function (c) {
          var b = self.brandOf(c);
          return { code: c, name: String(raw.branches[c] || '').trim(), brand: b, brandName: self.brandName(b), closed: st[c] === 'closed' };
        });
    },
    nameOf: function (code) {
      var raw = this.raw();
      return (raw && raw.branches && raw.branches[code]) ? String(raw.branches[code]).trim() : '';
    },
    label: function (code, fallback) {
      var n = this.nameOf(code) || fallback || '';
      return (String(code || '') + ' ' + n).trim();
    },
    brands: function () {
      var seen = {}, out = [];
      this.list().forEach(function (b) { if (b.brand && !seen[b.brand]) { seen[b.brand] = 1; out.push(b.brand); } });
      return out;
    }
  };

  /* ───────── สิทธิ์ ─────────
     ฮับยังไม่เคยบันทึกหน้าสิทธิ์ของระบบนี้ = ใช้ค่าตั้งต้นที่โมดูลส่งมา (ตรงกับ PERM_SYSTEMS ในฮับ)
     ไม่ใช้ "ไม่ตั้ง = ใครก็ทำได้" เพราะระบบนี้มีปุ่มอนุมัติเงิน */
  /* งานบูธ & Catering เจ๊แดง: ตอนนี้เปิดให้ทุกสิทธิ์แค่แพลนเนอร์ ส่วนทะเบียนงาน & P&L / Dashboard / เมนู & BOM / ค่าแรง เฉพาะแอดมิน
     เปิดให้ทุกสิทธิ์ตามหน้าสิทธิ์ของฮับเหมือนเดิม = เปลี่ยน BOOTH_DESK_ADMIN_ONLY เป็น false */
  var BOOTH_DESK_ADMIN_ONLY = true;
  function boothDesk() { return !BOOTH_DESK_ADMIN_ONLY || Hub.userRole() === 'admin'; }
  function can(sysKey, actionId, defaults) {
    var all = Cfg.data && Cfg.data.perms && Cfg.data.perms[sysKey];
    var p = all && all[actionId];
    if (!p) p = { roles: (defaults && defaults[actionId]) || [] };
    var code = Hub.userCode(), role = Hub.userRole();
    if (code && (p.deny || []).indexOf(code) >= 0) return false;
    if (code && (p.allow || []).indexOf(code) >= 0) return true;
    /* board signs in as vp: the BOARD column decides once saved (p.b), before that board follows VP */
    if (Hub.userPosition() === 'board' && p.b) role = 'board';
    return (p.roles || []).indexOf(role) >= 0;
  }

  /* ───────── ที่เก็บเอกสาร ─────────
     opts.mirror === false = Supabase อย่างเดียว: ไม่ส่งสำเนาลงชีต และไม่ถอยไปใช้ชีตเมื่อต่อ Supabase ไม่ได้ */
  var OFFLINE_MSG = 'ต่อฐานข้อมูลไม่ได้ ยังไม่ได้บันทึก';
  function Store(app, opts) {
    this.app = app;
    this.mirror = !(opts && opts.mirror === false);
    this.key = 'hubmod_docs_' + app + '_v1';
    this.docs = {};          // { col: { id: data } }
    this.sig = '';
    this.listeners = [];
    this.loadedAt = null;
    var cached = lsGet(this.key);
    if (cached && cached.docs) { this.docs = cached.docs; this.loadedAt = cached.at || null; }
  }
  Store.prototype.onChange = function (fn) { this.listeners.push(fn); };
  Store.prototype._emit = function () {
    var s = JSON.stringify(this.docs);
    if (s === this.sig) return;
    this.sig = s;
    lsSet(this.key, { docs: this.docs, at: this.loadedAt });
    this.listeners.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
  };
  Store.prototype.hasCache = function () { return !!this.loadedAt; };
  Store.prototype.checkBackend = function () {
    /* Supabase พร้อม = เอกสารไม่ต้องพึ่งหลังบ้านชีตแล้ว (รูปยังอัปผ่านหลังบ้าน ซึ่ง deploy แล้ว) */
    var self = this;
    return SB.mode().catch(function () { return true; }).then(function (sb) { return sb ? true : self._checkSheet(); });
  };
  Store.prototype._checkSheet = function () {
    return fetch(SCRIPT_URL + '?action=counts&_=' + Date.now())
      .then(function (r) { return r.json(); })
      .then(function (res) { return !!(res && res.version && String(res.version) >= MIN_BACKEND); });
  };
  /* ตัวนับการเปลี่ยนแปลง (hub-sync.js + supabase/hub-sync-versions.sql) — เอกสารของแอปนี้ไม่ขยับ = ไม่ต้องดึงทั้งก้อน */
  var _sync = global.HubSync ? global.HubSync.make(function () { return SB.on ? SB.client() : null; }) : null;
  Store.prototype.refresh = function (force) {
    var self = this, app = this.app, commit = null;
    return SB.mode().then(function (sb) {
      if (!sb && !self.mirror) throw new Error(OFFLINE_MSG);
      if (!sb) return fetch(SCRIPT_URL + '?action=mod-docs&app=' + encodeURIComponent(app) + '&_=' + Date.now()).then(function (r) { return r.json(); });
      var chk = _sync ? _sync.check('mod:' + app, ['hub_docs:' + app]) : Promise.resolve({ go: true, commit: function () {} });
      return chk.then(function (c) {
        if (!c.go && !force) return { skip: true };
        commit = c.commit;
        return SB.rpc('mod_docs', { p_app: app });
      });
    })
      .then(function (res) {
        if (res && res.skip) return true;
        if (!res || !res.ok || !Array.isArray(res.docs)) throw new Error((res && res.error) || 'โหลดข้อมูลไม่สำเร็จ');
        if (commit) commit();
        var next = {};
        res.docs.forEach(function (d) { (next[d.col] = next[d.col] || {})[d.id] = d.data; });
        self.docs = next;
        self.loadedAt = new Date().toISOString();
        self._emit();
        return true;
      });
  };
  Store.prototype.all = function (col) {
    var m = this.docs[col] || {};
    return Object.keys(m).map(function (id) { var o = {}, d = m[id]; for (var k in d) o[k] = d[k]; o.id = id; return o; });
  };
  Store.prototype.get = function (col, id) {
    var d = this.docs[col] && this.docs[col][id];
    if (!d) return null;
    var o = {}; for (var k in d) o[k] = d[k]; o.id = id; return o;
  };
  Store.prototype._post = function (body) {
    body.app = this.app;
    body.by = Hub.fullName();
    return fetch(SCRIPT_URL, {
      method: 'POST', redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  };
  /* เขียน 1 ครั้ง — Supabase ก่อน สำเร็จแล้วส่งสำเนาฉบับเต็มลงชีต (ไม่รอ ไม่ส่ง expect ชีตแค่ตามให้ตรง) */
  Store.prototype._send = function (type, col, id, data, expect) {
    var self = this, app = this.app, by = Hub.fullName();
    return SB.mode().then(function (sb) {
      if (!sb && !self.mirror) throw new Error(OFFLINE_MSG);
      if (!sb) return self._post({ type: type, col: col, id: id, data: data, expect: expect || null });
      var job = type === 'mod-delete'
        ? SB.rpc('mod_delete', { p_app: app, p_col: col, p_id: id, p_expect: expect || null, p_by: by })
        : SB.rpc('mod_save', { p_app: app, p_col: col, p_id: id, p_data: data, p_merge: type === 'mod-update', p_by: by, p_expect: expect || null });
      return job.then(function (res) {
        if (res && res.ok && self.mirror) {
          var copy = type === 'mod-delete' ? { type: 'mod-delete', col: col, id: id, data: null, expect: null }
            : { type: 'mod-save', col: col, id: id, data: res.doc && res.doc.data, expect: null };
          if (type === 'mod-delete' || copy.data) self._post(copy).catch(function () {});
        }
        return res;
      });
    });
  };
  Store.prototype._write = function (type, col, id, data, expect) {
    var self = this;
    return this._send(type, col, id, data, expect).then(function (res) {
      if (!res || !res.ok) {
        var e = new Error(res && res.error === 'conflict' ? 'รายการนี้ถูกแก้จากอีกเครื่องไปแล้ว — โหลดข้อมูลใหม่ให้แล้ว' : 'บันทึกไม่สำเร็จ' + (res && res.error ? ' (' + res.error + ')' : ''));
        e.code = res && res.error;
        if (e.code === 'conflict') self.refresh().catch(function () {});
        throw e;
      }
      if (type === 'mod-delete') { if (self.docs[col]) delete self.docs[col][id]; }
      else if (res.doc) { (self.docs[col] = self.docs[col] || {})[id] = res.doc.data; }
      self._emit();
      return res;
    });
  };
  Store.prototype.set = function (col, id, data, expect) { return this._write('mod-save', col, id, data, expect); };
  Store.prototype.update = function (col, id, patch, expect) { return this._write('mod-update', col, id, patch, expect); };
  Store.prototype.remove = function (col, id, expect) { return this._write('mod-delete', col, id, null, expect); };
  Store.prototype.uploadPhoto = function (dataUrl) {
    var name = this.app + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.jpg';
    return this._post({ type: 'upload-mod-photo', base64: dataUrl, filename: name }).then(function (res) {
      if (!res || !res.ok || !res.url) throw new Error('อัปโหลดรูปไม่สำเร็จ' + (res && res.error ? ' (' + res.error + ')' : ''));
      return res.url;
    });
  };
  Store.prototype.rpc = function (fn, args) { return SB.rpc(fn, args); };
  /* ไฟล์แบบฟอร์ม (PDF / Excel) เก็บใน Drive ผ่าน Apps Script · คืน fileId */
  Store.prototype.uploadFile = function (file) {
    var self = this;
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = function () { rej(new Error('อ่านไฟล์ไม่ได้')); };
      fr.onload = function () { res(fr.result); };
      fr.readAsDataURL(file);
    }).then(function (dataUrl) {
      var ext = (/\.([A-Za-z0-9]{1,5})$/.exec(file.name || '') || [])[1] || '';
      // บางเครื่อง (ไม่มี Office) เบราว์เซอร์ไม่รู้ชนิดไฟล์ .xlsx: กำหนดจากนามสกุลแทน
      var MIME = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }[ext.toLowerCase()];
      if (MIME) dataUrl = String(dataUrl).replace(/^data:[^,]*?;base64,/, 'data:' + MIME + ';base64,');
      var name = self.app + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + (ext ? '.' + ext.toLowerCase() : '');
      return self._post({ type: 'upload-mod-file', base64: dataUrl, filename: name });
    }).then(function (res) {
      if (!res || !res.ok || !res.id) throw new Error('อัปโหลดไฟล์ไม่สำเร็จ' + (res && res.error ? ' (' + res.error + ')' : ''));
      return res.id;
    });
  };
  /* ไฟล์ใน Drive ไม่เปลี่ยนตาม id (แก้ฟอร์ม = อัปไฟล์ใหม่ได้ id ใหม่) จึงเก็บแคชในเครื่องได้ถาวร */
  function filesDb() {
    return new Promise(function (res, rej) {
      if (!global.indexedDB) return rej(new Error('no indexedDB'));
      var rq = global.indexedDB.open('hubmod_files', 1);
      rq.onupgradeneeded = function () { rq.result.createObjectStore('files'); };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  function filesGet(id) {
    return filesDb().then(function (db) {
      return new Promise(function (res) {
        var rq = db.transaction('files', 'readonly').objectStore('files').get(id);
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { res(null); };
      });
    }).catch(function () { return null; });
  }
  function filesPut(id, bytes) {
    return filesDb().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put(bytes, id);
        tx.oncomplete = function () { res(); }; tx.onerror = function () { res(); };
      });
    }).catch(function () {});
  }
  Store.prototype.fetchFile = function (fileId) {
    var app = this.app;
    return filesGet(fileId).then(function (hit) {
      if (hit) return new Uint8Array(hit);
      return fetch(SCRIPT_URL + '?action=mod-file&app=' + encodeURIComponent(app) + '&id=' + encodeURIComponent(fileId))
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.ok || !res.base64) throw new Error('โหลดไฟล์ไม่สำเร็จ' + (res && res.error ? ' (' + res.error + ')' : ''));
          var bin = atob(res.base64), u8 = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          return filesPut(fileId, u8.buffer.slice(0)).then(function () { return u8; });
        });
    });
  };
  /* ดึงใหม่เป็นระยะเฉพาะตอนเปิดหน้าอยู่ + ทันทีที่กลับมาที่แท็บ — แทน onSnapshot ของเดิม */
  Store.prototype.startPolling = function (ms) {
    var self = this;
    setInterval(function () { if (document.visibilityState === 'visible') self.refresh().catch(function () {}); }, ms || 45000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') self.refresh().catch(function () {});
    });
  };

  /* ───────── รูป ───────── */
  function compressImage(file, max, limit) {
    max = max || 1100; limit = limit || 170000;
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onerror = function () { rej(new Error('อ่านไฟล์ไม่ได้')); };
      fr.onload = function () {
        var img = new Image();
        img.onerror = function () { rej(new Error('ไฟล์ไม่ใช่รูปภาพ')); };
        img.onload = function () {
          var sc = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          var q = 0.72, o = c.toDataURL('image/jpeg', q);
          while (o.length > limit && q > 0.28) { q -= 0.1; o = c.toDataURL('image/jpeg', q); }
          res(o);
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  /* วันที่ตามเวลาเครื่อง (ไทย) — toISOString เป็นเวลา UTC ช่วงตี 0–7 จะได้วันของเมื่อวาน */
  function localDate(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fmtDMY(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    return m ? (m[3] + '/' + m[2] + '/' + (Number(m[1]) + 543)) : String(v || '');
  }


  /* ── รูปแนบ: หมุน · ขยาย · ดาวน์โหลด (ใช้ร่วมกันทุกโมดูล) ──
     รูปเก็บเป็นลิงก์ Drive (drive.google.com/thumbnail?id=…) ซึ่งเด้งต่อไป lh3.googleusercontent.com
     ลิงก์แรกไม่ส่งหัว CORS ทำให้วาดลง canvas ไม่ได้ → แปลงเป็นลิงก์ lh3 ตรง ๆ (ส่ง CORS ให้) ก่อนหมุน
     หมุนจริงที่ตัวรูป (canvas → ไฟล์ jpg) จึงตรงกันทั้งตอนดู ตอนขยาย และตอนดาวน์โหลด */
  function corsPhotoUrl(u) {
    var m = String(u || '').match(/drive\.google\.com\/thumbnail\?id=([\w-]+)(?:&sz=(\w+))?/);
    return m ? ('https://lh3.googleusercontent.com/d/' + m[1] + '=' + (m[2] || 'w1200')) : u;
  }
  function rotatedPhotoUrl(src, deg) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      if (!/^(blob:|data:)/.test(src)) im.crossOrigin = 'anonymous';
      im.onload = function () {
        try {
          var sw = Math.abs(deg) % 180 !== 0, w = im.naturalWidth, h = im.naturalHeight;
          var c = document.createElement('canvas'); c.width = sw ? h : w; c.height = sw ? w : h;
          var g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(deg * Math.PI / 180);
          g.drawImage(im, -w / 2, -h / 2);
          c.toBlob(function (b) { b ? resolve(URL.createObjectURL(b)) : reject(new Error('toBlob')); }, 'image/jpeg', 0.92);
        } catch (e) { reject(e); }
      };
      im.onerror = function () { reject(new Error('load')); };
      im.src = /^(blob:|data:)/.test(src) ? src : corsPhotoUrl(src);
    });
  }
  function saveBlobUrl(url, name) {
    var a = document.createElement('a'); a.href = url; a.download = name || 'photo.jpg';
    document.body.appendChild(a); a.click(); a.remove();
  }
  /* หน้าต่างขยายรูป: ซูม (แตะรูป · ปุ่ม − + · หยิกสองนิ้ว · Ctrl+ล้อเมาส์) · หมุนซ้าย/ขวา · ดาวน์โหลด (ไฟล์ = ภาพตามที่หมุนอยู่)
     opts (ไม่บังคับ):
       list    = ลิงก์รูปทั้งชุด → มีปุ่ม ‹ › เลื่อนดูทีละรูป (ลูกศรซ้าย/ขวาบนคีย์บอร์ดก็ได้)
       index   = ลำดับรูปที่เปิดก่อน · nameOf(i) = ชื่อไฟล์ตอนดาวน์โหลดรูปที่ i
       caption = ข้อความหัวหน้าต่าง (เช่น สาขา · เลขที่ · ยอด)
       actions = ปุ่มทำงานต่อจากหน้าต่างนี้เลย [{ text, title, kind:'ok'|'ai'|'done', onClick(btn, close, ui) }]
                 kind 'done' = ป้ายบอกสถานะ ไม่ใช่ปุ่ม · ui.setNote(text, tone) = เขียนบรรทัดใต้หัวหน้าต่าง
       note    = บรรทัดใต้หัวหน้าต่างตอนเปิด { text, tone:'ok'|'warn'|'unk' } */
  function zoomPhoto(src, name, opts) {
    opts = opts || {};
    var list = (opts.list && opts.list.length) ? opts.list.slice() : [src];
    var idx = opts.index != null ? opts.index : Math.max(0, list.indexOf(src));
    if (list[idx] !== src && src) list[idx] = src;
    var nameOf = function (i) { return typeof opts.nameOf === 'function' ? opts.nameOf(i) : name; };
    var m = document.createElement('div'); m.className = 'zoom';
    var stage = document.createElement('div'); stage.className = 'zstage';
    var im = new Image(); im.alt = 'รูปขยาย'; im.draggable = false;
    var cur = list[idx], blob = null, scale = 1, baseW = 0;
    function mk(t, title, fn, cls) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = title;
      b.setAttribute('aria-label', title); if (cls) b.className = cls;
      b.onclick = function (e) { e.stopPropagation(); fn(b); }; return b;
    }
    function close() {
      if (blob) URL.revokeObjectURL(blob);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      m.remove();
    }
    /* ซูมรอบจุด (cx, cy) บนจอ: จุดที่ชี้อยู่ยังอยู่ใต้นิ้ว/เมาส์หลังซูม */
    function setScale(s, cx, cy) {
      s = Math.max(1, Math.min(5, s)); if (s < 1.05) s = 1;
      if (s === scale) return;
      var r = im.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      if (scale === 1) baseW = r.width;
      if (cx == null) { cx = sr.left + sr.width / 2; cy = sr.top + sr.height / 2; }
      var fx = r.width ? (cx - r.left) / r.width : 0.5, fy = r.height ? (cy - r.top) / r.height : 0.5;
      fx = Math.max(0, Math.min(1, fx)); fy = Math.max(0, Math.min(1, fy));
      scale = s;
      if (s === 1) { m.classList.remove('zin'); im.style.width = ''; return; }
      m.classList.add('zin'); im.style.width = Math.round(baseW * s) + 'px';
      var nr = im.getBoundingClientRect();
      stage.scrollLeft += (nr.left + fx * nr.width) - cx;
      stage.scrollTop += (nr.top + fy * nr.height) - cy;
    }
    function show(i) {
      idx = (i + list.length) % list.length;
      if (blob) { URL.revokeObjectURL(blob); blob = null; }
      cur = list[idx]; setScale(1); im.src = cur;
      if (counter) counter.textContent = (idx + 1) + ' / ' + list.length;
    }
    function rot(d) {
      rotatedPhotoUrl(cur, d).then(function (u) { if (blob) URL.revokeObjectURL(blob); blob = u; cur = u; setScale(1); im.src = u; })
        .catch(function () { alert('หมุนรูปนี้ไม่ได้'); });
    }
    function onKey(e) {
      if (e.key === 'Escape') close();
      else if (list.length > 1 && e.key === 'ArrowRight') show(idx + 1);
      else if (list.length > 1 && e.key === 'ArrowLeft') show(idx - 1);
    }

    /* หัวหน้าต่าง: ข้อความ + ปิด */
    var head = document.createElement('div'); head.className = 'zhead';
    var cap = document.createElement('div'); cap.className = 'zcap'; cap.textContent = opts.caption || '';
    head.appendChild(cap); head.appendChild(mk('✕ ปิด', 'ปิด', close, 'zclose'));
    var note = document.createElement('div'); note.className = 'znote';
    var ui = { setNote: function (t, tone) { note.textContent = t || ''; note.className = 'znote' + (t ? ' on ' + (tone || 'unk') : ''); } };
    if (opts.note && opts.note.text) ui.setNote(opts.note.text, opts.note.tone);

    /* แถบเครื่องมือ */
    var bar = document.createElement('div'); bar.className = 'zbar';
    var counter = null;
    if (list.length > 1) {
      var nav = document.createElement('div'); nav.className = 'zgrp';
      counter = document.createElement('span'); counter.className = 'zcount';
      nav.appendChild(mk('‹', 'รูปก่อนหน้า', function () { show(idx - 1); }, 'zi'));
      nav.appendChild(counter);
      nav.appendChild(mk('›', 'รูปถัดไป', function () { show(idx + 1); }, 'zi'));
      bar.appendChild(nav);
    }
    var tools = document.createElement('div'); tools.className = 'zgrp';
    tools.appendChild(mk('−', 'ซูมออก', function () { setScale(scale / 1.6); }, 'zi'));
    tools.appendChild(mk('+', 'ซูมเข้า', function () { setScale(scale * 1.6); }, 'zi'));
    tools.appendChild(mk('↺', 'หมุนซ้าย 90°', function () { rot(-90); }, 'zi'));
    tools.appendChild(mk('↻', 'หมุนขวา 90°', function () { rot(90); }, 'zi'));
    tools.appendChild(mk('⬇', 'ดาวน์โหลดรูปตามที่เห็น', function () {
      var nm = nameOf(idx);
      if (/^blob:/.test(cur)) { saveBlobUrl(cur, nm); return; }
      rotatedPhotoUrl(cur, 0).then(function (u) { saveBlobUrl(u, nm); }).catch(function () { window.open(cur, '_blank'); });
    }, 'zi'));
    bar.appendChild(tools);
    var acts = (opts.actions || []).filter(Boolean);
    if (acts.length) {
      var ag = document.createElement('div'); ag.className = 'zact';
      acts.forEach(function (a) {
        if (a.kind === 'done') { var sp = document.createElement('span'); sp.className = 'zdone'; sp.textContent = a.text; ag.appendChild(sp); return; }
        ag.appendChild(mk(a.text, a.title || a.text, function (b) { a.onClick(b, close, ui); }, a.kind === 'ai' ? 'zai' : 'zok'));
      });
      bar.appendChild(ag);
    }

    /* แตะรูป = ซูมเข้า 2.5 เท่าตรงจุดที่แตะ / แตะอีกครั้ง = กลับขนาดพอดีจอ · ลากด้วยเมาส์เพื่อเลื่อนดู */
    var drag = null, moved = false;
    im.addEventListener('pointerdown', function (e) {
      moved = false;
      if (scale > 1 && e.pointerType === 'mouse') drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop };
    });
    function onMove(e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
      stage.scrollLeft = drag.l - dx; stage.scrollTop = drag.t - dy;
    }
    function onUp() { drag = null; }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    im.onclick = function (e) {
      e.stopPropagation();
      if (moved) { moved = false; return; }
      setScale(scale > 1 ? 1 : 2.5, e.clientX, e.clientY);
    };
    /* หยิกสองนิ้วบนมือถือ */
    var pinch = null;
    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 2) return;
      var a = e.touches[0], b = e.touches[1];
      pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: scale };
    }, { passive: true });
    stage.addEventListener('touchmove', function (e) {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      var a = e.touches[0], b = e.touches[1];
      var d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      setScale(pinch.s * d / pinch.d, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    }, { passive: false });
    stage.addEventListener('touchend', function (e) { if (e.touches.length < 2) pinch = null; });
    /* Ctrl + ล้อเมาส์ / หยิกบน trackpad */
    stage.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setScale(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
    }, { passive: false });

    stage.onclick = function (e) { e.stopPropagation(); };
    head.onclick = function (e) { e.stopPropagation(); };
    note.onclick = function (e) { e.stopPropagation(); };
    bar.onclick = function (e) { e.stopPropagation(); };
    m.onclick = close;   /* กดพื้นที่มืดรอบรูป = ปิด */
    stage.appendChild(im);
    m.appendChild(head); m.appendChild(note); m.appendChild(stage); m.appendChild(bar);
    document.body.appendChild(m);
    document.addEventListener('keydown', onKey);
    show(idx);
  }
  /* ปุ่มหมุนใต้รูปในการ์ดเอกสาร: หมุนที่ตัวรูปและเปลี่ยนลิงก์ดาวน์โหลดให้เป็นไฟล์ที่หมุนแล้ว
     คืน [ปุ่มซ้าย, ปุ่มขวา] — origUrl = ลิงก์รูปเดิม · im = <img> · dl = <a> ปุ่มดาวน์โหลด */
  function photoRotateButtons(origUrl, im, dl, name) {
    var deg = 0, want = 0, cur = null, chain = Promise.resolve(), orig = { href: dl.href, target: dl.getAttribute('target') };
    function render() {
      var nd = want;
      if (nd === deg) return Promise.resolve();
      if (nd === 0) {
        deg = 0; if (cur) { URL.revokeObjectURL(cur); cur = null; }
        im.src = origUrl; dl.href = orig.href; if (orig.target) dl.setAttribute('target', orig.target); return Promise.resolve();
      }
      return rotatedPhotoUrl(origUrl, nd).then(function (u) {
        if (cur) URL.revokeObjectURL(cur);
        cur = u; deg = nd; im.src = u; dl.href = u; dl.setAttribute('download', name); dl.removeAttribute('target');
      }).catch(function () { want = deg; alert('หมุนรูปนี้ไม่ได้'); });
    }
    /* กดรัว ๆ ได้: องศาที่ต้องการนับทันที แล้วต่อคิววาดทีละรอบ */
    function apply(d) { want = ((want + d) % 360 + 360) % 360; chain = chain.then(render); }
    function mk(t, title, d) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost sm'; b.textContent = t; b.title = title;
      b.onclick = function () { apply(d); }; return b;
    }
    return [mk('↺', 'หมุนซ้าย 90°', -90), mk('↻', 'หมุนขวา 90°', 90)];
  }

  global.HubMod = {
    SCRIPT_URL: SCRIPT_URL, MIN_BACKEND: MIN_BACKEND, SB: SB,
    Hub: Hub, Cfg: Cfg, Branches: Branches, can: can, boothDesk: boothDesk, Store: Store,
    compressImage: compressImage, localDate: localDate, fmtDMY: fmtDMY,
    rotatedPhotoUrl: rotatedPhotoUrl, zoomPhoto: zoomPhoto, photoRotateButtons: photoRotateButtons
  };
})(window);
