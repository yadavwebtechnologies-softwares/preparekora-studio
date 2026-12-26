(function initAdmin(){
  'use strict';

  const W = window.PK_CONFIG ? window.PK_CONFIG.WORKER_URL : '';
  const $ = id => document.getElementById(id);

  let adminToken = null;
  let state = { app: 'studio', page: 1, limit: 50, search: '' };
  let lastResponse = null;

  /* ============ Auth ============ */

  async function verifyAdmin(){
    const token = sessionStorage.getItem('pk_studio_session');
    if (!token) { location.replace('../index.html'); return false; }

    try {
      const r = await fetch(W + '/api/auth/me', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if (!r.ok) { location.replace('../index.html'); return false; }
      const data = await r.json();
      if (data.role !== 'admin') { location.replace('../index.html'); return false; }
      adminToken = token;
      return true;
    } catch (e) {
      location.replace('../index.html');
      return false;
    }
  }

  /* ============ Data ============ */

  async function loadStats(){
    try {
      const r = await fetch(W + '/api/admin/stats', {
        headers: { 'Authorization': 'Bearer ' + adminToken }
      });
      if (!r.ok) return;
      const data = await r.json();
      const c = data.counts || {};
      $('cnt-studio').textContent = c.studio || 0;
      $('cnt-poster').textContent = c.poster || 0;
      $('cnt-reel').textContent   = c.reel || 0;
      $('cnt-post').textContent   = c.post || 0;
    } catch (e) {}
  }

  async function loadRecords(){
    const params = new URLSearchParams({
      app: state.app,
      page: String(state.page),
      limit: String(state.limit),
      search: state.search || ''
    });

    $('table-body').innerHTML = '<tr><td colspan="7" class="empty-cell">Loading…</td></tr>';

    try {
      const r = await fetch(W + '/api/admin/generated?' + params, {
        headers: { 'Authorization': 'Bearer ' + adminToken }
      });
      if (!r.ok) {
        $('table-body').innerHTML = '<tr><td colspan="7" class="empty-cell">Failed to load records.</td></tr>';
        return;
      }
      const data = await r.json();
      lastResponse = data;
      renderTable(data);
      renderPagination(data);
    } catch (e) {
      $('table-body').innerHTML = '<tr><td colspan="7" class="empty-cell">Network error.</td></tr>';
    }
  }

  /* ============ Render table ============ */

  function renderTable(data){
    const body = $('table-body');
    const records = data.records || [];

    if (!records.length) {
      body.innerHTML = '<tr><td colspan="7" class="empty-cell">No records found.</td></tr>';
      return;
    }

    body.innerHTML = records.map(r => {
      const summary = buildSummary(r);
      const shortUser = (r.userId || '').length > 12 ? r.userId.slice(0,10) + '…' : (r.userId || '—');
      const date = new Date(r.createdAt || 0).toLocaleString();
      return (
        '<tr>' +
          '<td class="gid" data-label="GID">#' + r.globalId + '</td>' +
          '<td class="native-id" data-label="Native ID">' + escapeHtml(r.nativeId || '—') + '</td>' +
          '<td data-label="App"><span class="app-pill" data-app="' + escapeHtml(r.app || '') + '">' + escapeHtml(r.app || '') + '</span></td>' +
          '<td data-label="User"><span class="user-id" title="' + escapeHtml(r.userId || '') + '">' + escapeHtml(shortUser) + '</span></td>' +
          '<td data-label="Created">' + escapeHtml(date) + '</td>' +
          '<td class="summary-cell" data-label="Summary">' + summary + '</td>' +
          '<td data-label="Action"><button type="button" class="del-row-btn" data-del="' + r.globalId + '">Delete</button></td>' +
        '</tr>'
      );
    }).join('');

    body.querySelectorAll('button[data-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete record #' + btn.dataset.del + '?')) return;
        btn.disabled = true;
        try {
          const r = await fetch(W + '/api/generate/' + btn.dataset.del, {
            method: 'DELETE',
            headers: { 'Authorization': 'Bearer ' + adminToken }
          });
          if (r.ok) { loadStats(); loadRecords(); }
          else btn.disabled = false;
        } catch (e) { btn.disabled = false; }
      });
    });
  }

  function buildSummary(r){
    const m = r.metadata || {};
    const parts = [];
    Object.entries(m).forEach(([k, v]) => {
      if (v === null || v === '' || typeof v === 'object') return;
      parts.push('<span class="meta-key">' + escapeHtml(labelFor(k)) + ':</span> <span class="meta-val">' + escapeHtml(String(prettifyValue(k, v))) + '</span>');
    });
    return parts.slice(0, 4).join(' · ') || '—';
  }

  function renderPagination(data){
    const total = data.total || 0;
    const page = data.page || 1;
    const totalPages = data.totalPages || 1;
    $('page-info').textContent = 'Page ' + page + ' / ' + totalPages + ' · ' + total + ' record' + (total === 1 ? '' : 's');
    $('page-prev').disabled = page <= 1;
    $('page-next').disabled = page >= totalPages;
  }

  /* ============ Fetch all for export ============ */

  async function fetchAllForExport(){
    const params = new URLSearchParams({
      app: state.app,
      page: '1',
      limit: '9999',
      search: state.search || ''
    });
    const r = await fetch(W + '/api/admin/generated?' + params, {
      headers: { 'Authorization': 'Bearer ' + adminToken }
    });
    if (!r.ok) throw new Error('Failed to fetch records');
    const data = await r.json();
    return data.records || [];
  }

  /* ============ Exports — schema, templates, columns ============ */

  function schemaForApp(app){
    if (app === 'studio') return ['globalId','nativeId','userId','createdAt','subject','subtopic','title','examType','mode','totalQuestions'];
    if (app === 'poster') return ['globalId','nativeId','userId','createdAt','subject','subjectCode','type','language','ratio','pageNum','totalPages'];
    if (app === 'reel')   return ['globalId','userId','createdAt','headingOne','headingTwo','exportWidth','exportHeight','fontSize'];
    if (app === 'post')   return ['globalId','userId','createdAt','title','aspectRatio','exportFormat','exportWidth','exportHeight'];
    return ['globalId','nativeId','userId','createdAt','app','type'];
  }

  /* ===== Proper capitalization helpers ===== */

  const APP_NAMES = {
    studio: 'PDF Studio',
    poster: 'Poster Studio',
    reel:   'Reel Cover Studio',
    post:   'Post Cover Studio'
  };

  const FIELD_LABELS = {
    globalId: 'GID', nativeId: 'Native ID', userId: 'User', createdAt: 'Created',
    app: 'App', type: 'Type', subject: 'Subject', subtopic: 'Subtopic',
    subjectCode: 'Code', title: 'Title', examType: 'Exam Type', mode: 'Mode',
    language: 'Language', ratio: 'Ratio', pageNum: 'Page', totalPages: 'Pages',
    totalQuestions: 'Questions', headingOne: 'Heading 1', headingTwo: 'Heading 2',
    exportWidth: 'Width', exportHeight: 'Height', fontSize: 'Font Size',
    aspectRatio: 'Aspect Ratio', exportFormat: 'Format'
  };

  function labelFor(key){ return FIELD_LABELS[key] || key; }

  function prettifyValue(key, value){
    if (value === null || value === undefined || value === '') return value;
    const s = String(value);
    const low = s.toLowerCase();
    if (key === 'type') {
      if (low === 'options') return 'Options';
      if (low === 'direct')  return 'Direct';
      if (low === 'pdf')     return 'PDF';
      if (low === 'poster')  return 'Poster';
      if (low === 'reel')    return 'Reel';
      if (low === 'post')    return 'Post';
      if (low === 'mcq')     return 'MCQ';
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    if (key === 'language' || key === 'mode') {
      if (low === 'as') return 'Assamese';
      if (low === 'en') return 'English';
      if (low === 'bi') return 'Bilingual';
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    if (key === 'exportFormat') {
      if (low === 'png')  return 'PNG';
      if (low === 'jpg')  return 'JPG';
      if (low === 'webp') return 'WebP';
      return s.toUpperCase();
    }
    if (key === 'app') return APP_NAMES[low] || s;
    return value;
  }

  const PDF_TEMPLATES = {
    classic:   { name: 'Classic',        font: 'times',     bodySize: 8.5, headerSize: 9,   headerBg: [235,237,240], headerText: [30,30,30],   bodyText: [55,55,55],   border: [180,185,190], zebra: null,           accent: [80,80,80],     title: [20,20,20],     titleSize: 11 },
    modern:    { name: 'Modern Blue',    font: 'helvetica', bodySize: 8.5, headerSize: 9,   headerBg: [37,99,235],   headerText: [255,255,255], bodyText: [30,41,59],   border: [203,213,225], zebra: [248,250,252],  accent: [37,99,235],    title: [30,58,138],    titleSize: 11.5 },
    minimal:   { name: 'Minimal',        font: 'times',     bodySize: 9,   headerSize: 9,   headerBg: [255,255,255], headerText: [25,25,25],  bodyText: [60,60,60],   border: [220,220,220], zebra: null,           accent: [100,100,100],  title: [20,20,20],     titleSize: 11 },
    bold:      { name: 'Bold Black',     font: 'helvetica', bodySize: 8.5, headerSize: 9.5, headerBg: [20,20,20],    headerText: [255,255,255], bodyText: [20,20,20],   border: [60,60,60],    zebra: [245,245,245],  accent: [20,20,20],     title: [20,20,20],     titleSize: 12 },
    elegant:   { name: 'Elegant Serif',  font: 'times',     bodySize: 9,   headerSize: 10,  headerBg: [253,250,246], headerText: [88,70,42],  bodyText: [60,50,40],   border: [220,200,175], zebra: [253,250,246],  accent: [139,90,43],    title: [88,70,42],     titleSize: 12 },
    corporate: { name: 'Corporate Navy', font: 'helvetica', bodySize: 8.5, headerSize: 9,   headerBg: [15,40,85],    headerText: [255,255,255], bodyText: [30,41,59],   border: [180,195,220], zebra: [244,247,253],  accent: [15,40,85],     title: [15,40,85],     titleSize: 11.5 },
    clean:     { name: 'Clean White',    font: 'helvetica', bodySize: 8.5, headerSize: 8.5, headerBg: [240,240,240], headerText: [40,40,40],  bodyText: [50,50,50],   border: [230,230,230], zebra: null,           accent: [100,100,100],  title: [30,30,30],     titleSize: 10.5 },
    sharp:     { name: 'Sharp Contrast', font: 'helvetica', bodySize: 8.5, headerSize: 9,   headerBg: [0,0,0],       headerText: [255,255,255], bodyText: [10,10,10],   border: [0,0,0],       zebra: null,           accent: [0,0,0],        title: [0,0,0],        titleSize: 12 },
    soft:      { name: 'Soft Pastel',    font: 'helvetica', bodySize: 8.5, headerSize: 9,   headerBg: [240,235,250], headerText: [75,50,145], bodyText: [55,55,65],   border: [200,195,220], zebra: [248,246,253],  accent: [100,75,175],   title: [75,50,145],    titleSize: 11 },
    compact:   { name: 'Compact Dense',  font: 'helvetica', bodySize: 7.5, headerSize: 8,   headerBg: [230,232,236], headerText: [25,25,25],  bodyText: [50,50,50],   border: [190,195,200], zebra: [248,250,252],  accent: [80,80,80],     title: [20,20,20],     titleSize: 10 },
    warm:      { name: 'Warm Earth',     font: 'times',     bodySize: 8.5, headerSize: 9,   headerBg: [240,230,210], headerText: [80,50,25],  bodyText: [55,45,35],   border: [200,175,140], zebra: [250,245,235],  accent: [140,90,45],    title: [80,50,25],     titleSize: 11.5 }
  };

  let selectedPdfTemplate = 'classic';

  const COLUMN_CONFIG = {
    studio: {
      orientation: 'landscape',
      columns: [
        { key: 'globalId',       label: 'GID',       width: 34 },
        { key: 'nativeId',       label: 'Native ID', width: 78 },
        { key: 'userId',         label: 'User',      width: 62, truncate: 8 },
        { key: 'createdAt',      label: 'Created',   width: 86, date: true },
        { key: 'subject',        label: 'Subject',   width: 72 },
        { key: 'subtopic',       label: 'Subtopic',  width: 56 },
        { key: 'title',          label: 'Title',     width: 130 },
        { key: 'examType',       label: 'Exam Type', width: 60 },
        { key: 'mode',           label: 'Mode',      width: 34 },
        { key: 'totalQuestions', label: 'Q#',        width: 28 }
      ]
    },
    poster: {
      orientation: 'landscape',
      columns: [
        { key: 'globalId',    label: 'GID',       width: 34 },
        { key: 'nativeId',    label: 'Native ID', width: 88 },
        { key: 'userId',      label: 'User',      width: 62, truncate: 8 },
        { key: 'createdAt',   label: 'Created',   width: 86, date: true },
        { key: 'subject',     label: 'Subject',   width: 80 },
        { key: 'subjectCode', label: 'Code',      width: 46 },
        { key: 'type',        label: 'Type',      width: 50 },
        { key: 'language',    label: 'Lang',      width: 34 },
        { key: 'ratio',       label: 'Ratio',     width: 40 },
        { key: 'pageNum',     label: 'Page',      width: 40 },
        { key: 'totalPages',  label: 'Pages',     width: 40 }
      ]
    },
    reel: {
      orientation: 'portrait',
      columns: [
        { key: 'globalId',     label: 'GID',       width: 40 },
        { key: 'userId',       label: 'User',      width: 90, truncate: 10 },
        { key: 'createdAt',    label: 'Created',   width: 100, date: true },
        { key: 'headingOne',   label: 'Heading 1', width: 130 },
        { key: 'headingTwo',   label: 'Heading 2', width: 130 },
        { key: 'exportWidth',  label: 'W',         width: 45 },
        { key: 'exportHeight', label: 'H',         width: 45 },
        { key: 'fontSize',     label: 'Font',      width: 40 }
      ]
    },
    post: {
      orientation: 'portrait',
      columns: [
        { key: 'globalId',     label: 'GID',       width: 40 },
        { key: 'userId',       label: 'User',      width: 90, truncate: 10 },
        { key: 'createdAt',    label: 'Created',   width: 100, date: true },
        { key: 'title',        label: 'Title',     width: 180 },
        { key: 'aspectRatio',  label: 'Ratio',     width: 55 },
        { key: 'exportFormat', label: 'Format',    width: 55 },
        { key: 'exportWidth',  label: 'W',         width: 50 },
        { key: 'exportHeight', label: 'H',         width: 50 }
      ]
    }
  };

  function getField(r, key){
    if (key === 'globalId') return r.globalId;
    if (key === 'nativeId') return r.nativeId || '';
    if (key === 'userId') return r.userId || '';
    if (key === 'createdAt') return r.createdAt ? new Date(r.createdAt).toISOString() : '';
    if (key === 'app') return prettifyValue('app', r.app);
    const raw = r.metadata && r.metadata[key] !== undefined ? r.metadata[key] : '';
    return prettifyValue(key, raw);
  }

  function escapeCSV(v){
    const s = String(v == null ? '' : v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function download(blob, filename){
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  async function exportCSV(){
    const records = await fetchAllForExport();
    if (!records.length) { alert('No records to export.'); return; }
    const cols = schemaForApp(state.app);
    const headers = cols.map(c => labelFor(c));
    const rows = records.map(r => cols.map(c => escapeCSV(getField(r, c))));
    const csv = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      'admin-' + state.app + '-' + Date.now() + '.csv');
  }

  async function exportTXT(){
    const records = await fetchAllForExport();
    if (!records.length) { alert('No records to export.'); return; }
    const cols = schemaForApp(state.app);
    const appName = APP_NAMES[state.app] || state.app;
    const lines = ['Admin Export — ' + appName + ' — ' + records.length + ' records', '='.repeat(60), ''];
    records.forEach(r => {
      const appLabel = prettifyValue('app', r.app);
      lines.push('#' + r.globalId + (r.nativeId ? ' (' + r.nativeId + ')' : '') + ' — ' + appLabel);
      cols.forEach(c => {
        if (c === 'globalId') return;
        const v = getField(r, c);
        if (v !== '' && v !== null && v !== undefined) lines.push('  ' + labelFor(c) + ': ' + v);
      });
      lines.push('');
    });
    download(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
      'admin-' + state.app + '-' + Date.now() + '.txt');
  }

  /* ============ PDF Export — Per-cell font selection ============ */

  async function exportPDF(){
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert('PDF library not loaded. Check connection.');
      return;
    }
    const records = await fetchAllForExport();
    if (!records.length) { alert('No records to export.'); return; }

    const cfg = COLUMN_CONFIG[state.app];
    if (!cfg) { alert('Unknown app'); return; }

    const T = PDF_TEMPLATES[selectedPdfTemplate] || PDF_TEMPLATES.classic;

    const { jsPDF } = window.jspdf;
    const orientation = cfg.orientation || 'portrait';
    const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: orientation, compress: true });

    /* Register Jyotirupa only if needed. Does NOT change default font. */
    const hasAssamese = records.some(r => /[\u0980-\u09FF]/.test(JSON.stringify(r)));
    let assameseFontAvailable = false;

    if (hasAssamese) {
      try {
        const fontRes = await fetch('../cards/workspace/fonts/Jyotirupa.ttf');
        if (fontRes.ok) {
          const buf = await fontRes.arrayBuffer();
          let b64 = '';
          const bytes = new Uint8Array(buf);
          for (let i = 0; i < bytes.length; i += 4096) {
            b64 += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
          }
          b64 = btoa(b64);
          doc.addFileToVFS('Jyotirupa.ttf', b64);
          doc.addFont('Jyotirupa.ttf', 'Jyotirupa', 'normal');
          doc.addFont('Jyotirupa.ttf', 'Jyotirupa', 'bold');
          assameseFontAvailable = true;
        }
      } catch (e) { /* keep T.font as fallback */ }
    }

    function hasAssameseChar(s) {
      return /[\u0980-\u09FF]/.test(String(s || ''));
    }

    function pickFont(value, isHeader) {
      if (isHeader) return { font: T.font, style: 'bold' };
      if (assameseFontAvailable && hasAssameseChar(value)) {
        return { font: 'Jyotirupa', style: 'normal' };
      }
      return { font: T.font, style: 'normal' };
    }

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginL = 22;
    const marginR = 22;
    const marginTop = 46;
    const marginBottom = 28;
    const usableWidth = pageWidth - marginL - marginR;

    const totalColWidth = cfg.columns.reduce((s, c) => s + c.width, 0);
    const scaleFactor = usableWidth / totalColWidth;
    const cols = cfg.columns.map(c => ({
      key: c.key,
      label: c.label,
      width: c.width * scaleFactor,
      truncate: c.truncate,
      date: c.date
    }));

    const headerFontSize = T.headerSize;
    const bodyFontSize = T.bodySize;
    const lineHeight = bodyFontSize * 1.28;
    const cellPadX = 5;
    const cellPadY = 5;

    function getCellValue(r, col) {
      let v = '';
      if (col.key === 'globalId') v = String(r.globalId || '');
      else if (col.key === 'nativeId') v = r.nativeId || '';
      else if (col.key === 'userId') v = r.userId || '';
      else if (col.key === 'createdAt') {
        v = r.createdAt
          ? new Date(r.createdAt).toISOString().slice(0, 16).replace('T', ' ')
          : '';
      } else {
        const m = r.metadata || {};
        const raw = m[col.key];
        v = (raw === null || raw === undefined) ? '' : String(prettifyValue(col.key, raw));
      }
      if (col.truncate && v.length > col.truncate) v = v.slice(0, col.truncate) + '…';
      return v;
    }

    function drawRow(values, rowHeight, yStart, isHeader, rowIndex) {
      let x = marginL;

      cols.forEach(function(c, i) {
        const value = values[i] || '';

        /* Background */
        if (isHeader) {
          doc.setFillColor(T.headerBg[0], T.headerBg[1], T.headerBg[2]);
        } else if (T.zebra && rowIndex % 2 === 1) {
          doc.setFillColor(T.zebra[0], T.zebra[1], T.zebra[2]);
        } else {
          doc.setFillColor(255, 255, 255);
        }
        doc.rect(x, yStart, c.width, rowHeight, 'F');

        /* Border */
        doc.setDrawColor(T.border[0], T.border[1], T.border[2]);
        doc.setLineWidth(0.5);
        doc.rect(x, yStart, c.width, rowHeight, 'S');

        /* Font — per-cell */
        const f = pickFont(value, isHeader);
        doc.setFont(f.font, f.style);
        doc.setFontSize(isHeader ? headerFontSize : bodyFontSize);

        if (isHeader) {
          doc.setTextColor(T.headerText[0], T.headerText[1], T.headerText[2]);
        } else {
          doc.setTextColor(T.bodyText[0], T.bodyText[1], T.bodyText[2]);
        }

        /* Text */
        const textMaxWidth = c.width - cellPadX * 2;
        const lines = doc.splitTextToSize(value || ' ', textMaxWidth);
        const safeLines = lines.length ? lines : [''];
        const textTotalHeight = safeLines.length * lineHeight;
        const textStartY = yStart + (rowHeight - textTotalHeight) / 2 + lineHeight * 0.78;

        safeLines.forEach(function(line, li) {
          doc.text(line, x + cellPadX, textStartY + li * lineHeight);
        });

        x += c.width;
      });
    }

    function computeRowHeight(values, isHeader) {
      let maxLines = 1;
      values.forEach(function(val, i) {
        const c = cols[i];
        const f = pickFont(val, isHeader);
        doc.setFont(f.font, f.style);
        doc.setFontSize(isHeader ? headerFontSize : bodyFontSize);
        const textMaxWidth = c.width - cellPadX * 2;
        const lines = doc.splitTextToSize(val || ' ', textMaxWidth);
        if (lines.length > maxLines) maxLines = lines.length;
      });
      return maxLines * lineHeight + cellPadY * 2;
    }

    const headerValues = cols.map(c => c.label);
    const headerHeight = computeRowHeight(headerValues, true);

    let currentY = marginTop;

    /* Title — always T.font */
    doc.setFont(T.font, 'bold');
    doc.setFontSize(T.titleSize);
    doc.setTextColor(T.title[0], T.title[1], T.title[2]);
    const appTitle = APP_NAMES[state.app] || state.app;
    doc.text('PrepareKora Admin — ' + appTitle + ' — ' + records.length + ' records', marginL, currentY - 10);

    /* Header row */
    drawRow(headerValues, headerHeight, currentY, true, -1);
    currentY += headerHeight;

    /* Data rows */
    let rowIndex = 0;
    records.forEach(function(r) {
      const values = cols.map(c => getCellValue(r, c));
      const rowHeight = computeRowHeight(values, false);

      if (currentY + rowHeight > pageHeight - marginBottom) {
        doc.addPage();
        currentY = marginTop;
        drawRow(headerValues, headerHeight, currentY, true, -1);
        currentY += headerHeight;
        rowIndex = 0;
      }

      drawRow(values, rowHeight, currentY, false, rowIndex);
      currentY += rowHeight;
      rowIndex++;
    });

    /* Footer — always T.font */
    const totalPages = doc.internal.getNumberOfPages();
    const printedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFont(T.font, 'normal');
      doc.setFontSize(7);
      doc.setTextColor(T.accent[0], T.accent[1], T.accent[2]);
      doc.text('PrepareKora.in · ' + printedAt, marginL, pageHeight - 12);
      doc.text('Page ' + i + ' / ' + totalPages, pageWidth - marginR, pageHeight - 12, { align: 'right' });
    }

    doc.save('admin-' + state.app + '-' + Date.now() + '.pdf');
  }

  /* ============ Events ============ */

  function bindEvents(){
    document.querySelectorAll('.admin-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.admin-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.app = btn.dataset.app;
        state.page = 1;
        loadRecords();
      });
    });

    let searchTimer;
    $('search-input').addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.search = $('search-input').value.trim();
        state.page = 1;
        loadRecords();
      }, 300);
    });

    $('page-prev').addEventListener('click', () => {
      if (state.page > 1) { state.page--; loadRecords(); }
    });
    $('page-next').addEventListener('click', () => {
      const d = lastResponse || {};
      if (state.page < (d.totalPages || 1)) { state.page++; loadRecords(); }
    });

    $('export-csv').addEventListener('click', async () => {
      $('export-csv').disabled = true;
      try { await exportCSV(); } catch(e){ alert('CSV export failed'); }
      $('export-csv').disabled = false;
    });
    $('export-txt').addEventListener('click', async () => {
      $('export-txt').disabled = true;
      try { await exportTXT(); } catch(e){ alert('TXT export failed'); }
      $('export-txt').disabled = false;
    });
    $('export-pdf').addEventListener('click', async () => {
      $('export-pdf').disabled = true;
      $('footer-status').textContent = 'Generating PDF…';
      try { await exportPDF(); $('footer-status').textContent = 'Ready'; }
      catch(e){ alert('PDF export failed: ' + e.message); $('footer-status').textContent = 'Error'; }
      $('export-pdf').disabled = false;
    });

    /* Back to Portal — logout + navigate */
    const backLink = document.querySelector('.home-header a.lock-btn');
    if (backLink) {
      backLink.addEventListener('click', function(e) {
        e.preventDefault();
        const destination = this.getAttribute('href') || '../index.html';
        adminLogout(destination);
      });
    }

    /* PDF template selector */
    const templateSel = $('pdf-template-select');
    if (templateSel) {
      templateSel.addEventListener('change', async () => {
        selectedPdfTemplate = templateSel.value;
        try {
          await fetch(W + '/api/settings/pdf-template', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + adminToken },
            body: JSON.stringify({ template: selectedPdfTemplate })
          });
          $('footer-status').textContent = 'Template: ' + (PDF_TEMPLATES[selectedPdfTemplate]?.name || selectedPdfTemplate);
        } catch (e) {}
      });
    }
  }

  function escapeHtml(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));
  }

  /* ============ Template load / populate ============ */

  async function loadTemplate(){
    try {
      const r = await fetch(W + '/api/settings/pdf-template', {
        headers: { Authorization: 'Bearer ' + adminToken }
      });
      if (r.ok) {
        const d = await r.json();
        if (d.template && PDF_TEMPLATES[d.template]) selectedPdfTemplate = d.template;
      }
    } catch (e) {}
  }

  function populateTemplateSelect(){
    const sel = $('pdf-template-select');
    if (!sel) return;
    sel.innerHTML = Object.entries(PDF_TEMPLATES).map(([id, t]) =>
      '<option value="' + id + '">' + t.name + '</option>'
    ).join('');
    sel.value = selectedPdfTemplate;
  }

  /* ============ Admin 5-min inactivity auto-logout ============ */

  const INACTIVITY_MS = 5 * 60 * 1000;
  let inactivityTimer = null;

  function clearAdminSession() {
    try {
      sessionStorage.removeItem('pk_studio_session');
      sessionStorage.removeItem('pk_studio_authed');
      sessionStorage.removeItem('pk_studio_unlocked');
      sessionStorage.removeItem('pk_studio_last_activity');
    } catch (e) {}
  }

  async function adminLogout(destination) {
    const target = destination || '../index.html';

    if (adminToken) {
      try {
        await fetch(W + '/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + adminToken }
        });
      } catch (e) {}
    }

    clearAdminSession();
    location.replace(target);
  }

  function resetInactivityTimer() {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(function() { adminLogout(); }, INACTIVITY_MS);
  }

  function initInactivity() {
    resetInactivityTimer();
    const events = ['mousemove', 'mousedown', 'click', 'keydown', 'scroll', 'wheel', 'touchstart', 'pointerdown'];
    let last = 0;
    events.forEach(function(ev) {
      document.addEventListener(ev, function() {
        const now = Date.now();
        if (now - last > 500) {
          last = now;
          resetInactivityTimer();
        }
      }, { passive: true });
    });
  }

  /* ============ Boot ============ */

  async function boot(){
    const ok = await verifyAdmin();
    if (!ok) return;

    $('guard').style.display = 'none';
    $('admin-screen').hidden = false;

    await loadTemplate();
    populateTemplateSelect();

    bindEvents();
    loadStats();
    loadRecords();
    initInactivity();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
