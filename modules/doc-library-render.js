/* =======================================================================
   doc-library-render.js — เขียนค่าที่กรอกลงไฟล์ฟอร์ม (PDF / Excel)
   window.DLRender · ใช้คู่กับ doc-library-core.js (DLCore)
   · PDF: pdf-lib · ข้อความวาดด้วย canvas + ฟอนต์ Sarabun แล้วฝังเป็นรูป · พิกัดช่องเป็น pt จากมุมบนซ้ายของหน้า
   · Excel: JSZip แก้เฉพาะ <c> ของเซลล์เป้าหมายใน sheet XML (ไม่มีสูตร) part อื่นคงเดิมทุก byte
     (shape, checkbox, page break, รูป, merge, print area) · สั่ง Excel คำนวณสูตรใหม่ตอนเปิด
   · พรีวิว: pdf.js วาดหน้าเป็น canvas
   Library โหลดจาก CDN ครั้งแรกที่ใช้เท่านั้น
   ======================================================================= */
(function () {
  'use strict';

  var LIBS = {
    pdflib: { url: 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js', ok: function () { return window.PDFLib; } },
    pdfjs: { url: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', ok: function () { return window.pdfjsLib; } },
    exceljs: { url: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js', ok: function () { return window.ExcelJS; } },
    jszip: { url: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', ok: function () { return window.JSZip; } }
  };
  var PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  var FONT_URL = 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/sarabun/Sarabun-Regular.ttf';
  var XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  var _loading = {};
  function loadScript(name) {
    var lib = LIBS[name];
    if (lib.ok()) return Promise.resolve();
    if (_loading[name]) return _loading[name];
    _loading[name] = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = lib.url; s.async = true;
      s.onload = function () { lib.ok() ? res() : rej(new Error('โหลด ' + name + ' ไม่สำเร็จ')); };
      s.onerror = function () { delete _loading[name]; rej(new Error('โหลด ' + name + ' ไม่สำเร็จ (เช็คอินเทอร์เน็ต)')); };
      document.head.appendChild(s);
    });
    return _loading[name];
  }

  /* names: array of 'pdflib' | 'pdfjs' | 'exceljs' | 'jszip'; omitted = all */
  function loadLibs(names) {
    names = names || Object.keys(LIBS);
    return Promise.all(names.map(loadScript)).then(function () {
      if (window.pdfjsLib && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    });
  }

  var _font = null;
  function fontBytes() {
    if (!_font) _font = fetch(FONT_URL).then(function (r) {
      if (!r.ok) throw new Error('โหลดฟอนต์ไม่สำเร็จ');
      return r.arrayBuffer();
    }).catch(function (e) { _font = null; throw e; });
    return _font;
  }

  function core() { return window.DLCore; }

  /* ค่าที่จะพิมพ์ลงช่อง (string) หรือ null = เว้นว่าง */
  function shownText(f, v) {
    if (v == null || v === '' || v === false) return null;
    if (f.type === 'check') return v ? '✓' : null;
    if (f.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return core().beDate(String(v));
    return String(v);
  }

  /* ตัดคำไทย/อังกฤษเป็นชิ้นที่ขึ้นบรรทัดใหม่ได้ */
  function pieces(text) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      var seg = new Intl.Segmenter('th', { granularity: 'word' });
      return Array.from(seg.segment(text), function (x) { return x.segment; });
    }
    return text.split(/(\s+)/);
  }

  function wrapLines(text, maxW, measure) {
    var out = [];
    String(text).split(/\r?\n/).forEach(function (para) {
      var line = '';
      pieces(para).forEach(function (p) {
        var t = line + p;
        if (!line || measure(t) <= maxW) { line = t; return; }
        out.push(line.replace(/\s+$/, ''));
        line = p.replace(/^\s+/, '');
        while (line && measure(line) > maxW && line.length > 1) {   // ชิ้นเดียวยาวกว่าช่อง: ตัดตามตัวอักษร
          var n = line.length;
          while (n > 1 && measure(line.slice(0, n)) > maxW) n--;
          out.push(line.slice(0, n)); line = line.slice(n);
        }
      });
      out.push(line);
    });
    return out;
  }

  function drawCheck(page, PDFLib, f, H) {
    var x = f.x, y = H - f.y - f.h, w = f.w, h = f.h, s = Math.min(w, h) * 0.7;
    var cx = x + w / 2, cy = y + h / 2;
    var col = PDFLib.rgb(0, 0, 0), t = Math.max(1, s / 8);
    page.drawLine({ start: { x: cx - s * 0.45, y: cy }, end: { x: cx - s * 0.12, y: cy - s * 0.35 }, thickness: t, color: col });
    page.drawLine({ start: { x: cx - s * 0.12, y: cy - s * 0.35 }, end: { x: cx + s * 0.5, y: cy + s * 0.4 }, thickness: t, color: col });
  }

  /* ข้อความไทยวาดด้วย canvas ของเบราว์เซอร์ (จัดวรรณยุกต์ถูก) แล้วฝังเป็นรูป 4 เท่า
     pdf-lib drawText ไม่จัดตำแหน่ง mark ของไทย: วรรณยุกต์ลอยแยก, ำ แตก */
  var SCALE = 4, FAMILY = 'DLSarabun';
  var _face = null;
  function canvasFont() {
    if (!_face) _face = fontBytes().then(function (fb) {
      var ff = new FontFace(FAMILY, fb);
      return ff.load().then(function (f) { document.fonts.add(f); });
    }).catch(function (e) { _face = null; throw e; });
    return _face;
  }

  /* วาดเลยขอบบน-ล่างของกล่องได้ BLEED เท่าของขนาดฟอนต์ กันวรรณยุกต์/หางตัวอักษรขาดเมื่อกล่องเตี้ย */
  var BLEED = 0.6;
  function textPng(f, txt) {
    var S = SCALE, size = Number(f.size) || 12, pad = 2, B = size * BLEED;
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(f.w * S)); cv.height = Math.max(1, Math.round((f.h + 2 * B) * S));
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
    var maxW = f.w - pad * 2;
    function setSize(z) { ctx.font = (z * S) + 'px ' + FAMILY; }
    function measure(t) { return ctx.measureText(t).width / S; }
    function put(t, base, z) {
      var w = measure(t), x = pad;
      if (f.align === 'center') x = (f.w - w) / 2;
      else if (f.align === 'right') x = f.w - pad - w;
      ctx.fillText(t, x * S, (base + B) * S);
    }
    if (f.type === 'multiline') {
      setSize(size);
      var lh = size * 1.3;
      wrapLines(txt, maxW, measure).forEach(function (ln, i) {
        var base = pad + size * 0.95 + i * lh;
        if (base + size * 0.3 > f.h) return;                     // เกินความสูงช่อง: ตัดทิ้ง
        put(ln, base, size);
      });
    } else {
      var one = txt.replace(/\s*\r?\n\s*/g, ' ');
      setSize(size);
      while (size > 6 && measure(one) > maxW) { size -= 0.5; setSize(size); }   // ยาวเกิน: ย่อฟอนต์
      put(one, f.h / 2 + size * 0.32, size);
    }
    return new Promise(function (res) { cv.toBlob(function (b) { b.arrayBuffer().then(function (png) { res({ png: png, bleed: B }); }); }, 'image/png'); });
  }

  function fillPdf(pdfBytes, fields, values) {
    return Promise.all([loadLibs(['pdflib']), canvasFont()]).then(function () {
      var PDFLib = window.PDFLib;
      return PDFLib.PDFDocument.load(pdfBytes).then(function (doc) {
        var vals = core().computeValues(fields, values || {});
        var pages = doc.getPages();
        var jobs = (fields || []).map(function (f) {
          var pg = pages[f.page || 0];
          var txt = shownText(f, vals[f.key]);
          if (!pg || txt == null || !(f.w > 0) || !(f.h > 0)) return null;
          var H = pg.getHeight();
          if (f.type === 'check') { drawCheck(pg, PDFLib, f, H); return null; }
          return textPng(f, txt).then(function (t) {
            return doc.embedPng(t.png).then(function (img) {
              pg.drawImage(img, { x: f.x, y: H - f.y - f.h - t.bleed, width: f.w, height: f.h + 2 * t.bleed });
            });
          });
        });
        return Promise.all(jobs).then(function () { return doc.save(); });
      });
    });
  }

  /* ---- Excel: แก้ XML ตรงๆ ---- */
  var NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  var XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';

  function colNum(letters) { var n = 0; for (var i = 0; i < letters.length; i++) n = n * 26 + letters.charCodeAt(i) - 64; return n; }
  function colName(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; }
  function parseRef(ref) {
    var m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(String(ref || '').trim().toUpperCase());
    return m ? { c: colNum(m[1]), r: Number(m[2]) } : null;
  }
  function kids(el, name) {
    var out = [];
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.localName === name) out.push(n);
    return out;
  }
  function parseXml(str) {
    var d = new DOMParser().parseFromString(str, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('อ่านไฟล์ Excel ไม่ได้');
    return d;
  }
  function serial(d) {
    var x = new XMLSerializer().serializeToString(d);
    return /^<\?xml/.test(x) ? x : XML_DECL + x;
  }
  function joinPath(base, target) {
    if (target.charAt(0) === '/') return target.slice(1);
    var parts = base.split('/'); parts.pop();
    target.split('/').forEach(function (p) { if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p); });
    return parts.join('/');
  }

  /* sheet name -> path ของ sheet XML */
  function sheetPaths(wbDoc, relsDoc) {
    var rel = {};
    Array.prototype.forEach.call(relsDoc.getElementsByTagName('Relationship'), function (r) { rel[r.getAttribute('Id')] = r.getAttribute('Target'); });
    var out = {};
    Array.prototype.forEach.call(wbDoc.getElementsByTagNameNS(NS, 'sheet'), function (sh) {
      var t = rel[sh.getAttributeNS(NS_R, 'id')];
      if (t) out[sh.getAttribute('name')] = joinPath('xl/workbook.xml', t);
    });
    return out;
  }

  /* เซลล์ลูกใน merge -> เซลล์หลัก (บนซ้าย) */
  function masterOf(doc, at) {
    var mcs = doc.getElementsByTagNameNS(NS, 'mergeCell');
    for (var i = 0; i < mcs.length; i++) {
      var p = String(mcs[i].getAttribute('ref') || '').split(':');
      var a = parseRef(p[0]), b = parseRef(p[1] || p[0]);
      if (a && b && at.r >= a.r && at.r <= b.r && at.c >= a.c && at.c <= b.c) return a;
    }
    return at;
  }

  function getCellEl(doc, at) {
    var data = doc.getElementsByTagNameNS(NS, 'sheetData')[0];
    if (!data) throw new Error('อ่านไฟล์ Excel ไม่ได้');
    var row = null, before = null;
    kids(data, 'row').some(function (r) {
      var n = Number(r.getAttribute('r'));
      if (n === at.r) { row = r; return true; }
      if (n > at.r) { before = r; return true; }
      return false;
    });
    if (!row) {
      row = doc.createElementNS(NS, 'row'); row.setAttribute('r', String(at.r));
      data.insertBefore(row, before);
    }
    row.removeAttribute('spans');                              // ช่วงคอลัมน์เป็นแค่ hint: ลบทิ้งเมื่อแก้แถว
    var ref = colName(at.c) + at.r, c = null, cBefore = null;
    kids(row, 'c').some(function (x) {
      var p = parseRef(x.getAttribute('r'));
      if (!p) return false;
      if (p.c === at.c) { c = x; return true; }
      if (p.c > at.c) { cBefore = x; return true; }
      return false;
    });
    if (!c) {
      c = doc.createElementNS(NS, 'c'); c.setAttribute('r', ref);
      var rs = row.getAttribute('s');                          // แถวมีสไตล์ประจำ: ใช้ตาม
      if (rs && row.getAttribute('customFormat') === '1') c.setAttribute('s', rs);
      row.insertBefore(c, cBefore);
    }
    return c;
  }

  /* style ที่ตัดบรรทัด: โคลน xf เดิมแล้วเพิ่ม wrapText */
  function wrapStyle(st, s) {
    var key = s || '0';
    if (st.cache[key] != null) return st.cache[key];
    var xfs = st.doc.getElementsByTagNameNS(NS, 'cellXfs')[0];
    if (!xfs) return s;
    var list = kids(xfs, 'xf'), src = list[Number(key)] || list[0];
    if (!src) return s;
    var xf = src.cloneNode(true), al = kids(xf, 'alignment')[0];
    if (!al) { al = st.doc.createElementNS(NS, 'alignment'); xf.insertBefore(al, xf.firstChild); }
    al.setAttribute('wrapText', '1'); xf.setAttribute('applyAlignment', '1');
    xfs.appendChild(xf);
    xfs.setAttribute('count', String(list.length + 1));
    st.dirty = true;
    return (st.cache[key] = String(list.length));
  }

  function setCell(doc, c, f, txt, st) {
    if (kids(c, 'f').length) return;                          // มีสูตร ให้ Excel คำนวณเอง
    ['v', 'is'].forEach(function (n) { kids(c, n).forEach(function (k) { c.removeChild(k); }); });
    if ((f.type === 'number' || f.type === 'sum') && txt.trim() !== '' && isFinite(Number(txt))) {
      c.removeAttribute('t');
      var v = doc.createElementNS(NS, 'v'); v.textContent = String(Number(txt)); c.appendChild(v);
      return;
    }
    c.setAttribute('t', 'inlineStr');
    var is = doc.createElementNS(NS, 'is'), t = doc.createElementNS(NS, 't');
    t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
    t.textContent = txt; is.appendChild(t); c.appendChild(is);
    if (/\n/.test(txt) && st) c.setAttribute('s', wrapStyle(st, c.getAttribute('s')));
  }

  /* ให้ Excel/แอปมือถือคำนวณสูตรใหม่ตอนเปิด (ค่าที่ cache ไว้เป็นของฟอร์มเปล่า) */
  function forceRecalc(wbDoc) {
    var root = wbDoc.documentElement, calc = kids(root, 'calcPr')[0];
    if (!calc) {
      calc = wbDoc.createElementNS(NS, 'calcPr');
      var after = ['oleSize', 'customWorkbookViews', 'pivotCaches', 'smartTagPr', 'smartTagTypes', 'webPublishing', 'fileRecoveryPr', 'webPublishObjects', 'extLst'];
      var ref = null;
      for (var n = root.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && after.indexOf(n.localName) >= 0) { ref = n; break; }
      root.insertBefore(calc, ref);
    }
    calc.setAttribute('fullCalcOnLoad', '1');
  }

  function fillXlsx(xlsxBytes, fields, values) {
    return loadLibs(['jszip']).then(function () {
      return window.JSZip.loadAsync(xlsxBytes);
    }).then(function (zip) {
      function read(p) { var f = zip.file(p); if (!f) throw new Error('อ่านไฟล์ Excel ไม่ได้'); return f.async('string'); }
      return Promise.all([read('xl/workbook.xml'), read('xl/_rels/workbook.xml.rels'), zip.file('xl/styles.xml') ? read('xl/styles.xml') : null]).then(function (a) {
        var wbDoc = parseXml(a[0]), paths = sheetPaths(wbDoc, parseXml(a[1]));
        var st = a[2] ? { doc: parseXml(a[2]), cache: {}, dirty: false } : null;
        var vals = core().computeValues(fields, values || {});
        var bySheet = {};
        (fields || []).forEach(function (f) {
          if (!f.sheet || !f.cell) return;
          if (!paths[f.sheet]) throw new Error('ไม่พบชีต "' + f.sheet + '" ในไฟล์ Excel');
          var at = parseRef(f.cell), txt = shownText(f, vals[f.key]);
          if (!at || txt == null) return;
          (bySheet[f.sheet] = bySheet[f.sheet] || []).push({ f: f, at: at, txt: txt });
        });
        return Promise.all(Object.keys(bySheet).map(function (name) {
          var p = paths[name];
          return read(p).then(function (xml) {
            var doc = parseXml(xml);
            bySheet[name].forEach(function (j) { setCell(doc, getCellEl(doc, masterOf(doc, j.at)), j.f, j.txt, st); });
            zip.file(p, serial(doc));
          });
        })).then(function () {
          forceRecalc(wbDoc);
          zip.file('xl/workbook.xml', serial(wbDoc));
          if (st && st.dirty) zip.file('xl/styles.xml', serial(st.doc));
          return zip.generateAsync({ type: 'blob', mimeType: XLSX_MIME, compression: 'DEFLATE' });
        });
      });
    });
  }

  function renderPage(pdfBytes, pageIndex, scale) {
    return loadLibs(['pdfjs']).then(function () {
      // pdf.js ย้าย buffer เข้า worker: ส่งสำเนาไป กันไฟล์ต้นฉบับว่าง
      return window.pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes).slice() }).promise;
    }).then(function (pdf) {
      return pdf.getPage((pageIndex || 0) + 1).then(function (pg) {
        var vp = pg.getViewport({ scale: scale || 1 });
        var cv = document.createElement('canvas');
        cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
        return pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () {
          cv.dataset.pages = String(pdf.numPages);
          pdf.destroy();
          return cv;
        });
      });
    });
  }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename || 'document';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }

  /* เปิด PDF ในแท็บใหม่ให้สั่งพิมพ์ · iOS หรือ popup ถูกบล็อก = ดาวน์โหลดแทน */
  function printPdf(bytes, filename) {
    var blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: 'application/pdf' });
    if (isIOS()) { download(blob, filename); return 'download'; }
    var url = URL.createObjectURL(blob);
    var w = window.open(url, '_blank');
    if (!w) { URL.revokeObjectURL(url); download(blob, filename); return 'download'; }
    setTimeout(function () { URL.revokeObjectURL(url); }, 120000);
    return 'tab';
  }

  window.DLRender = {
    loadLibs: loadLibs, fillPdf: fillPdf, fillXlsx: fillXlsx, renderPage: renderPage,
    printPdf: printPdf, download: download, wrapLines: wrapLines, XLSX_MIME: XLSX_MIME
  };
})();
