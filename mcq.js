(function initMCQ(global){
  'use strict';

  /* ================================================================
     BILINGUAL MCQ PARSER
     ================================================================ */

  function splitBi(raw){
    const s = String(raw == null ? '' : raw);
    let en = s.trim();
    let as = '';

    if(s.indexOf('|') !== -1){
      const i = s.indexOf('|');
      en = s.slice(0, i).trim();
      as = s.slice(i + 1).trim();
    } else {
      const m = en.match(/^(.*?)\s*\(([^()]+)\)\s*$/);

      if(m){
        en = m[1].trim();
        as = m[2].trim();
      }
    }

    return { en: en, as: as };
  }

  function emptyOptions(){
    return [
      { en: '', as: '' },
      { en: '', as: '' },
      { en: '', as: '' },
      { en: '', as: '' }
    ];
  }

  function parseMCQs(text, mode){
    mode = (mode === 'en' || mode === 'as') ? mode : 'bi';

    const isBi = mode === 'bi';
    const isEn = mode === 'en';

    function parseLine(raw){
      if(isBi) return splitBi(raw);

      const s = String(raw == null ? '' : raw).trim();

      return isEn
        ? { en: s, as: '' }
        : { en: '', as: s };
    }

    function hasAnyText(opt){
      return !!(opt && (opt.en || opt.as));
    }

    const lines = String(text || '').split(/\r?\n/);
    const questions = [];

    let title = '';
    let cur = null;

    function flush(){
      if(!cur) return;

      const filled = cur.options.filter(hasAnyText).length;

      if((cur.qEn || cur.qAs) && filled >= 2){
        questions.push(cur);
      }

      cur = null;
    }

    for(let li = 0; li < lines.length; li++){
      const line = String(lines[li]).trim();

      if(!line) continue;

      let m;

      if((m = line.match(/^title\s*[:\-|]\s*(.+)$/i))){
        if(!title){
          const t = parseLine(m[1]);
          title = isEn ? t.en : (isBi ? t.en : t.as);
        }
        continue;
      }

      if((m = line.match(/^q\s*\(\s*as\s*\)\s*[:\-|]\s*(.+)$/i))){
        if(cur){
          cur.qAs = String(m[1]).trim();
        }
        continue;
      }

      if((m = line.match(/^(?:q|question)\s*[:\-|]\s*(.+)$/i))){
        flush();

        const b = parseLine(m[1]);

        cur = {
          qEn: b.en,
          qAs: b.as,
          options: emptyOptions(),
          answer: null
        };

        continue;
      }

      if((m = line.match(/^(?:ans|answer|correct)\s*[:\-|]?\s*([A-Da-d])\b/i))){
        if(cur){
          cur.answer = m[1].toUpperCase();
        }
        continue;
      }

      if((m = line.match(/^([A-Da-d])\s*[)\.:]\s*(.+)$/))){
        if(!cur) continue;

        const idx = 'ABCD'.indexOf(m[1].toUpperCase());

        if(idx >= 0){
          const b = parseLine(m[2]);

          cur.options[idx] = {
            en: b.en,
            as: b.as
          };
        }

        continue;
      }
    }

    flush();

    return {
      title: title,
      questions: questions
    };
  }


  /* ================================================================
     JYOTIRUPA FONT
     ================================================================ */

  const JYOTIRUPA_FONT_URL = new URL(
    'fonts/Jyotirupa.ttf',
    document.baseURI
  ).href;


  /* ================================================================
     FONT SIZE SETTINGS
     ================================================================ */

  const FONT_STORAGE_KEY = 'pk.pdfFontSizes.v2';

  const FONT_DEFAULTS = {
    question: 20,
    option: 20,
    answer: 20,
    header: 20,
    footer: 20
  };

  const FONT_LIMITS = {
    question: [6, 20],
    option: [6, 20],
    answer: [6, 20],
    header: [6, 20],
    footer: [6, 20]
  };

  function clampNum(v, min, max){
    return Math.min(Math.max(v, min), max);
  }

  function getFontSizes(){
    const out = Object.assign({}, FONT_DEFAULTS);

    try{
      const raw = localStorage.getItem(FONT_STORAGE_KEY);

      if(raw){
        const parsed = JSON.parse(raw);

        Object.keys(FONT_DEFAULTS).forEach(function(k){
          const v = Number(parsed && parsed[k]);

          if(Number.isFinite(v)){
            const lim = FONT_LIMITS[k];
            out[k] = clampNum(v, lim[0], lim[1]);
          }
        });
      }
    }catch(e){}

    return out;
  }

  function applyFontSizesToRoot(rootEl){
    if(!rootEl || !rootEl.style) return;

    const s = getFontSizes();

    rootEl.style.setProperty('--pk-fs-question', s.question + 'pt');
    rootEl.style.setProperty('--pk-fs-option', s.option + 'pt');
    rootEl.style.setProperty('--pk-fs-answer', s.answer + 'pt');
    rootEl.style.setProperty('--pk-fs-header', s.header + 'pt');
    rootEl.style.setProperty('--pk-fs-footer', s.footer + 'pt');
  }

  function applyFontSizesToAllPdfRoots(){
    const roots = document.querySelectorAll(
      '.pk-pdf-root, .pk-pdf-preview'
    );

    for(let i = 0; i < roots.length; i++){
      applyFontSizesToRoot(roots[i]);
    }
  }


  /* ================================================================
     DYNAMIC OPTION FITTING
     Shrinks an option's font-size only if its text would wrap.
     Other options keep their normal size.
     ================================================================ */

  function fitOptionsToSingleLine(rootEl, win){
    if(!rootEl) return;

    win = win || window;

    const MIN_PT = 5;
    const STEP_PT = 0.25;

    function getStyle(el){
      const fn = win.getComputedStyle || window.getComputedStyle;
      return fn.call(win, el);
    }

    /* ---------- OPTIONS ---------- */

    const options = rootEl.querySelectorAll('.option');

    for(let i = 0; i < options.length; i++){
      const opt = options[i];
      const label = opt.querySelector('.option-label');
      const span = opt.querySelector('span');

      if(!label || !span) continue;

      /* Reset any previous inline fit overrides */
      span.style.fontSize = '';
      span.style.whiteSpace = '';

      const optStyle = getStyle(opt);
      const gapPx = parseFloat(optStyle.gap) || 0;
      const labelW = label.offsetWidth;
      const available = opt.clientWidth - labelW - gapPx;

      if(!(available > 0)) continue;

      /* Measure with wrapping disabled to detect overflow */
      span.style.whiteSpace = 'nowrap';

      if(span.offsetWidth <= available + 0.5){
        /* Already fits on one line at normal size — restore */
        span.style.whiteSpace = '';
        continue;
      }

      /* Shrink step-by-step until it fits or hits minimum */
      const basePx = parseFloat(getStyle(span).fontSize) || 12;
      const basePt = basePx * 72 / 96;

      let currentPt = basePt;
      let guard = 0;

      while(
        span.offsetWidth > available + 0.5 &&
        currentPt > MIN_PT &&
        guard < 300
      ){
        currentPt = Math.max(MIN_PT, currentPt - STEP_PT);
        span.style.fontSize = currentPt + 'pt';
        guard++;
      }

      if(span.offsetWidth > available + 0.5){
        /* Cannot fit even at MIN_PT — revert so text wraps and stays inside */
        span.style.fontSize = '';
        span.style.whiteSpace = '';
      }
      /* else: keep reduced font-size + nowrap — single line, fits */
    }

    /* ---------- ANSWERS ---------- */

    const answers = rootEl.querySelectorAll('.answer');

    for(let ai = 0; ai < answers.length; ai++){
      const ans = answers[ai];

      /* Reset any previous inline fit overrides */
      ans.style.fontSize = '';
      ans.style.whiteSpace = '';

      /* Use clientWidth vs scrollWidth — both include padding,
         so comparison is exact and padding-safe */
      ans.style.whiteSpace = 'nowrap';

      if(ans.scrollWidth <= ans.clientWidth + 0.5){
        /* Already fits on one line — restore normal wrapping */
        ans.style.whiteSpace = '';
        continue;
      }

      const basePx = parseFloat(getStyle(ans).fontSize) || 12;
      const basePt = basePx * 72 / 96;

      let currentPt = basePt;
      let guard = 0;

      while(
        ans.scrollWidth > ans.clientWidth + 0.5 &&
        currentPt > MIN_PT &&
        guard < 300
      ){
        currentPt = Math.max(MIN_PT, currentPt - STEP_PT);
        ans.style.fontSize = currentPt + 'pt';
        guard++;
      }

      if(ans.scrollWidth > ans.clientWidth + 0.5){
        /* Cannot fit even at MIN_PT — revert so it wraps and stays inside */
        ans.style.fontSize = '';
        ans.style.whiteSpace = '';
      }
      /* else: keep reduced font-size + nowrap — answer on one line */
    }
  }

  function applyFontSizesToDocument(){
    applyFontSizesToRoot(document.documentElement);
  }

  function setFontSizes(partial){
    const merged = getFontSizes();

    Object.keys(FONT_DEFAULTS).forEach(function(k){
      if(partial && partial[k] !== undefined){
        const v = Number(partial[k]);

        if(Number.isFinite(v)){
          const lim = FONT_LIMITS[k];
          merged[k] = clampNum(v, lim[0], lim[1]);
        }
      }
    });

    try{
      localStorage.setItem(FONT_STORAGE_KEY, JSON.stringify(merged));
    }catch(e){}

    applyFontSizesToDocument();

    return merged;
  }

  function resetFontSizes(){
    try{
      localStorage.removeItem(FONT_STORAGE_KEY);
    }catch(e){}

    applyFontSizesToDocument();

    return Object.assign({}, FONT_DEFAULTS);
  }


  /* ================================================================
     TEXT COLOUR SETTINGS
     ================================================================ */

  const COLOR_STORAGE_KEY = 'pk.pdfTextColors';

  const COLOR_DEFAULTS = {
    question: '#111111',
    option: '#111111',
    answer: '#111111',
    header: '#111111',
    footer: '#666666',
    qnumber: '#111111',
    optlabel: '#111111'
  };

  const COLOR_VAR_MAP = {
    question: '--pk-color-question',
    option: '--pk-color-option',
    answer: '--pk-color-answer',
    header: '--pk-color-header',
    footer: '--pk-color-footer',
    qnumber: '--pk-color-qnumber',
    optlabel: '--pk-color-optlabel'
  };

  function normalizeHex(v){
    const s = String(v == null ? '' : v).trim();

    if(/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
    if(/^#[0-9a-fA-F]{3}$/.test(s)){
      return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
    }

    return null;
  }

  function getTextColors(){
    const out = Object.assign({}, COLOR_DEFAULTS);

    try{
      const raw = localStorage.getItem(COLOR_STORAGE_KEY);

      if(raw){
        const parsed = JSON.parse(raw);

        Object.keys(COLOR_DEFAULTS).forEach(function(k){
          const hex = normalizeHex(parsed && parsed[k]);

          if(hex) out[k] = hex;
        });
      }
    }catch(e){}

    return out;
  }

  function applyColorsToRoot(rootEl){
    if(!rootEl || !rootEl.style) return;

    const c = getTextColors();

    Object.keys(c).forEach(function(k){
      rootEl.style.setProperty(COLOR_VAR_MAP[k], c[k]);
    });
  }

  function applyColorsToDocument(){
    applyColorsToRoot(document.documentElement);
  }

  function setTextColors(partial){
    const merged = getTextColors();

    Object.keys(COLOR_DEFAULTS).forEach(function(k){
      if(partial && partial[k] !== undefined){
        const hex = normalizeHex(partial[k]);

        if(hex) merged[k] = hex;
      }
    });

    try{
      localStorage.setItem(COLOR_STORAGE_KEY, JSON.stringify(merged));
    }catch(e){}

    applyColorsToDocument();

    return merged;
  }

  function resetTextColors(){
    try{
      localStorage.removeItem(COLOR_STORAGE_KEY);
    }catch(e){}

    applyColorsToDocument();

    return Object.assign({}, COLOR_DEFAULTS);
  }


  /* ================================================================
     FONT FAMILY / MANAGEMENT
     ================================================================ */

  const FONTFAM_STORAGE_KEY = 'pk.pdfFontFamilies';
  const FONTFILES_STORAGE_KEY = 'pk.pdfUploadedFonts';

  /* ---- IndexedDB for font files (unlimited-ish quota) ---- */

  const FONT_DB_NAME = 'pk_font_db_v1';
  const FONT_DB_STORE = 'fonts';

  let fontDBPromise = null;

  function getFontDB(){
    if(fontDBPromise) return fontDBPromise;

    fontDBPromise = new Promise(function(resolve, reject){
      if(!window.indexedDB){
        fontDBPromise = null;
        return reject(new Error('IndexedDB unavailable'));
      }

      const req = indexedDB.open(FONT_DB_NAME, 1);

      req.onupgradeneeded = function(e){
        const db = e.target.result;

        if(!db.objectStoreNames.contains(FONT_DB_STORE)){
          db.createObjectStore(FONT_DB_STORE, { keyPath: 'id' });
        }
      };

      req.onsuccess = function(e){ resolve(e.target.result); };

      req.onerror = function(e){
        fontDBPromise = null;
        reject(e.target.error || new Error('IndexedDB open failed'));
      };
    });

    return fontDBPromise;
  }

  async function dbGetAllFonts(){
    try{
      const db = await getFontDB();

      return await new Promise(function(resolve, reject){
        const tx = db.transaction(FONT_DB_STORE, 'readonly');
        const req = tx.objectStore(FONT_DB_STORE).getAll();

        req.onsuccess = function(){ resolve(req.result || []); };
        req.onerror = function(){ reject(req.error); };
      });
    }catch(e){
      return [];
    }
  }

  async function dbPutFont(record){
    const db = await getFontDB();

    return await new Promise(function(resolve, reject){
      const tx = db.transaction(FONT_DB_STORE, 'readwrite');

      tx.objectStore(FONT_DB_STORE).put(record);

      tx.oncomplete = function(){ resolve(); };
      tx.onerror = function(){ reject(tx.error); };
    });
  }

  async function dbDeleteFont(id){
    try{
      const db = await getFontDB();

      await new Promise(function(resolve, reject){
        const tx = db.transaction(FONT_DB_STORE, 'readwrite');

        tx.objectStore(FONT_DB_STORE).delete(id);

        tx.oncomplete = function(){ resolve(); };
        tx.onerror = function(){ reject(tx.error); };
      });
    }catch(e){}
  }

  const FONTFAM_DEFAULTS = {
    question: 'times',
    option: 'times',
    answer: 'times',
    header: 'arial',
    footer: 'arial'
  };

  const BUILTIN_FONTS = [
    { id: 'roboto', label: 'Roboto', stack: 'Roboto, Arial, sans-serif', google: true },
    { id: 'times', label: 'Times New Roman (Default)', stack: '"Times New Roman", Times, serif' },
    { id: 'arial', label: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
    { id: 'georgia', label: 'Georgia', stack: 'Georgia, "Times New Roman", serif' },
    { id: 'courier', label: 'Courier New', stack: '"Courier New", Courier, monospace' }
  ];

  const FONTFAM_VAR_MAP = {
    question: '--pk-ff-question',
    option: '--pk-ff-option',
    answer: '--pk-ff-answer',
    header: '--pk-ff-header',
    footer: '--pk-ff-footer'
  };

  let uploadedFonts = [];
  let fontFamilies = Object.assign({}, FONTFAM_DEFAULTS);
  const loadedGoogleFonts = {};

  function registerUploadedFontFace(font){
    if(!font || !font.family) return;

    const url = font.url || font.dataUrl;

    if(!url) return;

    const styleId = 'pk-uploaded-font-' + font.id;

    if(document.getElementById(styleId)) return;

    const style = document.createElement('style');
    style.id = styleId;
    style.textContent =
      '@font-face{font-family:"' + font.family + '";' +
      'src:url("' + url + '");' +
      'font-display:swap;}';

    document.head.appendChild(style);

    try{
      if(document.fonts && typeof document.fonts.load === 'function'){
        document.fonts.load('12px "' + font.family + '"').catch(function(){});
      }
    }catch(e){}
  }

  async function migrateOldFontStorage(){
    let raw = null;

    try{
      raw = localStorage.getItem(FONTFILES_STORAGE_KEY);
    }catch(e){
      return;
    }

    if(!raw) return;

    let arr = null;

    try{
      arr = JSON.parse(raw);
    }catch(e){
      try{ localStorage.removeItem(FONTFILES_STORAGE_KEY); }catch(e2){}
      return;
    }

    if(!Array.isArray(arr) || !arr.length){
      try{ localStorage.removeItem(FONTFILES_STORAGE_KEY); }catch(e){}
      return;
    }

    const existing = await dbGetAllFonts();
    const existingIds = {};

    existing.forEach(function(e){ existingIds[e.id] = true; });

    for(let i = 0; i < arr.length; i++){
      const f = arr[i];

      if(!f || !f.id || !f.family || !f.dataUrl) continue;
      if(existingIds[f.id]) continue;

      try{
        const resp = await fetch(f.dataUrl);

        if(!resp.ok) continue;

        const blob = await resp.blob();

        await dbPutFont({
          id: f.id,
          family: f.family,
          label: f.label || f.family,
          blob: blob,
          createdAt: Date.now()
        });
      }catch(e){}
    }

    try{ localStorage.removeItem(FONTFILES_STORAGE_KEY); }catch(e){}
  }

  async function loadUploadedFontsFromStorage(){
    uploadedFonts = [];

    await migrateOldFontStorage();

    const records = await dbGetAllFonts();

    for(let i = 0; i < records.length; i++){
      const rec = records[i];

      if(!rec || !rec.id || !rec.family || !rec.blob) continue;

      let url;

      try{
        url = URL.createObjectURL(rec.blob);
      }catch(e){
        continue;
      }

      const entry = {
        id: rec.id,
        family: rec.family,
        label: rec.label || rec.family,
        url: url,
        blob: rec.blob
      };

      uploadedFonts.push(entry);
      registerUploadedFontFace(entry);
    }
  }

  const objectUrlMap = {};

  function revokeFontObjectUrl(id){
    const entry = uploadedFonts.find(function(f){ return f.id === id; });

    const url = entry && entry.url;

    if(url && url.indexOf('blob:') === 0){
      try{ URL.revokeObjectURL(url); }catch(e){}
    }
  }

  function loadGoogleFont(fontId){
    if(loadedGoogleFonts[fontId]) return;

    const def = BUILTIN_FONTS.find(function(f){ return f.id === fontId; });

    if(!def || !def.google) return;

    loadedGoogleFonts[fontId] = true;

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=' +
      encodeURIComponent(def.label.split(' ')[0]) +
      ':wght@400;600;700&display=swap';

    document.head.appendChild(link);
  }

  function getFontFamilyStack(id){
    if(!id) return BUILTIN_FONTS[1].stack;

    const built = BUILTIN_FONTS.find(function(f){ return f.id === id; });

    if(built){
      if(built.google) loadGoogleFont(built.id);
      return built.stack;
    }

    const up = uploadedFonts.find(function(f){ return f.id === id; });

    if(up) return '"' + up.family + '", "Jyotirupa", sans-serif';

    return BUILTIN_FONTS[1].stack;
  }

  function getAllFontOptions(){
    const out = BUILTIN_FONTS.map(function(f){
      return { id: f.id, label: f.label, custom: false };
    });

    uploadedFonts.forEach(function(f){
      out.push({ id: f.id, label: f.label + ' (Custom)', custom: true });
    });

    return out;
  }

  function getFontFamilies(){
    const out = Object.assign({}, FONTFAM_DEFAULTS);

    try{
      const raw = localStorage.getItem(FONTFAM_STORAGE_KEY);

      if(raw){
        const parsed = JSON.parse(raw);

        Object.keys(FONTFAM_DEFAULTS).forEach(function(k){
          const id = parsed && parsed[k];

          if(typeof id === 'string' && id) out[k] = id;
        });
      }
    }catch(e){}

    return out;
  }

  function applyFontFamiliesToRoot(rootEl){
    if(!rootEl || !rootEl.style) return;

    const f = getFontFamilies();

    Object.keys(f).forEach(function(k){
      rootEl.style.setProperty(FONTFAM_VAR_MAP[k], getFontFamilyStack(f[k]));
    });
  }

  function applyFontFamiliesToDocument(){
    applyFontFamiliesToRoot(document.documentElement);
  }

  function setFontFamilies(partial){
    const merged = getFontFamilies();

    Object.keys(FONTFAM_DEFAULTS).forEach(function(k){
      if(partial && partial[k] !== undefined){
        const id = String(partial[k] || '');

        if(id) merged[k] = id;
      }
    });

    try{
      localStorage.setItem(FONTFAM_STORAGE_KEY, JSON.stringify(merged));
    }catch(e){}

    applyFontFamiliesToDocument();

    return merged;
  }

  function resetFontFamilies(){
    try{
      localStorage.removeItem(FONTFAM_STORAGE_KEY);
    }catch(e){}

    applyFontFamiliesToDocument();

    return Object.assign({}, FONTFAM_DEFAULTS);
  }

  function saveUploadedFontsToStorage(){
    /* No-op — font files are persisted in IndexedDB. Kept for API compatibility. */
  }

  async function addUploadedFont(file){
    if(!file) throw new Error('No file selected.');

    const name = String(file.name || '').toLowerCase();

    if(!/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/i.test(name)){
      throw new Error('Unsupported file type. Use TTF, OTF, WOFF or WOFF2.');
    }

    if(file.size > 20 * 1024 * 1024){
      throw new Error('Font file too large (max 20 MB).');
    }

    const buffer = await file.arrayBuffer();

    if(!buffer || !buffer.byteLength){
      throw new Error('Could not read font file.');
    }

    const baseName = file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[^A-Za-z0-9 _-]+/g, '')
      .trim() || 'CustomFont';

    const id = 'custom_' + Date.now().toString(36) +
      '_' + Math.random().toString(36).slice(2, 7);

    const family = 'PKCustom_' + id;

    const blob = new Blob([buffer], {
      type: file.type || 'font/ttf'
    });

    try{
      await dbPutFont({
        id: id,
        family: family,
        label: baseName,
        blob: blob,
        createdAt: Date.now()
      });
    }catch(e){
      throw new Error(
        'Could not save font: ' + (e && e.message ? e.message : 'storage error')
      );
    }

    let url;

    try{
      url = URL.createObjectURL(blob);
    }catch(e){
      throw new Error('Could not create font URL.');
    }

    const entry = {
      id: id,
      family: family,
      label: baseName,
      url: url,
      blob: blob
    };

    uploadedFonts.push(entry);
    registerUploadedFontFace(entry);

    try{
      if(document.fonts && typeof document.fonts.load === 'function'){
        await document.fonts.load('12px "' + family + '"');
      }
    }catch(e){}

    return entry;
  }

  function removeUploadedFont(id){
    revokeFontObjectUrl(id);

    uploadedFonts = uploadedFonts.filter(function(f){
      return f.id !== id;
    });

    const styleEl = document.getElementById('pk-uploaded-font-' + id);

    if(styleEl && styleEl.parentNode){
      styleEl.parentNode.removeChild(styleEl);
    }

    dbDeleteFont(id).catch(function(){});
  }


  /* ================================================================
     PDF CSS — ORIGINAL LAYOUT PRESERVED
     ================================================================ */

  const PDF_CSS = `
  @font-face {
    font-family: "Jyotirupa";
    src: url("${JYOTIRUPA_FONT_URL}") format("truetype");
    font-style: normal;
    font-weight: 400;
    font-display: block;
  }

  .pk-pdf-root {
    --pk-fs-question: 11pt;
    --pk-fs-option: 9.5pt;
    --pk-fs-answer: 9pt;
    --pk-fs-header: 8pt;
    --pk-fs-footer: 7pt;
    --pk-color-question: #111111;
    --pk-color-option: #111111;
    --pk-color-answer: #111111;
    --pk-color-header: #111111;
    --pk-color-footer: #666666;
    --pk-color-qnumber: #111111;
    --pk-color-optlabel: #111111;
    --pk-ff-question: "Times New Roman", Times, serif;
    --pk-ff-option: "Times New Roman", Times, serif;
    --pk-ff-answer: "Times New Roman", Times, serif;
    --pk-ff-header: Arial, sans-serif;
    --pk-ff-footer: Arial, sans-serif;
    position: fixed;
    left: -10000px;
    top: 0;
    z-index: -1;
    pointer-events: none;
  }
  .pk-pdf-root, .pk-pdf-root * { box-sizing: border-box; }

  .pk-pdf-root.pk-pdf-preview {
    position: absolute;
    left: 0;
    top: 0;
    z-index: auto;
    pointer-events: auto;
    background: #fff;
    transform-origin: top left;
  }

  .pk-pdf-root .sheet {
    width: 210mm;
    height: 297mm;
    padding: 10mm 11mm 8mm;
    background: #fff;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    margin: 0;
    box-shadow: none;
    font-family: Arial, sans-serif;
    color: #111;
  }

  .pk-pdf-root .page-header {
    flex: 0 0 14mm;
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr) max-content 10mm;
    align-items: center;
    gap: 3mm;
    border-bottom: 0.3mm solid #777;
    padding-bottom: 3mm;
    white-space: nowrap;
  }

  .pk-pdf-root .header-brand {
    font-size: var(--pk-fs-header);
    font-family: var(--pk-ff-header);
    font-weight: 700;
    color: var(--pk-color-header);
    letter-spacing: -0.2px;
    line-height: 1;
  }

  .pk-pdf-root .header-brand .in {
    color: #999;
  }

  .pk-pdf-root .header-subject {
    font-size: var(--pk-fs-header);
    font-family: var(--pk-ff-header);
    font-weight: 600;
    color: var(--pk-color-header);
    padding-left: 4mm;
    border-left: 0.2mm solid #d5d5d5;
    text-align: center;
    line-height: 1;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pk-pdf-root .header-id {
    font-size: var(--pk-fs-header);
    font-family: var(--pk-ff-header);
    font-weight: 600;
    color: var(--pk-color-header);
    padding-left: 4mm;
    border-left: 0.2mm solid #d5d5d5;
    line-height: 1;
  }

  .pk-pdf-root .header-qr {
    width: 10mm;
    height: 10mm;
    display: block;
    object-fit: contain;
    flex-shrink: 0;
  }

  .pk-pdf-root .question-grid {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-rows: repeat(5, minmax(0, 1fr));
  }

  .pk-pdf-root .question-pair {
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    border-bottom: 0.25mm solid #d0d0d0;
    break-inside: avoid;
  }

  .pk-pdf-root .question-pair:last-child {
    border-bottom: none;
  }

  .pk-pdf-root .language-card {
    min-width: 0;
    min-height: 0;
    padding: 4mm;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .pk-pdf-root .language-card.english {
    border-right: 0.3mm solid #bcbcbc;
    font-family: var(--pk-ff-question);
  }

  .pk-pdf-root .question-pair.single-lang .language-card {
    border-right: none;
  }

  .pk-pdf-root .question-pair.single-lang .language-card:first-child {
    border-right: 0.3mm solid #bcbcbc;
  }

  .pk-pdf-root .header-id.empty {
    padding-left: 0;
    border-left: 0;
  }

  .pk-pdf-root .language-card.assamese {
    font-family: "Jyotirupa", sans-serif;
    font-synthesis: weight;
  }

  .pk-pdf-root .question {
    font-size: var(--pk-fs-question);
    font-family: var(--pk-ff-question);
    font-weight: 700;
    line-height: 1.35;
    margin: 0 0 2mm;
    color: var(--pk-color-question);
    text-align: justify;
    text-justify: inter-word;
  }

  .pk-pdf-root .language-card.assamese .question {
    font-size: var(--pk-fs-question);
    font-weight: 600;
  }

  /* Assamese cards always use Jyotirupa — overrides any custom font */
  .pk-pdf-root .language-card.assamese,
  .pk-pdf-root .language-card.assamese .question,
  .pk-pdf-root .language-card.assamese .options,
  .pk-pdf-root .language-card.assamese .option,
  .pk-pdf-root .language-card.assamese .option-label,
  .pk-pdf-root .language-card.assamese .answer {
    font-family: "Jyotirupa", sans-serif !important;
  }

  .pk-pdf-root .language-card.assamese .option {
    font-weight: 500;
  }

  .pk-pdf-root .language-card.assamese .option-label {
    font-weight: 600;
  }

  .pk-pdf-root .language-card.assamese .answer {
    font-weight: 600;
  }

  .pk-pdf-root .question-number {
    font-weight: 700;
    color: var(--pk-color-qnumber);
    white-space: nowrap;
  }

  .pk-pdf-root .options {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 2.5mm;
    row-gap: 1.5mm;
    font-size: var(--pk-fs-option);
    font-family: var(--pk-ff-option);
    color: var(--pk-color-option);
    line-height: 1.3;
  }

  .pk-pdf-root .option {
    min-width: 0;
    display: flex;
    align-items: flex-start;
    gap: 1.5mm;
  }

  .pk-pdf-root .option-label {
    flex-shrink: 0;
    font-weight: 700;
    color: var(--pk-color-optlabel);
  }

  .pk-pdf-root .answer {
    margin-top: 1.5mm;
    padding-top: 1.5mm;
    border-top: 0.2mm solid #e1e1e1;
    font-size: var(--pk-fs-answer);
    font-family: var(--pk-ff-answer);
    font-weight: 700;
    color: var(--pk-color-answer);
    line-height: 1.3;
  }

  .pk-pdf-root .page-footer {
    flex: 0 0 8mm;
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    align-items: end;
    border-top: 0.25mm solid #bdbdbd;
    padding-top: 2mm;
    font-size: var(--pk-fs-footer);
    font-family: var(--pk-ff-footer);
    font-weight: 600;
    color: var(--pk-color-footer);
    letter-spacing: 0.25px;
  }

  .pk-pdf-root .footer-brand {
    color: #222;
    text-align: left;
  }

  .pk-pdf-root .footer-subject {
    text-align: center;
  }

  .pk-pdf-root .footer-page {
    text-align: right;
  }
  `;


  /* ================================================================
     GENERAL HELPERS
     ================================================================ */

  function ensurePdfStyles(){
    if(document.getElementById('pk-pdf-styles')) return;

    const style = document.createElement('style');

    style.id = 'pk-pdf-styles';
    style.textContent = PDF_CSS;

    document.head.appendChild(style);
  }

  function escHtml(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      }[c];
    });
  }

  function assameseNumber(n){
    return String(n).replace(/[0-9]/g, function(d){
      return '০১২৩৪৫৬৭৮৯'[Number(d)];
    });
  }

  function getSubjectDisplay(testData){
    const subject = String(testData.subject || '').trim();
    const subtopic = String(testData.subtopic || '').trim();

    return subtopic
      ? subject + ' | ' + subtopic
      : subject;
  }

  function getQRUrl(){
    const paperInput = document.getElementById('paper-qr-url');

    if(paperInput && paperInput.value.trim()){
      return paperInput.value.trim();
    }

    try{
      const stored = localStorage.getItem('pk.qrDefault');

      if(stored && stored.trim()){
        return stored.trim();
      }
    }catch(e){}

    return 'https://chat.whatsapp.com/DLrcA98MrlYKOeZ5DMeN5Z?s=cl&p=a&iam=2';
  }


  /* ================================================================
     BUILD PDF CONTENT
     ================================================================ */

  function buildLanguageCard(q, number, lang){
    const isEn = lang === 'en';

    const card = document.createElement('div');

    card.className = 'language-card ' +
      (isEn ? 'english' : 'assamese');

    const qText = isEn
      ? (q.qEn || '')
      : (q.qAs || '');

    const numText = isEn
      ? 'Q' + number + '.'
      : 'প্ৰশ্ন ' + assameseNumber(number) + '.';

    const optsHtml = q.options.map(function(opt, i){
      const letter = 'ABCD'[i];

      const text = isEn
        ? ((opt && opt.en) || '')
        : ((opt && opt.as) || '');

      return '<div class="option"><b class="option-label">' +
        letter + '.</b><span>' +
        escHtml(text) +
        '</span></div>';
    }).join('');

    let answerHtml = '';

    if(q.answer && 'ABCD'.indexOf(q.answer) >= 0){
      const idx = 'ABCD'.indexOf(q.answer);

      const opt = q.options[idx] || {
        en: '',
        as: ''
      };

      const ansText = isEn
        ? (opt.en || '')
        : (opt.as || '');

      answerHtml = isEn
        ? 'Correct: ' + q.answer + '. ' + escHtml(ansText)
        : 'শুদ্ধ উত্তৰ: ' + q.answer + '. ' + escHtml(ansText);
    }

    card.innerHTML =
      '<div class="question"><span class="question-number">' +
        numText +
      '</span> ' +
        escHtml(qText) +
      '</div>' +
      '<div class="options">' +
        optsHtml +
      '</div>' +
      (answerHtml
        ? '<div class="answer">' + answerHtml + '</div>'
        : '');

    return card;
  }

  function buildQuestionPair(q, number){
    const pair = document.createElement('div');

    pair.className = 'question-pair';

    pair.appendChild(buildLanguageCard(q, number, 'en'));
    pair.appendChild(buildLanguageCard(q, number, 'as'));

    return pair;
  }

  function buildSingleRow(leftQ, leftNum, rightQ, rightNum, lang){
    const pair = document.createElement('div');

    pair.className = 'question-pair single-lang';

    pair.appendChild(buildLanguageCard(leftQ, leftNum, lang));

    if(rightQ){
      pair.appendChild(buildLanguageCard(rightQ, rightNum, lang));
    }else{
      const empty = document.createElement('div');

      empty.className = 'language-card ' +
        (lang === 'en' ? 'english' : 'assamese');

      pair.appendChild(empty);
    }

    return pair;
  }

  function buildSheet(testData, questions, startIndex, pageNum, totalPages, qrUrl, mode){
    mode = (mode === 'en' || mode === 'as') ? mode : 'bi';

    const isBi = mode === 'bi';
    const lang = mode === 'en' ? 'en' : 'as';

    const sheet = document.createElement('section');

    sheet.className = 'sheet';

    const subjectDisplay = getSubjectDisplay(testData);

    const header = document.createElement('header');

    header.className = 'page-header';

    const headerIdHtml = isBi
      ? '<span class="header-id">MT ID: ' +
          escHtml(testData.mtId) +
        '</span>'
      : '<span class="header-id empty"></span>';

    header.innerHTML =
      '<span class="header-brand">Preparekora<span class="in">.in</span></span>' +
      '<span class="header-subject">' +
        escHtml(subjectDisplay) +
      '</span>' +
      headerIdHtml +
      '<img class="header-qr" alt="QR" crossOrigin="anonymous" />';

    const qrImg = header.querySelector('.header-qr');

    qrImg.src =
      'https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=0&data=' +
      encodeURIComponent(qrUrl);

    sheet.appendChild(header);

    const grid = document.createElement('main');

    grid.className = 'question-grid';

    if(isBi){
      questions.forEach(function(q, i){
        grid.appendChild(
          buildQuestionPair(q, startIndex + i + 1)
        );
      });
    }else{
      for(let i = 0; i < questions.length; i += 2){
        grid.appendChild(
          buildSingleRow(
            questions[i],
            startIndex + i + 1,
            questions[i + 1] || null,
            startIndex + i + 2,
            lang
          )
        );
      }
    }

    sheet.appendChild(grid);

    const footer = document.createElement('footer');

    footer.className = 'page-footer';

    footer.innerHTML =
      '<span class="footer-brand">PREPAREKORA.IN</span>' +
      '<span class="footer-subject"></span>' +
      '<span class="footer-page">' +
        String(pageNum).padStart(2, '0') +
        ' / ' +
        String(totalPages).padStart(2, '0') +
      '</span>';

    sheet.appendChild(footer);

    return sheet;
  }


  /* ================================================================
     JYOTIRUPA FONT LOADING
     ================================================================ */

  async function waitForFonts(fontSet){
    const fonts = fontSet || document.fonts;

    if(!fonts || typeof fonts.load !== 'function'){
      throw new Error('Custom font loading is not supported.');
    }

    const sample = 'অসমীয়া ভাষাৰ আখৰ ৰ ৱ';

    const loadedFaces = await fonts.load(
      '400 12px "Jyotirupa"',
      sample
    );

    await fonts.ready;

    const found = loadedFaces.some(function(face){
      return String(face.family).replace(/["']/g, '') === 'Jyotirupa';
    });

    if(!found || !fonts.check('400 12px "Jyotirupa"', sample)){
      throw new Error(
        'Jyotirupa font failed to load. Check fonts/Jyotirupa.ttf.'
      );
    }
  }

  function waitForImages(root){
    const imgs = Array.prototype.slice.call(
      root.querySelectorAll('img')
    );

    return Promise.all(imgs.map(function(img){
      return new Promise(function(resolve){
        if(img.complete && img.naturalWidth > 0){
          return resolve();
        }

        img.onload = function(){
          resolve();
        };

        img.onerror = function(){
          img.style.visibility = 'hidden';
          resolve();
        };

        setTimeout(resolve, 8000);
      });
    }));
  }


  /* ================================================================
     NORMAL PRINT PDF
     ================================================================ */

  async function generatePDF(testData, onProgress){
    ensurePdfStyles();

    const mode = testData.mode || 'bi';
    const isBi = mode === 'bi';

    const perPage = isBi ? 5 : 10;
    const total = testData.questions.length;
    const totalPages = Math.ceil(total / perPage);
    const qrUrl = getQRUrl();

    const sheetsHtml = [];

    for(let p = 0; p < totalPages; p++){
      const slice = testData.questions.slice(
        p * perPage,
        (p + 1) * perPage
      );

      const sheet = buildSheet(
        testData,
        slice,
        p * perPage,
        p + 1,
        totalPages,
        qrUrl,
        mode
      );

      sheetsHtml.push(sheet.outerHTML);
    }

    if(typeof onProgress === 'function'){
      onProgress('preparing');
    }

    const iframe = document.createElement('iframe');

    iframe.setAttribute('aria-hidden', 'true');

    iframe.style.cssText =
      'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;pointer-events:none;';

    document.body.appendChild(iframe);

    const idoc =
      iframe.contentDocument ||
      iframe.contentWindow.document;

    idoc.open();

    idoc.write(
      '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
      '<title>' +
        escHtml(testData.title || 'MCQ Paper') +
      '</title>' +
      '<style>' +
        '@page { size: A4 portrait; margin: 0; }' +
        'html, body { margin: 0; padding: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }' +
        PDF_CSS +
        '.pk-pdf-root { position: static !important; left: auto !important; top: auto !important; z-index: auto !important; pointer-events: auto !important; }' +
        '.pk-pdf-root .sheet { page-break-after: always; break-after: page; box-shadow: none; }' +
        '.pk-pdf-root .sheet:last-child { page-break-after: auto; break-after: auto; }' +
      '</style></head><body><div class="pk-pdf-root">' +
        sheetsHtml.join('') +
      '</div></body></html>'
    );

    idoc.close();

    applyFontSizesToRoot(idoc.documentElement);
    applyColorsToRoot(idoc.documentElement);
    applyFontFamiliesToRoot(idoc.documentElement);

    const pkRootsInIframe = idoc.querySelectorAll('.pk-pdf-root');

    for(let ri = 0; ri < pkRootsInIframe.length; ri++){
      applyFontSizesToRoot(pkRootsInIframe[ri]);
      applyColorsToRoot(pkRootsInIframe[ri]);
      applyFontFamiliesToRoot(pkRootsInIframe[ri]);
    }

    await waitForFonts(idoc.fonts);

    const imgs = Array.prototype.slice.call(
      idoc.querySelectorAll('img')
    );

    await Promise.all(imgs.map(function(img){
      return new Promise(function(resolve){
        if(img.complete && img.naturalWidth > 0){
          return resolve();
        }

        img.onload = resolve;

        img.onerror = function(){
          img.style.visibility = 'hidden';
          resolve();
        };

        setTimeout(resolve, 6000);
      });
    }));

    await new Promise(function(resolve){
      setTimeout(resolve, 250);
    });

    const iframeWin = idoc.defaultView || iframe.contentWindow;

    for(let fi = 0; fi < pkRootsInIframe.length; fi++){
      fitOptionsToSingleLine(pkRootsInIframe[fi], iframeWin);
    }

    if(typeof onProgress === 'function'){
      onProgress('printing');
    }
    }

    try{
      iframe.contentWindow.focus();
    }catch(e){}

    iframe.contentWindow.print();

    const cleanup = function(){
      if(iframe.parentNode){
        iframe.parentNode.removeChild(iframe);
      }
    };

    try{
      iframe.contentWindow.addEventListener('afterprint', cleanup);
    }catch(e){}

    setTimeout(cleanup, 90000);
  }


  /* ================================================================
     RASTER PDF
     ================================================================ */

  async function generateRasterPDF(testData, onProgress){
    if(typeof global.html2canvas !== 'function'){
      throw new Error(
        'Rendering library not loaded. Refresh page.'
      );
    }

    if(!global.jspdf || !global.jspdf.jsPDF){
      throw new Error(
        'PDF library not loaded. Refresh page.'
      );
    }

    ensurePdfStyles();

    const mode = testData.mode || 'bi';
    const isBi = mode === 'bi';

    const perPage = isBi ? 5 : 10;
    const total = testData.questions.length;
    const totalPages = Math.ceil(total / perPage);
    const qrUrl = getQRUrl();

    const root = document.createElement('div');

    root.className = 'pk-pdf-root';

    for(let p = 0; p < totalPages; p++){
      const slice = testData.questions.slice(
        p * perPage,
        (p + 1) * perPage
      );

      root.appendChild(
        buildSheet(
          testData,
          slice,
          p * perPage,
          p + 1,
          totalPages,
          qrUrl,
          mode
        )
      );
    }

    document.body.appendChild(root);

    applyFontSizesToRoot(root);
    applyColorsToRoot(root);
    applyFontFamiliesToRoot(root);

    try{
      await waitForFonts();
      await waitForImages(root);

      await new Promise(function(resolve){
        setTimeout(resolve, 80);
      });

      fitOptionsToSingleLine(root);

      const doc = new global.jspdf.jsPDF({
        unit: 'mm',
        format: 'a4',
        orientation: 'portrait'
      });

      doc.setProperties({
        title: testData.title || 'MCQ Paper',
        subject: getSubjectDisplay(testData),
        author: 'PrepareKora.in',
        creator: 'PrepareKora Studio'
      });

      const sheets = root.querySelectorAll('.sheet');

      for(let i = 0; i < sheets.length; i++){
        if(typeof onProgress === 'function'){
          onProgress(i + 1, sheets.length);
        }

        const canvas = await global.html2canvas(sheets[i], {
          scale: 3,
          backgroundColor: '#ffffff',
          useCORS: true,
          allowTaint: false,
          logging: false,
          windowWidth: sheets[i].offsetWidth,
          windowHeight: sheets[i].offsetHeight
        });

        const imgData = canvas.toDataURL('image/png');

        if(i > 0){
          doc.addPage();
        }

        doc.addImage(imgData, 'PNG', 0, 0, 210, 297);
      }

      return doc.output('blob');

    } finally {
      if(root.parentNode){
        root.parentNode.removeChild(root);
      }
    }
  }


  /* ================================================================
     DOWNLOAD HELPERS
     ================================================================ */

  function slugify(s){
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'paper';
  }

  function filenameFor(testData){
    const id = String(testData.mtId || 'MT')
      .replace(/[^a-z0-9]+/gi, '-');

    return 'PrepareKora_' + id + '_' +
      slugify(testData.title) + '.pdf';
  }

  function downloadBlob(blob, filename){
    const a = document.createElement('a');

    a.href = URL.createObjectURL(blob);
    a.download = filename;

    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(function(){
      URL.revokeObjectURL(a.href);
    }, 2000);
  }


  /* ================================================================
     MAIN FORM
     ================================================================ */

  function wire(){
    const subjectSel = document.getElementById('paper-subject');
    const subtopicSel = document.getElementById('paper-subtopic');

    const customWrap = document.getElementById('paper-custom-wrap');
    const customInput = document.getElementById('paper-custom-subject');

    const titleInput = document.getElementById('paper-title');
    const examTypeInput = document.getElementById('paper-exam-type');
    const examNameInput = document.getElementById('paper-exam-name');

    const inputEl = document.getElementById('paper-input');
    const moduleSel = document.getElementById('paper-module');
    const inputHint = document.getElementById('paper-input-hint');

    const createBtn = document.getElementById('paper-create');
    const msgEl = document.getElementById('paper-msg');
    const summaryEl = document.getElementById('paper-summary');

    const openPdfBtn = document.getElementById('paper-open-pdf');
    const rasterBtn = document.getElementById('paper-download-raster');

    const sumMtId = document.getElementById('sum-mtid');
    const sumSubject = document.getElementById('sum-subject');
    const sumTitle = document.getElementById('sum-title');
    const sumCount = document.getElementById('sum-count');

    const previewEl = document.getElementById('paper-id-preview');
    const nextIdEl = document.getElementById('paper-next-id');
    const issuedEl = document.getElementById('paper-issued-count');

    const qrInput = document.getElementById('paper-qr-url');

    if(!createBtn) return;


    /* ================= FONT SIZE SETTINGS ================= */

    function initFontSettings(){
      const inputs = {
        question: document.getElementById('pdf-fs-question'),
        option: document.getElementById('pdf-fs-option'),
        answer: document.getElementById('pdf-fs-answer'),
        header: document.getElementById('pdf-fs-header'),
        footer: document.getElementById('pdf-fs-footer')
      };

      const resetBtn = document.getElementById('pdf-fs-reset');
      const msg = document.getElementById('pdf-fs-message');

      const current = getFontSizes();

      Object.keys(inputs).forEach(function(k){
        if(inputs[k]){
          inputs[k].value = current[k];
        }
      });

      Object.keys(inputs).forEach(function(k){
        const input = inputs[k];

        if(!input) return;

        input.addEventListener('input', function(){
          const v = Number(input.value);

          if(!Number.isFinite(v) || v <= 0) return;

          const partial = {};
          partial[k] = v;

          setFontSizes(partial);
          applyFontSizesToAllPdfRoots();

          const pr = document.getElementById('paper-preview-root');
          if(pr) fitOptionsToSingleLine(pr);
        });
      });

          if(resetBtn){
            resetBtn.addEventListener('click', function(){
              const d = resetFontSizes();

              Object.keys(inputs).forEach(function(k){
                if(inputs[k]){
                  inputs[k].value = d[k];
                }
              });

              applyFontSizesToAllPdfRoots();

              const prReset = document.getElementById('paper-preview-root');
              if(prReset) fitOptionsToSingleLine(prReset);

              if(msg){
                msg.textContent = 'Reset to defaults.';
            msg.classList.add('success');

            setTimeout(function(){
              msg.textContent = '';
              msg.classList.remove('success');
            }, 2000);
          }
        });
      }
    }

    initFontSettings();


    /* ================= COLOUR SETTINGS ================= */

    function initColorSettings(){
      const map = {
        question: 'pdf-color-question',
        option: 'pdf-color-option',
        answer: 'pdf-color-answer',
        header: 'pdf-color-header',
        footer: 'pdf-color-footer',
        qnumber: 'pdf-color-qnumber',
        optlabel: 'pdf-color-optlabel'
      };

      const resetBtn = document.getElementById('pdf-color-reset');
      const msg = document.getElementById('pdf-color-message');

      const current = getTextColors();

      Object.keys(map).forEach(function(k){
        const input = document.getElementById(map[k]);

        if(input) input.value = current[k];
      });

      Object.keys(map).forEach(function(k){
        const input = document.getElementById(map[k]);

        if(!input) return;

        input.addEventListener('input', function(){
          const partial = {};
          partial[k] = input.value;

          setTextColors(partial);
        });
      });

      if(resetBtn){
        resetBtn.addEventListener('click', function(){
          const d = resetTextColors();

          Object.keys(map).forEach(function(k){
            const input = document.getElementById(map[k]);

            if(input) input.value = d[k];
          });

          if(msg){
            msg.textContent = 'Colours reset to defaults.';
            msg.classList.add('success');

            setTimeout(function(){
              msg.textContent = '';
              msg.classList.remove('success');
            }, 2000);
          }
        });
      }
    }

    initColorSettings();


    /* ================= FONT FAMILY SETTINGS ================= */

    function initFontFamilySettings(){
      const selectMap = {
        question: 'pdf-font-question',
        option: 'pdf-font-option',
        answer: 'pdf-font-answer',
        header: 'pdf-font-header',
        footer: 'pdf-font-footer'
      };

      function rebuildSelects(){
        let options = [];

        try{
          options = getAllFontOptions();
        }catch(e){
          console.warn('[PKMCQ] Could not list fonts:', e);
        }

        if(!options || !options.length){
          options = BUILTIN_FONTS.map(function(f){
            return { id: f.id, label: f.label, custom: false };
          });
        }

        Object.keys(selectMap).forEach(function(k){
          const sel = document.getElementById(selectMap[k]);

          if(!sel) return;

          const previous = sel.value || getFontFamilies()[k];

          sel.replaceChildren();

          options.forEach(function(opt){
            const o = document.createElement('option');
            o.value = opt.id;
            o.textContent = opt.label;
            sel.appendChild(o);
          });

          const keep = options.some(function(o){ return o.id === previous; })
            ? previous
            : FONTFAM_DEFAULTS[k];

          sel.value = keep;
        });
      }

      function renderUploadedList(){
        const list = document.getElementById('pdf-uploaded-list');
        const count = document.getElementById('pdf-uploaded-count');

        if(count) count.textContent = String(uploadedFonts.length);

        if(!list) return;

        list.replaceChildren();

        if(!uploadedFonts.length){
          const p = document.createElement('p');
          p.className = 'empty-state';
          p.textContent = 'No custom fonts uploaded.';
          list.appendChild(p);
          return;
        }

        uploadedFonts.forEach(function(font){
          const item = document.createElement('div');
          item.className = 'manager-item';

          const main = document.createElement('div');
          main.className = 'manager-item-main';

          const name = document.createElement('span');
          name.className = 'manager-item-name';
          name.textContent = font.label;
          name.style.fontFamily = '"' + font.family + '", sans-serif';

          const actions = document.createElement('div');
          actions.className = 'manager-item-actions';

          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'delete-action';
          del.textContent = 'Delete';
          del.dataset.fontId = font.id;

          actions.appendChild(del);
          main.appendChild(name);
          main.appendChild(actions);
          item.appendChild(main);
          list.appendChild(item);
        });
      }

      /* Populate immediately from built-ins so the UI is never empty */
      rebuildSelects();

      const fam = getFontFamilies();

      Object.keys(selectMap).forEach(function(k){
        const sel = document.getElementById(selectMap[k]);

        if(sel) sel.value = fam[k];
      });

      renderUploadedList();

      /* Then async-load uploaded fonts from IndexedDB */
      loadUploadedFontsFromStorage().then(function(){
        rebuildSelects();

        Object.keys(selectMap).forEach(function(k){
          const sel = document.getElementById(selectMap[k]);

          if(sel) sel.value = getFontFamilies()[k];
        });

        renderUploadedList();
      }).catch(function(err){
        console.warn('[PKMCQ] Font load failed:', err);
      });

      Object.keys(selectMap).forEach(function(k){
        const sel = document.getElementById(selectMap[k]);

        if(!sel) return;

        sel.addEventListener('change', function(){
          const partial = {};
          partial[k] = sel.value;

          setFontFamilies(partial);

          const prFam = document.getElementById('paper-preview-root');
          if(prFam) fitOptionsToSingleLine(prFam);
        });
      });

      const resetBtn = document.getElementById('pdf-fontfamily-reset');
      const msg = document.getElementById('pdf-fontfamily-message');

      if(resetBtn){
        resetBtn.addEventListener('click', function(){
          resetFontFamilies();

          const d = getFontFamilies();

          Object.keys(selectMap).forEach(function(k){
            const sel = document.getElementById(selectMap[k]);

            if(sel) sel.value = d[k];
          });

          const prFamReset = document.getElementById('paper-preview-root');
          if(prFamReset) fitOptionsToSingleLine(prFamReset);

          if(msg){
            msg.textContent = 'Fonts reset to defaults.';
            msg.classList.add('success');

            setTimeout(function(){
              msg.textContent = '';
              msg.classList.remove('success');
            }, 2000);
          }
        });
      }

      const uploadBtn = document.getElementById('pdf-font-upload-btn');
      const uploadInput = document.getElementById('pdf-font-upload-input');

      if(uploadBtn && uploadInput){
        uploadBtn.addEventListener('click', function(){
          uploadInput.click();
        });

        uploadInput.addEventListener('change', async function(){
          const file = uploadInput.files && uploadInput.files[0];

          if(!file) return;

          uploadInput.value = '';

          try{
            const entry = await addUploadedFont(file);

            rebuildSelects();
            renderUploadedList();

            Object.keys(selectMap).forEach(function(k){
              const sel = document.getElementById(selectMap[k]);

              if(sel) sel.value = getFontFamilies()[k];
            });

            if(msg){
              msg.textContent = 'Font "' + entry.label + '" added.';
              msg.classList.add('success');
            }
          }catch(err){
            if(msg){
              msg.textContent = err.message || 'Font upload failed.';
              msg.classList.remove('success');
            }
          }
        });
      }

      const list = document.getElementById('pdf-uploaded-list');

      if(list){
        list.addEventListener('click', function(event){
          const btn = event.target.closest('button[data-font-id]');

          if(!btn) return;

          removeUploadedFont(btn.dataset.fontId);

          rebuildSelects();
          renderUploadedList();

          if(msg){
            msg.textContent = 'Font removed.';
            msg.classList.add('success');
          }
        });
      }
    }

    initFontFamilySettings();


    /* ================= LIVE PDF PREVIEW ================= */

    function getPreviewMode(){
      return moduleSel ? moduleSel.value : 'bi';
    }

    function applyPreviewScale(){
      const canvas = document.getElementById('paper-preview-canvas');
      const root = document.getElementById('paper-preview-root');

      if(!canvas || !root) return;

      const sheet = root.querySelector('.sheet');

      if(!sheet) return;

      const frameW = canvas.parentElement.clientWidth;

      if(!frameW) return;

      const sheetW = sheet.offsetWidth || 793.7;
      const sheetH = sheet.offsetHeight || 1122.5;
      const scale = Math.max(0.1, frameW / sheetW);

      root.style.transform = 'scale(' + scale + ')';
      canvas.style.height = (sheetH * scale) + 'px';
    }

    function renderPreview(){
      const frame = document.getElementById('paper-preview-frame');
      const root = document.getElementById('paper-preview-root');
      const hint = document.getElementById('paper-preview-hint');
      const status = document.getElementById('paper-preview-status');

      if(!frame || !root || !hint) return;

      const mode = getPreviewMode();
      const parsed = parseMCQs(inputEl ? inputEl.value : '', mode);

      if(!parsed.questions || parsed.questions.length === 0){
        frame.hidden = true;
        hint.hidden = false;
        hint.textContent = 'Paste questions above to see a preview.';

        if(status){
          status.textContent = 'Page 1';
        }

        return;
      }

      frame.hidden = false;
      hint.hidden = true;

      let subject = subjectSel ? subjectSel.value : '';

      if(subject === 'Custom'){
        subject = customInput ? customInput.value.trim() : '';
      }

      if(!subject){
        subject = 'Preview';
      }

      const subtopic = subtopicSel ? subtopicSel.value.trim() : '';

      const mtId = (global.PKState && typeof global.PKState.peekMTId === 'function')
        ? global.PKState.peekMTId(subject)
        : 'MT-PREVIEW';

      const testData = {
        mtId: mtId,
        subject: subject,
        subtopic: subtopic,
        title: 'Preview',
        mode: mode
      };

      const perPage = mode === 'bi' ? 5 : 10;
      const slice = parsed.questions.slice(0, perPage);
      const totalPages = Math.max(1, Math.ceil(parsed.questions.length / perPage));

      root.replaceChildren();
      root.appendChild(
        buildSheet(testData, slice, 0, 1, totalPages, getQRUrl(), mode)
      );

      applyFontSizesToRoot(root);
      fitOptionsToSingleLine(root);

      if(status){
        status.textContent =
          'Page 1 of ' + totalPages +
          ' · ' + parsed.questions.length +
          (parsed.questions.length === 1 ? ' question' : ' questions');
      }

      applyPreviewScale();
    }

    function initPreview(){
      if(!inputEl) return;

      let debounceTimer = null;

      function schedulePreview(){
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(renderPreview, 250);
      }

      inputEl.addEventListener('input', schedulePreview);

      if(moduleSel){
        moduleSel.addEventListener('change', renderPreview);
      }

      if(subjectSel){
        subjectSel.addEventListener('change', renderPreview);
      }

      if(subtopicSel){
        subtopicSel.addEventListener('change', renderPreview);
      }

      if(customInput){
        customInput.addEventListener('input', schedulePreview);
      }

      let resizeTimer = null;

      global.addEventListener('resize', function(){
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(applyPreviewScale, 150);
      });

      renderPreview();
    }

    initPreview();


    /* ================= MODULE SELECTOR ================= */

    const MODULE_HINTS = {
      bi: 'English + Assamese',
      en: 'English',
      as: 'Assamese'
    };

    const MODULE_PLACEHOLDERS = {
      bi: 'Paste your bilingual MCQ questions here...',
      en: 'Paste your English-only MCQ questions here...',
      as: 'Paste your Assamese-only MCQ questions here...'
    };

    function getModuleMode(){
      return moduleSel ? moduleSel.value : 'bi';
    }

    function updateModuleUI(){
      const mode = getModuleMode();

      if(inputHint){
        inputHint.textContent = MODULE_HINTS[mode] || MODULE_HINTS.bi;
      }

      if(inputEl){
        inputEl.placeholder = MODULE_PLACEHOLDERS[mode] ||
          MODULE_PLACEHOLDERS.bi;
      }
    }

    if(moduleSel){
      moduleSel.addEventListener('change', updateModuleUI);
    }

    updateModuleUI();


    /* ================= QR URL ================= */

    if(qrInput){
      try{
        const storedQR = localStorage.getItem('pk.qrDefault');

        if(storedQR){
          qrInput.value = storedQR;
        }
      }catch(e){}

      qrInput.addEventListener('input', function(){
        try{
          localStorage.setItem('pk.qrDefault', qrInput.value);
        }catch(e){}
      });
    }


    /* ================= MT ID PREVIEW ================= */

    function updateIdPreview(){
      if(!previewEl) return;

      let subject = subjectSel.value;

      if(subject === 'Custom'){
        subject = customInput.value.trim();
      }

      if(!subject){
        previewEl.hidden = true;
        return;
      }

      previewEl.hidden = false;

      nextIdEl.textContent = PKState.peekMTId(subject);

      const issued = PKState.getSerial(subject);

      issuedEl.textContent = issued + ' issued';
    }


    /* ================= SUBJECT CHANGE ================= */

    function updateCustomSubjectVisibility(){
      const isCustom = subjectSel.value === 'Custom';

      customWrap.hidden = !isCustom;
      customInput.required = isCustom;

      if(isCustom){
        customInput.focus();

        if(subtopicSel){
          subtopicSel.value = '';
          subtopicSel.disabled = true;
        }
      }

      updateIdPreview();
    }

    subjectSel.addEventListener(
      'change',
      updateCustomSubjectVisibility
    );

    customInput.addEventListener(
      'input',
      updateIdPreview
    );

    updateCustomSubjectVisibility();


    /* ================= STATUS MESSAGE ================= */

    function setMsg(text, ok){
      msgEl.className = 'message' + (ok ? ' success' : '');
      msgEl.textContent = text || '';
    }


    /* ================= SUMMARY ================= */

    function renderSummary(data){
      const issued = PKState.getSerial(data.subject);

      sumMtId.textContent =
        data.mtId + (issued > 0 ? ' · ' + issued + ' issued' : '');

      sumSubject.textContent = getSubjectDisplay(data);

      sumTitle.textContent = data.title;

      sumCount.textContent =
        data.totalQuestions +
        (data.totalQuestions === 1 ? ' question' : ' questions');

      summaryEl.hidden = false;
    }


    /* ================= LOAD SAVED TEST ================= */

    const saved = PKState.get();

    if(saved && saved.questions && saved.questions.length){
      renderSummary(saved);
    }


    /* ============================================================
       CREATE PDF
       ============================================================ */

    createBtn.addEventListener('click', async function(){
      setMsg('');

      let subject = subjectSel.value;

      if(subject === 'Custom'){
        subject = customInput.value.trim();

        if(!subject){
          setMsg('Enter a custom subject name.');
          customInput.focus();
          return;
        }
      }

      if(!subject){
        setMsg('Please select a subject.');
        subjectSel.focus();
        return;
      }

      const subtopic = subtopicSel
        ? subtopicSel.value.trim()
        : '';

      const mode = getModuleMode();
      const parsed = parseMCQs(inputEl.value, mode);

      if(parsed.questions.length === 0){
        setMsg(
          'No valid questions found. Each question must start with "Q:" and have at least 2 options.'
        );
        return;
      }

      for(let i = 0; i < parsed.questions.length; i++){
        const filled = parsed.questions[i].options.filter(function(o){
          return o && (o.en || o.as);
        }).length;

        if(filled < 2){
          setMsg(
            'Question ' + (i + 1) + ' needs at least 2 options.'
          );
          return;
        }
      }

      createBtn.disabled = true;

      const label = createBtn.textContent;

      createBtn.textContent = 'Preparing…';

      try{
        const peekedId = PKState.peekMTId(subject);

        const draft = PKState.buildTestData({
          mtId: peekedId,
          subject: subject,
          subtopic: subtopic,
          title: titleInput.value.trim() || parsed.title || '',
          examType: examTypeInput ? examTypeInput.value.trim() : '',
          examName: examNameInput ? examNameInput.value.trim() : '',
          qrUrl: getQRUrl(),
          mode: mode,
          questions: parsed.questions
        });

        const consumedId = PKState.consumeMTId(subject);

        draft.mtId = consumedId;

        PKState.save(draft);

        renderSummary(draft);
        updateIdPreview();

        await generatePDF(draft, function(stage){
          if(stage === 'preparing'){
            createBtn.textContent = 'Preparing…';
          } else if(stage === 'printing'){
            createBtn.textContent = 'Opening print dialog…';
          }
        });

        setMsg(
          'Choose "Save as PDF" in the print dialog · ' +
          draft.mtId + ' · ' +
          draft.totalQuestions + ' questions',
          true
        );

        summaryEl.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest'
        });

        global.dispatchEvent(
          new CustomEvent('pk:papercreated', {
            detail: draft
          })
        );

      }catch(err){
        console.error(err);

        setMsg(
          'PDF generation failed: ' +
          (err && err.message ? err.message : err),
          false
        );

      }finally{
        createBtn.disabled = false;
        createBtn.textContent = label;
      }
    });


    /* ============================================================
       OPEN NORMAL PDF
       ============================================================ */

    openPdfBtn.addEventListener('click', async function(){
      setMsg('');

      const data = PKState.get();

      if(!data || !data.questions || !data.questions.length){
        setMsg('No test data available. Click Create PDF first.');
        return;
      }

      openPdfBtn.disabled = true;

      const label = openPdfBtn.textContent;

      openPdfBtn.textContent = 'Opening…';

      try{
        await generatePDF(data);

        setMsg(
          'Print dialog opened — choose "Save as PDF".',
          true
        );

      }catch(err){
        console.error(err);

        setMsg(
          'Could not open PDF: ' +
          (err && err.message ? err.message : err),
          false
        );

      }finally{
        openPdfBtn.disabled = false;
        openPdfBtn.textContent = label;
      }
    });


    /* ============================================================
       QUICK RASTER PDF
       ============================================================ */

    if(rasterBtn){
      rasterBtn.addEventListener('click', async function(){
        setMsg('');

        const data = PKState.get();

        if(!data || !data.questions || !data.questions.length){
          setMsg('No test data available. Click Create PDF first.');
          return;
        }

        rasterBtn.disabled = true;

        const label = rasterBtn.textContent;

        try{
          const blob = await generateRasterPDF(
            data,
            function(page, total){
              rasterBtn.textContent =
                'Rendering ' + page + '/' + total + '…';
            }
          );

          downloadBlob(blob, filenameFor(data));

          setMsg(
            'Raster PDF downloaded (image-based, not selectable).',
            true
          );

        }catch(err){
          console.error(err);

          setMsg(
            'Raster PDF failed: ' +
            (err && err.message ? err.message : err),
            false
          );

        }finally{
          rasterBtn.disabled = false;
          rasterBtn.textContent = label;
        }
      });
    }

  }


  /* ================================================================
     INITIALIZATION
     ================================================================ */
  applyFontSizesToDocument();
  applyColorsToDocument();
  applyFontFamiliesToDocument();

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }

  global.PKMCQ = {
    splitBi: splitBi,
    parseMCQs: parseMCQs,
    generatePDF: generatePDF,
    generateRasterPDF: generateRasterPDF,
    getFontSizes: getFontSizes,
    setFontSizes: setFontSizes,
    resetFontSizes: resetFontSizes,
    getTextColors: getTextColors,
    setTextColors: setTextColors,
    resetTextColors: resetTextColors,
    getFontFamilies: getFontFamilies,
    setFontFamilies: setFontFamilies,
    resetFontFamilies: resetFontFamilies,
    getUploadedFonts: function(){
      return uploadedFonts.map(function(f){
        return { id: f.id, family: f.family, label: f.label };
      });
    },
    addUploadedFont: addUploadedFont,
    removeUploadedFont: removeUploadedFont,
    renderPreview: function(){
      const btn = document.getElementById('paper-create');
      if(btn) btn.click === btn.click;
      document.dispatchEvent(new Event('pk:rerenderpreview'));
    }
  };

  document.addEventListener('pk:rerenderpreview', function(){
    const ev = new CustomEvent('pk:internalpreviewrefresh');
    global.dispatchEvent(ev);
  });

})(window);
