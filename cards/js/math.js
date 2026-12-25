(function initMath(global, document){
  'use strict';

  /* ================= CONFIG ================= */
  const QR_PREFETCH_TIMEOUT = 5000;

  const JYOTIRUPA_URL = new URL('workspace/fonts/Jyotirupa.ttf', document.baseURI).href;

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

  /* ================= LAYOUT ================= */
  function getCols(){
    if(global.PKMCQ && typeof global.PKMCQ.getPdfColumns === 'function'){
      try{
        const v = global.PKMCQ.getPdfColumns();
        if(v === 1 || v === 2) return v;
      }catch(e){}
    }
    return 2;
  }

  function getPerPage(){
    return getCols() === 1 ? 5 : 8;
  }

  function paginate(questions){
    const perPage = getPerPage();
    const pages = [];
    for(let i = 0; i < questions.length; i += perPage){
      pages.push(questions.slice(i, i + perPage));
    }
    return pages;
  }

  function getMathSizes(){
    if(global.PKMCQ && typeof global.PKMCQ.getMathSizes === 'function'){
      try{ return global.PKMCQ.getMathSizes(); }catch(e){}
    }
    return { question: 12, option: 11, answer: 11, explanation: 11 };
  }

  /* ================= ANSWER COLOUR ================= */
  function getAnsColor(){
    if(global.PKMCQ && typeof global.PKMCQ.getTextColors === 'function'){
      try{
        const c = global.PKMCQ.getTextColors();
        if(c && c.answer) return c.answer;
      }catch(e){}
    }
    return '#FF8C00';
  }

  /* ================= QR ================= */
  function buildQrRemoteUrl(url){
    return 'https://api.qrserver.com/v1/create-qr-code/?size=60x60&margin=0&data=' +
      encodeURIComponent(url);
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
  function buildCell(q, num){
    const cell = document.createElement('div');
    cell.className = 'math-q-cell';

    const qEl = document.createElement('div');
    qEl.className = 'math-q-text';
    qEl.innerHTML = '<span class="math-q-num">Q' + num + '.</span> ' + renderMath(q.q);
    cell.appendChild(qEl);

    const content = document.createElement('div');
    content.className = 'math-q-content';

    const optWrap = document.createElement('div');
    optWrap.className = 'math-q-options-wrap';

    const optEl = document.createElement('div');
    optEl.className = 'math-q-options';
    for(let i = 0; i < 4; i++){
      const opt = document.createElement('div');
      opt.className = 'math-q-option';
      opt.innerHTML = '<span class="math-opt-label">' + 'ABCD'[i] + '.</span> ' + renderMath(q.options[i] || '');
      optEl.appendChild(opt);
    }
    optWrap.appendChild(optEl);
    content.appendChild(optWrap);

    if(q.figure){
      const cleanSvg = sanitizeSvg(q.figure);
      if(cleanSvg){
        const fig = document.createElement('div');
        fig.className = 'math-q-figure';
        fig.innerHTML = cleanSvg;
        content.appendChild(fig);
      }
    }

    cell.appendChild(content);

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
  function buildSheet(pageQuestions, pageIdx, totalPages, meta, qrSrc, startNum){
    const cols = getCols();
    const perPage = cols === 1 ? 5 : 8;
    const sizes = getMathSizes();

    const sheet = document.createElement('section');
    sheet.className = 'math-sheet cols-' + cols;
    sheet.style.setProperty('--pk-ans-color', getAnsColor());
    sheet.style.setProperty('--pk-ms-question', sizes.question + 'pt');
    sheet.style.setProperty('--pk-ms-option', sizes.option + 'pt');
    sheet.style.setProperty('--pk-ms-answer', sizes.answer + 'pt');
    sheet.style.setProperty('--pk-ms-explanation', sizes.explanation + 'pt');

    const header = document.createElement('header');
    header.className = 'math-page-header';
    header.innerHTML =
      '<span class="math-header-brand">Preparekora<span class="in">.in</span></span>' +
      '<span class="math-header-subject">' + escHtml(meta.subjectDisplay) + '</span>' +
      '<img class="math-header-qr" alt="QR" />';

    const qrImg = header.querySelector('.math-header-qr');
    if(qrImg && qrSrc) qrImg.src = qrSrc;
    sheet.appendChild(header);

    const grid = document.createElement('main');
    grid.className = 'math-question-grid';

    let num = startNum;
    for(let i = 0; i < pageQuestions.length; i++){
      grid.appendChild(buildCell(pageQuestions[i], num));
      num++;
    }
    const remaining = perPage - pageQuestions.length;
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

  /* ================= PDF CSS ================= */
  const MATH_PDF_CSS = `
@font-face{font-family:"Jyotirupa";src:url("${JYOTIRUPA_URL}") format("truetype");font-weight:400;font-style:normal;font-display:block}

.math-sheet{width:210mm;height:297mm;padding:10mm 9mm 8mm;background:#fff;display:flex;flex-direction:column;overflow:hidden;font-family:"Times New Roman","Jyotirupa",Times,serif;color:#111;margin:0 auto;box-sizing:border-box}
.math-sheet,.math-sheet *{box-sizing:border-box}

/* HEADER */
.math-page-header{flex:0 0 14mm;display:grid;grid-template-columns:max-content minmax(0,1fr) 10mm;align-items:center;gap:3mm;border-bottom:0.3mm solid #777;padding-bottom:3mm;white-space:nowrap;font-family:Arial,sans-serif;font-size:10pt}
.math-header-brand{font-weight:700;color:#111;letter-spacing:-.2px;line-height:1}
.math-header-brand .in{color:#999}
.math-header-subject{font-weight:600;color:#111;padding-left:4mm;border-left:0.2mm solid #d5d5d5;text-align:center;line-height:1;overflow:hidden;text-overflow:ellipsis}
.math-header-qr{width:10mm;height:10mm;display:block;object-fit:contain;flex-shrink:0;image-rendering:pixelated;image-rendering:-moz-crisp-edges;image-rendering:crisp-edges}

/* GRID */
.math-question-grid{flex:1;min-height:0;display:grid;border-top:0.25mm solid #d0d0d0}
.math-sheet.cols-1 .math-question-grid{grid-template-columns:1fr;grid-template-rows:repeat(5,minmax(0,1fr))}
.math-sheet.cols-2 .math-question-grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-rows:repeat(4,minmax(0,1fr))}

/* CELL */
.math-q-cell{min-width:0;min-height:0;padding:3mm 4mm 2.5mm;border-bottom:0.25mm solid #d0d0d0;display:flex;flex-direction:column;overflow:hidden;font-family:"Times New Roman","Jyotirupa",Times,serif;font-size:10pt;color:#111}
.math-sheet.cols-1 .math-q-cell:last-child{border-bottom:none}
.math-sheet.cols-2 .math-q-cell{border-right:0.25mm solid #d0d0d0;padding:3mm 3mm 2mm}
.math-sheet.cols-2 .math-q-cell:nth-child(2n){border-right:none}
.math-sheet.cols-2 .math-q-cell:nth-last-child(-n+2){border-bottom:none}
.math-q-cell.empty-cell{border-right:0.25mm solid #d0d0d0;border-bottom:0.25mm solid #d0d0d0;background:transparent}
.math-sheet.cols-2 .math-q-cell.empty-cell:nth-child(2n){border-right:none}
.math-sheet.cols-2 .math-q-cell.empty-cell:nth-last-child(-n+2){border-bottom:none}

/* QUESTION TEXT */
.math-q-text{font-weight:700;line-height:1.35;margin:0 0 1.8mm;color:#111;flex-shrink:0;font-size:var(--pk-ms-question,11pt)}
.math-q-num{white-space:nowrap;margin-right:1.5mm}

/* CONTENT */
.math-q-content{flex:1;display:flex;min-height:0;margin-bottom:1.5mm}
.math-q-options-wrap{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}
.math-q-options{display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:1fr;column-gap:3mm;row-gap:1.5mm;line-height:1.35;color:#111;flex:1;font-size:var(--pk-ms-option,10pt)}
.math-sheet.cols-2 .math-q-options{column-gap:2mm;row-gap:1mm}
.math-q-option{display:flex;align-items:center;gap:1.2mm;min-width:0;overflow-wrap:break-word}
.math-opt-label{flex-shrink:0;font-weight:700;color:#111}

/* FIGURE */
.math-q-figure{display:flex;justify-content:center;align-items:center;overflow:hidden}
.math-q-figure svg,.math-q-figure img{width:auto;height:auto}

.math-sheet.cols-1 .math-q-content{flex-direction:row;gap:4mm}
.math-sheet.cols-1 .math-q-figure{flex:0 0 32%;max-height:32mm}
.math-sheet.cols-1 .math-q-figure svg,.math-sheet.cols-1 .math-q-figure img{max-height:32mm;max-width:55mm}

.math-sheet.cols-2 .math-q-content{flex-direction:column;gap:1mm}
.math-sheet.cols-2 .math-q-figure{flex:0 0 auto;max-height:20mm;margin-top:0.5mm}
.math-sheet.cols-2 .math-q-figure svg,.math-sheet.cols-2 .math-q-figure img{max-height:20mm;max-width:62mm}

/* ANSWER / EXP */
.math-q-answer-block{flex-shrink:0;padding-top:1mm;border-top:0.2mm solid #e1e1e1}
.math-q-answer{font-weight:700;color:var(--pk-ans-color,#FF8C00);line-height:1.35;font-size:var(--pk-ms-answer,10pt)}
.math-q-explanation{font-weight:400;color:#333;line-height:1.4;margin-top:0.6mm;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;font-size:var(--pk-ms-explanation,9pt)}

/* FOOTER */
.math-page-footer{flex:0 0 8mm;display:grid;grid-template-columns:1fr 1fr 1fr;align-items:end;border-top:0.25mm solid #bdbdbd;padding-top:2mm;font-family:Arial,sans-serif;font-size:10pt;font-weight:600;color:#666;letter-spacing:.25px}
.math-footer-brand{color:#222;text-align:left}
.math-footer-subject{text-align:center}
.math-footer-page{text-align:right}

/* KATEX — inherits from parent font-size */
.math-sheet .katex{font-size:1em}
.math-sheet .katex-display{margin:.3em 0}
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
      subjectDisplay: subName ? subjName + ' | ' + subName : subjName
    };

    const qrSrc = getQrSrcSync(getQrUrl());
    root.innerHTML = '';
    let startNum = 1;
    for(let p = 0; p < pages.length; p++){
      root.appendChild(buildSheet(pages[p], p, pages.length, meta, qrSrc, startNum));
      startNum += pages[p].length;
    }
    if(status){
      status.textContent = pages.length + ' page' + (pages.length > 1 ? 's' : '') +
        ' · ' + parsed.questions.length + ' Qs';
    }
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
  async function wire(){
    if (global.PK_SETTINGS_READY) {
      try { await global.PK_SETTINGS_READY; } catch (e) {}
    }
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

    global.addEventListener('pk:layoutchanged', function(){
      if(wired) renderPreview();
    });

    global.addEventListener('pk:mathsizeschanged', function(){
      if(wired) renderPreview();
    });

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

      const meta = {
        subjectDisplay: subName ? subjName + ' | ' + subName : subjName,
        title: subjName + ' — MCQ Paper'
      };

      createBtn.disabled = true;
      const original = createBtn.textContent;
      createBtn.textContent = 'Preparing…';

      try{
        await generatePdf(parsed, meta);
        if(global.PKHistory){
          global.PKHistory.save({
            app: 'studio',
            type: 'pdf',
            nativeId: null,
            metadata: {
              kind: 'math',
              subject: (document.getElementById('math-subject') || {}).value || '',
              subtopic: (document.getElementById('math-subtopic') || {}).value || '',
              totalQuestions: parsed.questions ? parsed.questions.length : 0
            }
          });
        }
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
    document.addEventListener('DOMContentLoaded', function(){ wire(); });
  } else {
    wire();
  }

  global.PKMath = {
    parseMath: parseMath,
    paginate: paginate,
    renderPreview: renderPreview
  };

})(window, document);
