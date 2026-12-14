/* =======================================================================
   doc-library-render.js — เขียนค่าที่กรอกลงไฟล์ฟอร์ม (PDF / Excel)
   window.DLRender · ใช้คู่กับ doc-library-core.js (DLCore)
   · PDF: pdf-lib · ข้อความวาดด้วย canvas + ฟอนต์ Sarabun แล้วฝังเป็นรูป · พิกัดช่องเป็น pt จากมุมบนซ้ายของหน้า
   · Excel: ExcelJS เขียนทับเฉพาะเซลล์ที่ไม่มีสูตร คงรูปแบบ/รูป/merge/print area
   · พรีวิว: pdf.js วาดหน้าเป็น canvas
   Library โหลดจาก CDN ครั้งแรกที่ใช้เท่านั้น
   ======================================================================= */
(function () {
  'use strict';

  var LIBS = {
    pdflib: { url: 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js', ok: function () { return window.PDFLib; } },
    pdfjs: { url: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js', ok: function () { return window.pdfjsLib; } },
    exceljs: { url: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js', ok: function () { return window.ExcelJS; } }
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

  /* names: array of 'pdflib' | 'pdfjs' | 'exceljs'; omitted = all */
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

  function textPng(f, txt) {
    var S = SCALE, size = Number(f.size) || 12, pad = 2;
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(f.w * S)); cv.height = Math.max(1, Math.round(f.h * S));
    var ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
    var maxW = f.w - pad * 2;
    function setSize(z) { ctx.font = (z * S) + 'px ' + FAMILY; }
    function measure(t) { return ctx.measureText(t).width / S; }
    function put(t, base, z) {
      var w = measure(t), x = pad;
      if (f.align === 'center') x = (f.w - w) / 2;
      else if (f.align === 'right') x = f.w - pad - w;
      ctx.fillText(t, x * S, base * S);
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
    return new Promise(function (res) { cv.toBlob(function (b) { b.arrayBuffer().then(res); }, 'image/png'); });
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
          return textPng(f, txt).then(function (png) { return doc.embedPng(png); }).then(function (img) {
            pg.drawImage(img, { x: f.x, y: H - f.y - f.h, width: f.w, height: f.h });
          });
        });
        return Promise.all(jobs).then(function () { return doc.save(); });
      });
    });
  }

  function isFormula(cell) {
    if (cell.formula || cell.sharedFormula) return true;
    var v = cell.value;
    return !!(v && typeof v === 'object' && ('formula' in v || 'sharedFormula' in v));
  }

  function fillXlsx(xlsxBytes, fields, values) {
    return loadLibs(['exceljs']).then(function () {
      var wb = new window.ExcelJS.Workbook();
      return wb.xlsx.load(xlsxBytes).then(function () {
        var vals = core().computeValues(fields, values || {});
        (fields || []).forEach(function (f) {
          if (!f.sheet || !f.cell) return;
          var ws = wb.getWorksheet(f.sheet);
          if (!ws) throw new Error('ไม่พบชีต "' + f.sheet + '" ในไฟล์ Excel');
          var cell = ws.getCell(f.cell);
          if (isFormula(cell)) return;                         // มีสูตรอยู่แล้ว ให้ Excel คำนวณเอง
          var txt = shownText(f, vals[f.key]);
          if (txt == null) return;
          if ((f.type === 'number' || f.type === 'sum') && txt.trim() !== '' && isFinite(Number(txt))) { cell.value = Number(txt); return; }
          cell.value = txt;
          if (/\n/.test(txt)) cell.alignment = Object.assign({}, cell.alignment || {}, { wrapText: true });
        });
        return wb.xlsx.writeBuffer();
      }).then(function (buf) { return new Blob([buf], { type: XLSX_MIME }); });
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
