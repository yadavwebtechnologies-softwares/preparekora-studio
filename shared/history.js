(function(global){
  'use strict';

  const W = (window.PK_CONFIG && window.PK_CONFIG.WORKER_URL)
    || 'https://preparekora-studio.yadavsubba2003.workers.dev';
  const SESSION = 'pk_studio_session';

  function getToken(){ return sessionStorage.getItem(SESSION); }

  async function save(payload){
    const token = getToken();
    if(!token) { console.warn('[PKHistory] No session — not saved'); return null; }
    try{
      const r = await fetch(W + '/api/generate/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify(payload)
      });
      if(!r.ok) { console.warn('[PKHistory] Save failed:', await r.text()); return null; }
      const d = await r.json();
      console.log('[PKHistory] Saved #' + d.record.globalId, d.record);
      return d.record;
    } catch(e) { console.warn('[PKHistory] Save error', e); return null; }
  }

  async function load(app){
    const token = getToken();
    if(!token) return [];
    try{
      const q = app ? '?app=' + encodeURIComponent(app) : '';
      const r = await fetch(W + '/api/generate/history' + q, {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if(!r.ok) return [];
      const data = await r.json();
      return data.records || [];
    } catch(e) { return []; }
  }

  async function del(id){
    const token = getToken();
    if(!token) return false;
    try{
      const r = await fetch(W + '/api/generate/' + id, {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + token }
      });
      return r.ok;
    } catch(e) { return false; }
  }

  let modalEl = null;

  function ensureModal(){
    if(modalEl) return modalEl;
    modalEl = document.createElement('div');
    modalEl.id = 'pk-history-modal';
    modalEl.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:none;align-items:center;justify-content:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;';
    modalEl.innerHTML =
      '<div style="background:#fff;border-radius:12px;width:min(100%,720px);max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.3);">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:1px solid #dfe2e6;">' +
          '<div><div style="font-size:11px;letter-spacing:.5px;color:#777e87;font-weight:700;">GENERATED HISTORY</div><div style="font-size:17px;font-weight:700;color:#17191c;margin-top:2px;">Your Items</div></div>' +
          '<button id="pk-history-close" type="button" style="border:1px solid #dfe2e6;background:#fff;border-radius:6px;padding:6px 12px;font-size:12px;font-weight:600;cursor:pointer;color:#454b54;">Close</button>' +
        '</div>' +
        '<div id="pk-history-list" style="padding:14px 20px;overflow-y:auto;flex:1;"></div>' +
      '</div>';
    document.body.appendChild(modalEl);
    modalEl.addEventListener('click', function(e){ if(e.target === modalEl) close(); });
    modalEl.querySelector('#pk-history-close').addEventListener('click', close);
  }

  function close(){ if(modalEl) modalEl.style.display = 'none'; }

  async function open(app){
    ensureModal();
    modalEl.style.display = 'flex';
    const list = modalEl.querySelector('#pk-history-list');
    list.innerHTML = '<p style="color:#777e87;font-size:13px;text-align:center;padding:20px;">Loading...</p>';
    const records = await load(app || null);
    if(!records.length){
      list.innerHTML = '<p style="color:#777e87;font-size:13px;text-align:center;padding:20px;">No items yet. Generate something first.</p>';
      return;
    }
    list.innerHTML = records.map(function(r){
      const date = new Date(r.createdAt).toLocaleString();
      const meta = r.metadata || {};
      const metaStr = Object.entries(meta).filter(function(e){
        return e[1] !== null && e[1] !== '' && typeof e[1] !== 'object';
      }).slice(0,4).map(function(e){ return e[0] + ': ' + e[1]; }).join(' · ');
      return (
        '<div style="display:flex;gap:12px;align-items:center;padding:12px;border:1px solid #dfe2e6;border-radius:8px;margin-bottom:8px;">' +
          '<div style="background:#f8f9fa;border-radius:6px;padding:8px 10px;font-family:ui-monospace,monospace;font-size:11px;font-weight:700;color:#17191c;flex-shrink:0;">#' + r.globalId + '</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div style="font-size:12px;font-weight:700;color:#17191c;">' + (r.nativeId || r.type) + ' <span style="color:#777e87;font-weight:500;">· ' + r.app + '</span></div>' +
            '<div style="font-size:11px;color:#777e87;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + (metaStr || '—') + '</div>' +
            '<div style="font-size:10px;color:#98a2b3;margin-top:2px;">' + date + '</div>' +
          '</div>' +
          '<button type="button" data-del="' + r.globalId + '" style="border:1px solid #fdecec;background:#fdecec;color:#c0392b;border-radius:6px;padding:5px 10px;font-size:11px;font-weight:600;cursor:pointer;">Delete</button>' +
        '</div>'
      );
    }).join('');
    list.querySelectorAll('button[data-del]').forEach(function(btn){
      btn.addEventListener('click', async function(){
        btn.disabled = true;
        const ok = await del(btn.dataset.del);
        if(ok) open(app); else btn.disabled = false;
      });
    });
  }

  function injectButton(){
    if(document.getElementById('pk-history-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'pk-history-btn';
    btn.type = 'button';
    btn.textContent = 'History';
    btn.title = 'View generated items';
    btn.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;background:#17191c;color:#fff;border:0;border-radius:999px;padding:12px 18px;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.2);font-family:inherit;';
    if(global.PK_HISTORY_APP) btn.dataset.app = global.PK_HISTORY_APP;
    btn.addEventListener('click', function(){ open(btn.dataset.app || null); });
    document.body.appendChild(btn);
  }

  global.PKHistory = { save: save, open: open, close: close, injectButton: injectButton };

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', injectButton);
  } else {
    injectButton();
  }
})(window);
