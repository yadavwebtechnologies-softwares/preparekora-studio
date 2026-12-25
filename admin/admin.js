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
      const m = r.metadata || {};
      const summary = buildSummary(r);
      const shortUser = (r.userId || '').length > 12 ? r.userId.slice(0,10) + '…' : (r.userId || '—');
      const date = new Date(r.createdAt || 0).toLocaleString();
      return (
        '<tr>' +
          '<td class="gid">#' + r.globalId + '</td>' +
          '<td class="native-id">' + escapeHtml(r.nativeId || '—') + '</td>' +
          '<td><span class="app-pill" data-app="' + escapeHtml(r.app || '') + '">' + escapeHtml(r.app || '') + '</span></td>' +
          '<td><span class="user-id" title="' + escapeHtml(r.userId || '') + '">' + escapeHtml(shortUser) + '</span></td>' +
          '<td>' + escapeHtml(date) + '</td>' +
          '<td class="summary-cell">' + summary + '</td>' +
          '<td><button type="button" class="del-row-btn" data-del="' + r.globalId + '">Delete</button></td>' +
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
      parts.push('<span class="meta-key">' + escapeHtml(k) + ':</span> <span class="meta-val">' + escapeHtml(String(v)) + '</span>');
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

  /* ============ Exports ============ */

  function schemaForApp(app){
    if (app === 'studio') return ['globalId','nativeId','userId','createdAt','subject','subtopic','title','examType','mode','totalQuestions'];
    if (app === 'poster') return ['globalId','nativeId','userId','createdAt','subject','subjectCode','type','language','ratio','pageNum','totalPages'];
    if (app === 'reel')   return ['globalId','userId','createdAt','headingOne','headingTwo','exportWidth','exportHeight','fontSize'];
    if (app === 'post')   return ['globalId','userId','createdAt','title','aspectRatio','exportFormat','exportWidth','exportHeight'];
    return ['globalId','nativeId','userId','createdAt','app','type'];
  }

  function getField(r, key){
    if (key === 'globalId') return r.globalId;
    if (key === 'nativeId') return r.nativeId || '';
    if (key === 'userId') return r.userId || '';
    if (key === 'createdAt') return r.createdAt ? new Date(r.createdAt).toISOString() : '';
    return r.metadata && r.metadata[key] !== undefined ? r.metadata[key] : '';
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
    const headers = cols.map(c => c);
    const rows = records.map(r => cols.map(c => escapeCSV(getField(r, c))));
    const csv = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      'admin-' + state.app + '-' + Date.now() + '.csv');
  }

  async function exportTXT(){
    const records = await fetchAllForExport();
    if (!records.length) { alert('No records to export.'); return; }
    const cols = schemaForApp(state.app);
    const lines = ['Admin Export — ' + state.app.toUpperCase() + ' — ' + records.length + ' records', '='.repeat(60), ''];
    records.forEach(r => {
      lines.push('#' + r.globalId + (r.nativeId ? ' (' + r.nativeId + ')' : '') + ' — ' + r.app);
      cols.forEach(c => {
        if (c === 'globalId') return;
        const v = getField(r, c);
        if (v !== '' && v !== null && v !== undefined) lines.push('  ' + c + ': ' + v);
      });
      lines.push('');
    });
    download(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
      'admin-' + state.app + '-' + Date.now() + '.txt');
  }

  async function exportPDF(){
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert('PDF library not loaded. Check connection.');
      return;
    }
    const records = await fetchAllForExport();
    if (!records.length) { alert('No records to export.'); return; }

    const cols = schemaForApp(state.app);
    const hasAssamese = records.some(r => /[\u0980-\u09FF]/.test(JSON.stringify(r)));

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });

    if (hasAssamese) {
      try {
        const fontRes = await fetch('../shared/fonts/Jyotirupa.ttf');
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
          doc.setFont('Jyotirupa');
        } else {
          doc.setFont('helvetica');
        }
      } catch (e) {
        doc.setFont('helvetica');
      }
    } else {
      doc.setFont('helvetica');
    }

    doc.setFontSize(8);
    const marginLeft = 24;
    const marginTop = 32;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const lineHeight = 10;
    let y = marginTop;

    doc.text('PrepareKora Admin — ' + state.app.toUpperCase() + ' — ' + records.length + ' records', marginLeft, y);
    y += lineHeight * 1.5;

    records.forEach(r => {
      if (y > pageHeight - 30) {
        doc.addPage();
        y = marginTop;
      }

      const idLine = '#' + r.globalId + (r.nativeId ? ' | ' + r.nativeId : '') +
        ' | ' + r.app + ' | ' + (r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 19).replace('T', ' ') : '—');
      doc.text(idLine, marginLeft, y);
      y += lineHeight;

      const metaParts = [];
      cols.forEach(c => {
        if (c === 'globalId' || c === 'nativeId' || c === 'userId' || c === 'createdAt') return;
        const v = getField(r, c);
        if (v !== '' && v !== null && v !== undefined) {
          metaParts.push(c + ':' + String(v).slice(0, 60));
        }
      });
      if (metaParts.length) {
        const metaLine = '  ' + metaParts.join(' | ');
        const wrapped = doc.splitTextToSize(metaLine, pageWidth - marginLeft - 24);
        wrapped.forEach(w => {
          if (y > pageHeight - 20) { doc.addPage(); y = marginTop; }
          doc.text(w, marginLeft, y);
          y += lineHeight;
        });
      }
      y += 2;
    });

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
  }

  function escapeHtml(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));
  }

  /* ============ Boot ============ */

  async function boot(){
    const ok = await verifyAdmin();
    if (!ok) return;

    $('guard').style.display = 'none';
    $('admin-screen').hidden = false;
    bindEvents();
    loadStats();
    loadRecords();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
