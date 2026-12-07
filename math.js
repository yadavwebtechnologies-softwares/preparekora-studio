(function initMath(global, document){
  'use strict';

  /* ================= CONFIG ================= */
  const STORAGE_KEY = 'pk.mathDraft';
  const MT_SERIAL_KEY = 'pk.mathMTSerial';
  const PER_PAGE_UNITS = 8;
  const QR_PREFETCH_TIMEOUT = 5000;

  /* ================= STATE ================= */
  let katexReady = false;
  let qrCache = { url: '', dataUrl: '' };
  let wired = false;

  /* ================= HELPERS ================= */
  function escHtml(s){
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function waitForKatex(timeoutMs){
    return new Promise(function(resolve){
      const start = Date.now();
      const check = function(){
        if(global.katex && typeof global.katex.renderToString === 'function'){
          katexReady = true;
          resolve(true);
        } else if(Date.now() - start > (timeoutMs || 10000)){
          resolve(false);
        } else {
          setTimeout(check, 100);
        }
      };
      check();
    });
  }

  function renderMath(text){
    if(!text) return '';
    if(!katexReady || !global.katex) return escHtml(text);

    const parts = [];
    let last = 0;
    const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
    let m;

    while((m = re.exec(text)) !== null){
      if(m.index > last) parts.push(escHtml(text.slice(last, m.index)));
      const isBlock = !!(m[1] || m[3]);
      const content = m[1] || m[2] || m[3] || m[4];
      try{
        parts.push(global.katex.renderToString(content, {
          displayMode: isBlock,
          throwOnError: false,
          strict: 'ignore'
        }));
      }catch(e){
        parts.push(escHtml(content));
      }
      last = re.lastIndex;
    }
    if(last < text.length) parts.push(escHtml(text.slice(last)));
    return parts.join('');
  }

  /* ================= PARSER ================= */
  function parseMath(text){
    const lines = String(text || '').split(/\r?\n/);
    const questions = [];
    let cur = null;
    let inFigure = false;
    let figBuf = [];

    function flush(){
      if(!cur) return;
      const filled = cur.options.filter(function(o){ return o && o.trim(); }).length;
      if(cur.q && filled >= 2) questions.push(cur);
      cur = null;
    }

    for(let i = 0; i < lines.length; i++){
      const raw = lines[i];
      const line = raw.trim();

      if(line === '[figure]'){ inFigure = true; figBuf = []; continue; }
      if(line === '[/figure]'){
        inFigure = false;
        if(cur) cur.figure = figBuf.join('\n').trim();
        continue;
      }
      if(inFigure){ figBuf.push(raw); continue; }
      if(!line) continue;

      let m;

      if((m = line.match(/^(?:q|question)\s*[:\-|]\s*(.+)$/i))){
        flush();
        cur = { q: m[1].trim(), options: ['','','',''], answer: null, explanation: '', figure: '' };
        continue;
      }
      if((m = line.match(/^(?:ans|answer|correct)\s*[:\-|]?\s*([A-Da-d])\b/i))){
        if(cur) cur.answer = m[1].toUpperCase();
        continue;
      }
      if((m = line.match(/^(?:exp|explanation|solution)\s*[:\-|]\s*(.+)$/i))){
        if(cur) cur.explanation = m[1].trim();
        continue;
      }
      if((m = line.match(/^([A-Da-d])\s*[)\.:]\s*(.+)$/))){
        if(!cur) continue;
        const idx = 'ABCD'.indexOf(m[1].toUpperCase());
        if(idx >= 0) cur.options[idx] = m[2].trim();
        continue;
      }
    }
    flush();
    return { questions: questions };
  }

  /* ================= SVG SANITIZE ================= */
  function sanitizeSvg(str){
    if(!str) return '';
    const m = String(str).match(/<svg[\s\S]*<\/svg>/i);
    if(!m) return '';
    return m[0]
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
      .replace(/javascript:/gi, '');
  }

  /* ================= HEIGHT HEURISTIC ================= */
  function needsFullWidth(q){
    const qLen = q.q.length;
    const expLen = q.explanation ? q.explanation.length : 0;
    const hasFig = !!q.figure;
    if(hasFig && (qLen > 60 || expLen > 80)) return true;
    if(qLen > 160) return true;
    if(expLen > 180) return true;
    return false;
  }

  /* ================= PAGINATION ================= */
  function paginate(questions){
    const pages = [];
    let cur = [];
    let used = 0;

    for(let i = 0; i < questions.length; i++){
      const q = questions[i];
      const isFW = needsFullWidth(q);
      const units = isFW ? 2 : 1;

      if(used + units > PER_PAGE_UNITS && cur.length > 0){
        pages.push(cur); cur = []; used = 0;
      }
      cur.push({ q: q, fullWidth: isFW });
      used += units;
      if(used >= PER_PAGE_UNITS){ pages.push(cur); cur = []; used = 0; }
    }
    if(cur.length > 0) pages.push(cur);
    return pages;
  }

  /* ================= MT ID ================= */
  function getMathSerial(){
    try{
      const v = parseInt(localStorage.getItem(MT_SERIAL_KEY), 10);
      return Number.isFinite(v) && v >= 0 ? v : 0;
    }catch(e){ return 0; }
  }
  function peekMathMTId(){
    return 'MT-MATH-' + String(getMathSerial() + 1).padStart(3, '0');
  }
  function consumeMathMTId(){
    const n = getMathSerial() + 1;
    try{ localStorage.setItem(MT_SERIAL_KEY, String(n)); }catch(e){}
    return 'MT-MATH-' + String(n).padStart(3, '0');
  }

  /* ================= QR ================= */
  function buildQrRemoteUrl(url){
    return 'https://api.qrserver.com/v1/create-qr-code/?size=60x60&margin=0&data=' + encodeURIComponent(url);
  }
  function getQrSrcSync(url){
    if(qrCache.url === url && qrCache.dataUrl) return qrCache.dataUrl;
    return buildQrRemoteUrl(url);
  }
  async function prefetchQr(url){
    if(!url) return;
    if(qrCache.url === url && qrCache.dataUrl) return;
    try{
      const controller = new AbortController();
      const tid = setTimeout(function(){ controller.abort(); }, QR_PREFETCH_TIMEOUT);
      const resp = await fetch(buildQrRemoteUrl(url), { cache: 'force-cache', signal: controller.signal });
      clearTimeout(tid);
      if(!resp.ok) return;
      const blob = await resp.blob();
      if(!blob || blob.size === 0 || blob.size > 30000) return;
      const dataUrl = await new Promise(function(resolve){
        const reader = new FileReader();
        reader.onload = function(){ resolve(String(reader.result || '')); };
        reader.onerror = function(){ resolve(''); };
        reader.readAsDataURL(blob);
      });
      if(dataUrl && dataUrl.indexOf('data:') === 0) qrCache = { url: url, dataUrl: dataUrl };
    }catch(e){}
  }
  function getQrUrl(){
    try{
      const v = localStorage.getItem('pk.qrDefault');
      if(v && v.trim()) return v.trim();
    }catch(e){}
    return 'https://chat.whatsapp.com/DLrcA98MrlYKOeZ5DMeN5Z?s=cl&p=a&iam=2';
  }

  /* ================= BUILD CELL ================= */
  function buildCell(q, num, fullWidth){
    const cell = document.createElement('div');
    cell.className = 'math-q-cell' + (fullWidth ? ' full-width' : '');

    const qEl = document.createElement('div');
    qEl.className = 'math-q-text';
    qEl.innerHTML = '<span class="math-q-num">Q' + num + '.</span> ' + renderMath(q.q);
    cell.appendChild(qEl);

    if(q.figure){
      const cleanSvg = sanitizeSvg(q.figure);
      if(cleanSvg){
        const fig = document.createElement('div');
        fig.className = 'math-q-figure';
        fig.innerHTML = cleanSvg;
        cell.appendChild(fig);
      }
    }

    const optEl = document.createElement('div');
    optEl.className = 'math-q-options';
    for(let i = 0; i < 4; i++){
      const opt = document.createElement('div');
      opt.className = 'math-q-option';
      opt.innerHTML = '<span class="math-opt-label">' + 'ABCD'[i] + '.</span> ' + renderMath(q.options[i] || '');
      optEl.appendChild(opt);
    }
    cell.appendChild(optEl);

    const ansBlock = document.createElement('div');
    ansBlock.className = 'math-q-answer-block';

    if(q.answer){
      const idx = 'ABCD'.indexOf(q.answer);
      const ansText = idx >= 0 ? q.options[idx] : '';
      const el = document.createElement('div');
      el.className = 'math-q-answer';
      el.innerHTML = '<b>Correct:</b> ' + q.answer + '. ' + renderMath(ansText || '');
      ansBlock.appendChild(el);
    }
    if(q.explanation){
      const el = document.createElement('div');
      el.className = 'math-q-explanation';
      el.innerHTML = '<b>Exp:</b> ' + renderMath(q.explanation);
      ansBlock.appendChild(el);
    }
    cell.appendChild(ansBlock);
    return cell;
  }

  /* ================= BUILD SHEET ================= */
  function buildSheet(pageItems, pageIdx, totalPages, meta, qrSrc, startNum){
    const sheet = document.createElement('section');
    sheet.className = 'math-sheet';

    const header = document.createElement('header');
    header.className = 'math-page-header';
    header.innerHTML =
      '<span class="math-header-brand">Preparekora<span class="in">.in</span></span>' +
      '<span class="math-header-subject">' + escHtml(meta.subjectDisplay) + '</span>' +
      '<span class="math-header-id">MT ID: ' + escHtml(meta.mtId) + '</span>' +
      '<img class="math-header-qr" alt="QR" />';

    const qrImg = header.querySelector('.math-header-qr');
    if(qrImg && qrSrc) qrImg.src = qrSrc;
    sheet.appendChild(header);

    const grid = document.createElement('main');
    grid.className = 'math-question-grid';

    let num = startNum;
    let units = 0;
    for(let i = 0; i < pageItems.length; i++){
      grid.appendChild(buildCell(pageItems[i].q, num, pageItems[i].fullWidth));
      num++;
      units += pageItems[i].fullWidth ? 2 : 1;
    }
    const remaining = PER_PAGE_UNITS - units;
    for(let i = 0; i < remaining; i++){
      const empty = document.createElement('div');
      empty.className = 'math-q-cell empty-cell';
      grid.appendChild(empty);
    }
    sheet.appendChild(grid);

    const footer = document.createElement('footer');
    footer.className = 'math-page-footer';
    footer.innerHTML =
      '<span class="math-footer-brand">PREPAREKORA.IN</span>' +
      '<span class="math-footer-subject"></span>' +
      '<span class="math-footer-page">' +
        String(pageIdx + 1).padStart(2, '0') + ' / ' +
        String(totalPages).padStart(2, '0') +
      '</span>';
    sheet.appendChild(footer);
    return sheet;
  }

  /* ================= PDF CSS (sheet only — for both preview & print) ================= */
  const MATH_PDF_CSS = `
.math-sheet{width:210mm;height:297mm;padding:10mm 9mm 8mm;background:#fff;display:flex;flex-direction:column;overflow:hidden;font-family:"Times New Roman",Times,serif;color:#111;margin:0 auto;box-sizing:border-box}
.math-sheet,.math-sheet *{box-sizing:border-box}
.math-page-header{flex:0 0 14mm;display:grid;grid-template-columns:max-content minmax(0,1fr) max-content 10mm;align-items:center;gap:3mm;border-bottom:0.3mm solid #777;padding-bottom:3mm;white-space:nowrap;font-family:Arial,sans-serif;font-size:8pt}
.math-header-brand{font-weight:700;color:#111;letter-spacing:-.2px;line-height:1}
.math-header-brand .in{color:#999}
.math-header-subject{font-weight:600;color:#111;padding-left:4mm;border-left:0.2mm solid #d5d5d5;text-align:center;line-height:1;overflow:hidden;text-overflow:ellipsis}
.math-header-id{font-weight:600;color:#111;padding-left:4mm;border-left:0.2mm solid #d5d5d5;line-height:1}
.math-header-qr{width:10mm;height:10mm;display:block;object-fit:contain;flex-shrink:0}
.math-question-grid{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:repeat(4,minmax(0,1fr));border-top:0.25mm solid #d0d0d0}
.math-q-cell{min-width:0;min-height:0;padding:4mm 4mm 3mm;border-right:0.25mm solid #d0d0d0;border-bottom:0.25mm solid #d0d0d0;display:flex;flex-direction:column;overflow:hidden;font-family:"Times New Roman",Times,serif;font-size:10pt;color:#111}
.math-q-cell:nth-child(2n){border-right:none}
.math-q-cell.full-width{grid-column:1 / -1;border-right:none}
.math-q-text{font-size:11pt;font-weight:700;line-height:1.4;margin:0 0 2mm;color:#111}
.math-q-num{white-space:nowrap;margin-right:1.5mm}
.math-q-figure{display:flex;justify-content:center;align-items:center;margin:1mm 0 2mm;max-height:22mm;overflow:hidden}
.math-q-figure svg,.math-q-figure img{max-height:22mm;max-width:85mm;width:auto;height:auto}
.math-q-cell.full-width .math-q-figure svg,.math-q-cell.full-width .math-q-figure img{max-height:28mm;max-width:160mm}
.math-q-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:3mm;row-gap:1.2mm;font-size:9.5pt;line-height:1.35;color:#111;margin-bottom:1.5mm}
.math-q-option{display:flex;align-items:flex-start;gap:1.2mm;min-width:0;overflow-wrap:break-word}
.math-opt-label{flex-shrink:0;font-weight:700;color:#111}
.math-q-answer-block{margin-top:auto;padding-top:1.2mm;border-top:0.2mm solid #e1e1e1}
.math-q-answer{font-size:9pt;font-weight:700;color:#FF8C00;line-height:1.35}
.math-q-explanation{font-size:8.5pt;font-weight:400;color:#333;line-height:1.4;margin-top:0.8mm;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
.math-page-footer{flex:0 0 8mm;display:grid;grid-template-columns:1fr 1fr 1fr;align-items:end;border-top:0.25mm solid #bdbdbd;padding-top:2mm;font-family:Arial,sans-serif;font-size:7pt;font-weight:600;color:#666;letter-spacing:.25px}
.math-footer-brand{color:#222;text-align:left}
.math-footer-subject{text-align:center}
.math-footer-page{text-align:right}
.math-sheet .katex{font-size:1em}
.math-q-text .katex{font-size:1.02em}
.math-q-options .katex{font-size:1em}
.math-q-answer .katex,.math-q-explanation .katex{font-size:.95em}
.math-sheet .katex-display{margin:.35em 0}
`;

  function ensureMathStyles(){
    if(document.getElementById('pk-math-styles')) return;
    const style = document.createElement('style');
    style.id = 'pk-math-styles';
    style.textContent = MATH_PDF_CSS;
    document.head.appendChild(style);
  }

  /* ================= PREVIEW ================= */
  function renderPreview(){
    const input = document.getElementById('math-input');
    const root = document.getElementById('math-preview-root');
    const hint = document.getElementById('math-preview-hint');
    const status = document.getElementById('math-preview-status');

    if(!input || !root) return;
    ensureMathStyles();

    const parsed = parseMath(input.value);
    if(!parsed.questions.length){
      root.innerHTML = '';
      if(hint) hint.hidden = false;
      if(status) status.textContent = 'No questions';
      return;
    }
    if(hint) hint.hidden = true;

    const pages = paginate(parsed.questions);
    const subject = document.getElementById('math-subject');
    const subtopic = document.getElementById('math-subtopic');
    const subjName = subject ? (subject.value.trim() || 'Mathematics') : 'Mathematics';
    const subName = subtopic ? subtopic.value.trim() : '';

    const meta = {
      subjectDisplay: subName ? subjName + ' | ' + subName : subjName,
      mtId: peekMathMTId()
    };

    const qrSrc = getQrSrcSync(getQrUrl());
    root.innerHTML = '';
    let startNum = 1;
    for(let p = 0; p < pages.length; p++){
      root.appendChild(buildSheet(pages[p], p, pages.length, meta, qrSrc, startNum));
      startNum += pages[p].length;
    }
    if(status) status.textContent = pages.length + ' page' + (pages.length > 1 ? 's' : '') + ' · ' + parsed.questions.length + ' Qs';
  }

  /* ================= GENERATE PDF ================= */
  async function generatePdf(parsed, meta){
    if(!parsed.questions.length) throw new Error('No valid questions.');

    ensureMathStyles();
    const pages = paginate(parsed.questions);
    const qrSrc = getQrSrcSync(getQrUrl());
    const sheetsHtml = [];
    let startNum = 1;

    for(let p = 0; p < pages.length; p++){
      sheetsHtml.push(buildSheet(pages[p], p, pages.length, meta, qrSrc, startNum).outerHTML);
      startNum += pages[p].length;
    }

    const printHtml =
      '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
      '<title>' + escHtml(meta.title || 'Math Paper') + '</title>' +
      '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css">' +
      '<style>' +
      '@page{size:A4 portrait;margin:0}' +
      'html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-family:Arial,sans-serif}' +
      MATH_PDF_CSS +
      '.math-sheet{page-break-after:always;break-after:page;box-shadow:none}' +
      '.math-sheet:last-child{page-break-after:auto;break-after:auto}' +
      '</style></head><body>' +
      sheetsHtml.join('') +
      '</body></html>';

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;pointer-events:none;';
    document.body.appendChild(iframe);

    const idoc = iframe.contentDocument || iframe.contentWindow.document;
    idoc.open();
    idoc.write(printHtml);
    idoc.close();

    await new Promise(function(resolve){ setTimeout(resolve, 600); });

    try{
      if(idoc.fonts && idoc.fonts.ready) await idoc.fonts.ready;
    }catch(e){}

    const imgs = Array.prototype.slice.call(idoc.querySelectorAll('img'));
    await Promise.all(imgs.map(function(img){
      return new Promise(function(resolve){
        if(img.complete && img.naturalWidth > 0) return resolve();
        img.onload = resolve;
        img.onerror = function(){ img.style.visibility = 'hidden'; resolve(); };
        setTimeout(resolve, 4000);
      });
    }));

    await new Promise(function(resolve){ setTimeout(resolve, 300); });
    try{ iframe.contentWindow.focus(); }catch(e){}
    iframe.contentWindow.print();

    const cleanup = function(){ if(iframe.parentNode) iframe.parentNode.removeChild(iframe); };
    try{ iframe.contentWindow.addEventListener('afterprint', cleanup); }catch(e){}
    setTimeout(cleanup, 90000);
  }

  /* ================= WIRE ================= */
  function wire(){
    if(wired) return;
    const createBtn = document.getElementById('math-create');
    if(!createBtn) return;
    wired = true;

    const input = document.getElementById('math-input');
    const previewBtn = document.getElementById('math-preview-btn');
    const msgEl = document.getElementById('math-msg');

    function setMsg(t, ok){
      if(!msgEl) return;
      msgEl.textContent = t || '';
      msgEl.classList.toggle('success', !!ok);
    }

    waitForKatex(12000).then(function(ok){
      if(!ok) setMsg('Math renderer (KaTeX) failed to load. Check internet.', false);
      prefetchQr(getQrUrl());
      renderPreview();
    });

    let timer = null;
    if(input){
      input.addEventListener('input', function(){
        clearTimeout(timer);
        timer = setTimeout(renderPreview, 400);
      });
    }
    if(previewBtn){
      previewBtn.addEventListener('click', renderPreview);
    }

    createBtn.addEventListener('click', async function(){
      setMsg('');
      const parsed = parseMath(input ? input.value : '');
      if(!parsed.questions.length){
        setMsg('No valid questions. Each Q needs 2+ options.', false);
        return;
      }

      const subject = document.getElementById('math-subject');
      const subtopic = document.getElementById('math-subtopic');
      const subjName = subject ? (subject.value.trim() || 'Mathematics') : 'Mathematics';
      const subName = subtopic ? subtopic.value.trim() : '';
      const mtId = consumeMathMTId();

      const meta = {
        subjectDisplay: subName ? subjName + ' | ' + subName : subjName,
        mtId: mtId,
        title: subjName + ' — MCQ ' + mtId
      };

      createBtn.disabled = true;
      const original = createBtn.textContent;
      createBtn.textContent = 'Preparing…';

      try{
        await generatePdf(parsed, meta);
        setMsg('Print dialog opened — choose "Save as PDF".', true);
        renderPreview();
      }catch(err){
        console.error('[PKMath]', err);
        setMsg('PDF failed: ' + (err.message || err), false);
      }finally{
        createBtn.disabled = false;
        createBtn.textContent = original;
      }
    });
  }

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }

  global.PKMath = {
    parseMath: parseMath,
    paginate: paginate,
    needsFullWidth: needsFullWidth,
    renderPreview: renderPreview
  };

})(window, document);
