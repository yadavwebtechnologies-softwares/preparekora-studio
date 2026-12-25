(function (global) {
  'use strict';

  const $ = id => document.getElementById(id);
  const state = { questionType: 'direct', ratio: '4:5', language: 'en' };

  const RATIO_DIMS = {
    '1:1': { w: 1080, h: 1080 },
    '4:5': { w: 1080, h: 1350 },
    '3:4': { w: 1080, h: 1440 },
    '16:9': { w: 1920, h: 1080 },
    '9:16': { w: 1080, h: 1920 }
  };

  const RATIO_ORDER = ['1:1', '4:5', '3:4', '16:9', '9:16'];
  const DEFAULT_CAPACITY = 5;

  function getCapacity(cfg, ratio) {
    const v = cfg?.capacity?.[ratio];
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : DEFAULT_CAPACITY;
  }

  const ASSAMESE_FONTS = ['Jyotirupa', 'Rangmon'];

  // ===== ENGLISH FONT SYSTEM =====

  const ENGLISH_FONT_PRESETS = [
    { id: 'inter', name: 'Default (Inter)', family: "'Inter', system-ui, -apple-system, sans-serif" },
    { id: 'times', name: 'Times New Roman', family: "'Times New Roman', Times, serif" },
    { id: 'roboto-bold', name: 'Roboto Bold', family: "'Roboto', sans-serif" }
  ];

  const CUSTOM_FONTS_KEY = 'pk_custom_fonts_v1';
  const MAX_FONT_FILE_SIZE = 5 * 1024 * 1024;
  const registeredCustomFonts = new Map();

  function loadStoredCustomFonts() {
    if (global.PKStore && typeof global.PKStore.getCustomFonts === 'function') {
      try { return global.PKStore.getCustomFonts() || []; } catch (e) {}
    }
    return [];
  }

    function saveStoredCustomFonts(list) {
    if (global.PKStore && typeof global.PKStore.setCustomFonts === 'function') {
      try { global.PKStore.setCustomFonts(list); return true; } catch (e) {}
    }
    return false;
  }
    try {
      localStorage.setItem(CUSTOM_FONTS_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      console.warn('Failed to save custom fonts:', e);
      return false;
    }
  }

  async function registerCustomFont(record) {
    if (!record || !record.id || !record.dataUrl) return false;
    if (registeredCustomFonts.has(record.id)) return true;

    try {
      const face = new FontFace(record.id, `url(${record.dataUrl})`);
      await face.load();
      document.fonts.add(face);
      registeredCustomFonts.set(record.id, face);
      return true;
    } catch (e) {
      console.warn('Custom font registration failed:', record.name, e);
      return false;
    }
  }

  async function loadAllCustomFonts() {
    const list = loadStoredCustomFonts();
    await Promise.all(list.map(registerCustomFont));
  }

  function getEnglishFont(cfg) {
    const selected = cfg?.typography?.englishFont || 'times';

    const preset = ENGLISH_FONT_PRESETS.find(p => p.id === selected);
    if (preset) return preset;

    if (typeof selected === 'string' && selected.indexOf('custom_') === 0) {
      const list = loadStoredCustomFonts();
      const rec = list.find(f => f.id === selected);
      if (rec) {
        return {
          id: rec.id,
          name: rec.name,
          family: `"${rec.id}", sans-serif`
        };
      }
    }

    return ENGLISH_FONT_PRESETS.find(p => p.id === 'times') || ENGLISH_FONT_PRESETS[0];
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('File read failed'));
      reader.readAsDataURL(file);
    });
  }

  function setFontImportMsg(text, ok) {
    const el = $('fontImportMsg');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'field-msg' + (ok ? ' success' : '');
  }

  async function waitForAllFonts() {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) {}
    }
  }

  let previewRenderToken = 0;

  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ===== ASSAMESE FONT MANAGEMENT =====

  function getAssameseFont(cfg = PKStore.loadCfg()) {
    const selected = cfg?.typography?.assameseFont;
    return ASSAMESE_FONTS.includes(selected) ? selected : 'Jyotirupa';
  }

  async function waitForAssameseFont(fontName) {
    if (!document.fonts || typeof document.fonts.load !== 'function') {
      return false;
    }

    try {
      const sample = 'অসমীয়া ৰ ৱ';
      const faces = await document.fonts.load(`16px "${fontName}"`, sample);
      await document.fonts.ready;

      return faces.length > 0 && document.fonts.check(`16px "${fontName}"`, sample);
    } catch (error) {
      console.warn('Assamese font loading:', error);
      return false;
    }
  }

  // ===== SINGLE-LANGUAGE INPUT PARSERS =====

  function parseDirectBatch(raw) {
    const errors = [];
    const entries = [];

    let current = null;
    let activeField = '';

    function flush() {
      if (current) entries.push(current);
      current = null;
      activeField = '';
    }

    const lines = String(raw || '').split(/\r?\n/);

    lines.forEach(line => {
      const value = line.trim();
      if (!value) return;

      const match = value.match(/^([a-z]+)\s*:\s*(.*)$/i);

      if (match) {
        const label = match[1].toUpperCase();

        if (label === 'Q') {
          if (current) flush();

          current = {};
          current.question = match[2].trim();
          activeField = 'question';
          return;
        }

        if (label === 'ANS' || label === 'ANSWER') {
          if (!current) current = {};

          if (Object.prototype.hasOwnProperty.call(current, 'answer')) {
            errors.push('Duplicate Ans field found.');
            return;
          }

          current.answer = match[2].trim();
          activeField = 'answer';
          return;
        }

        errors.push(`Unexpected field "${match[1]}:" in Direct Answer module.`);
        activeField = '';
        return;
      }

      if (current && activeField) {
        current[activeField] += (current[activeField] ? ' ' : '') + value;
      } else {
        errors.push(`Unrecognised input line: ${value}`);
      }
    });

    flush();

    if (!entries.length) {
      errors.push('Enter at least one Question and Answer pair.');
    }

    if (entries.length > 100) {
      errors.push('Maximum 100 Question and Answer pairs are allowed per submission.');
    }

    const questions = entries.map(entry => ({
      question: entry.question || '',
      answer: entry.answer || ''
    }));

    return { questions, errors };
  }

  function parseMcqInput(raw) {
    const errors = [];
    const fields = {};
    let activeField = '';

    const labels = {
      Q: 'question',
      QUESTION: 'question',
      A: 'optionA',
      B: 'optionB',
      C: 'optionC',
      D: 'optionD',
      CORRECT: 'correct',
      'CORRECT ANSWER': 'correct',
      EXPLANATION: 'explanation'
    };

    const lines = String(raw || '').split(/\r?\n/);

    lines.forEach(line => {
      const value = line.trim();
      if (!value) return;

      const match = value.match(/^([a-z]+(?:\s+[a-z]+)*)\s*:\s*(.*)$/i);

      if (match) {
        const label = match[1].trim().toUpperCase();
        const field = labels[label];

        if (!field) {
          errors.push(`Unknown field "${match[1]}:".`);
          activeField = '';
          return;
        }

        if (Object.prototype.hasOwnProperty.call(fields, field)) {
          errors.push(`Duplicate ${match[1]} field found.`);
          activeField = '';
          return;
        }

        fields[field] = match[2].trim();
        activeField = field;
        return;
      }

      if (activeField) {
        fields[activeField] += (fields[activeField] ? ' ' : '') + value;
      } else {
        errors.push(`Unrecognised input line: ${value}`);
      }
    });

    const options = {};
    ['A', 'B', 'C', 'D'].forEach(letter => {
      options[letter] = fields['option' + letter] || '';
    });

    const correctMatch = String(fields.correct || '')
      .trim()
      .match(/^(?:OPTION\s*)?([A-D])$/i);

    const correct = correctMatch ? correctMatch[1].toUpperCase() : '';

    if (!correct) {
      errors.push('Correct must be A, B, C or D.');
    }

    return {
      question: fields.question || '',
      options,
      correct,
      explanation: fields.explanation || '',
      errors
    };
  }

  // ===== NAVIGATION =====

  function switchTab(name) {
    document.querySelectorAll('.ws-tab').forEach(t =>
      t.classList.toggle('active', t.dataset.tab === name)
    );

    $('createTab').classList.toggle('active', name === 'create');
    $('createTab').hidden = name !== 'create';
    $('settingsTab').hidden = name !== 'settings';
    $('settingsTab').classList.toggle('active', name === 'settings');

    if (name === 'settings') renderSettings();
    if (name === 'create') renderPreview();
  }

  // ===== SUBJECT MANAGEMENT =====

  function loadSubjectDropdown() {
    const cfg = PKStore.loadCfg();
    const sel = $('inpSubject');
    const prev = sel.value;

    sel.innerHTML = '';

    cfg.subjects.forEach(s => {
      const o = document.createElement('option');
      o.value = s.code;
      o.textContent = `${s.name} (${s.code})`;
      sel.appendChild(o);
    });

    if (prev && cfg.subjects.some(s => s.code === prev)) {
      sel.value = prev;
    }
  }

  // ===== READ INPUT =====

  function readForm() {
    const cfg = PKStore.loadCfg();
    const code = $('inpSubject').value;
    const subj = cfg.subjects.find(s => s.code === code);

    const base = {
      type: state.questionType,
      language: state.language,
      subjectCode: code,
      subjectName: subj ? subj.name : '',
      ratio: state.ratio
    };

    if (state.questionType === 'direct') {
      const parsed = parseDirectBatch($('inpDirectBatch').value);
      return {
        ...base,
        questions: parsed.questions,
        parseErrors: parsed.errors
      };
    }

    const parsed = parseMcqInput($('inpMcqStructured').value);
    const { errors, ...questionData } = parsed;

    return {
      ...base,
      ...questionData,
      parseErrors: errors
    };
  }

  // ===== VALIDATION =====

  function validate(d) {
    const errors = [];

    if (!d.subjectCode) errors.push('Select a subject.');
    if (d.parseErrors?.length) errors.push(...d.parseErrors);

    if (d.type === 'direct') {
      if (!d.questions?.length) {
        errors.push('Enter at least one Question and Answer pair.');
      } else {
        d.questions.forEach((q, index) => {
          if (!q.question) errors.push(`Question ${index + 1} is required.`);
          if (!q.answer) errors.push(`Answer ${index + 1} is required.`);
        });
      }
    } else {
      if (!d.question) errors.push('Question is required.');

      ['A', 'B', 'C', 'D'].forEach(letter => {
        if (!d.options?.[letter]) errors.push(`Option ${letter} is required.`);
      });

      if (!d.correct) errors.push('Select the correct answer.');
      if (!d.explanation) errors.push('Explanation is required.');
    }

    return [...new Set(errors)];
  }

  // ===== QUESTION TYPE, LANGUAGE AND RATIO =====

  function setType(t) {
    state.questionType = t;

    document.querySelectorAll('.seg-btn[data-type]').forEach(b =>
      b.classList.toggle('active', b.dataset.type === t)
    );

    $('directFields').hidden = t !== 'direct';
    $('optionsFields').hidden = t !== 'options';

    renderPreview();
  }

  function setLanguage(lang) {
    state.language = (lang === 'as') ? 'as' : 'en';

    document.querySelectorAll('.seg-btn[data-lang]').forEach(b =>
      b.classList.toggle('active', b.dataset.lang === state.language)
    );

    renderPreview();
  }

  function setRatio(r) {
    state.ratio = r;

    document.querySelectorAll('.ratio-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.ratio === r)
    );

    renderPreview();
  }

  // ===== BUILD IMAGE =====

  function buildPosterHTML(d, id) {
    const cfg = PKStore.loadCfg();
    const top = cfg.branding.topBrand || 'preparekora.in';
    const bottom = cfg.branding.bottomBrand || 'preparekora.in';
    const subject = (d.subjectName || 'SUBJECT').toUpperCase();

    const header = `<div class="header">
      <div class="h-brand">${esc(top)}</div>
      <div class="h-subject">${esc(subject)}</div>
      <div class="h-badge">${esc(id)}</div>
    </div>`;

    const pageInfo = d.totalPages && d.totalPages > 1
      ? `${d.pageNum || 1} / ${d.totalPages}`
      : '1 / 1';

    const footer = `<div class="footer">
      <div class="f-left">${esc(bottom)}</div>
      <div class="f-page">${esc(pageInfo)}</div>
      <div class="f-qr"></div>
    </div>`;

    let body;

    if (d.type === 'direct') {
      const questions = Array.isArray(d.questions)
        ? d.questions
        : [{ question: d.question, answer: d.answer }];

      const items = questions.map((q, index) => {
        const separator = index
          ? 'style="border-top:1px solid var(--line);"'
          : '';

        return `<div class="item" ${separator}>
          <div class="row">
            <div class="marker">Q</div>
            <div class="text">${esc(q.question)}</div>
          </div>
          <div class="row">
            <div class="marker marker-ans">Ans</div>
            <div class="ans-text">${esc(q.answer)}</div>
          </div>
        </div>`;
      }).join('');

      body = `<div class="list">${items}</div>`;

    } else {
      const opt = L => `<div class="opt${d.correct === L ? ' correct' : ''}">
        <div class="key">${L}</div>
        <div>${esc(d.options[L])}</div>
      </div>`;

      body = `<div class="list">
        <div class="item">
          <div class="q-row">
            <div class="marker">Q</div>
            <div class="q-text">${esc(d.question)}</div>
          </div>
          <div class="options-grid">
            ${opt('A')}${opt('B')}${opt('C')}${opt('D')}
          </div>
          <div class="explanation">
            <div class="exp-label">Explanation</div>
            <div class="exp-text">${esc(d.explanation)}</div>
          </div>
        </div>
      </div>`;
    }

    const langAttr = d.language === 'as' ? ' data-lang="as"' : ' data-lang="en"';

    return `<div class="poster"${langAttr} data-type="${d.type}" data-ratio="${d.ratio}">
      <div class="poster-inner">
        ${header}${body}${footer}
      </div>
    </div>`;
  }

  // ===== IMAGE DIMENSIONS AND TYPOGRAPHY =====

  function applyDimsAndTypo(p) {
    const c = PKStore.loadCfg();
    const dims = RATIO_DIMS[p.dataset.ratio] || RATIO_DIMS['4:3'];

    p.style.width = dims.w + 'px';
    p.style.height = dims.h + 'px';

    p.style.setProperty('--fs-q', c.typography.questionSize + 'px');
    p.style.setProperty('--fs-a', c.typography.answerSize + 'px');
    p.style.setProperty('--fs-o', c.typography.optionSize + 'px');
    p.style.setProperty('--fs-e', c.typography.explanationSize + 'px');
    p.style.setProperty('--fs-h', c.typography.brandSize + 'px');
    p.style.setProperty('--fs-b', c.typography.subjectSize + 'px');

    p.style.setProperty(
      '--font-as',
      `"${getAssameseFont(c)}", sans-serif`
    );

    const enFont = getEnglishFont(c);
    p.style.setProperty('--font-en', enFont.family);

    const align = (c.typography && c.typography.textAlign) || 'left';
    if (align === 'justify' || align === 'center' || align === 'right') {
      p.setAttribute('data-align', align);
    } else {
      p.removeAttribute('data-align');
    }

    const colors = (c.typography && c.typography.colors) || {};
    const setColor = (varName, val) => {
      if (val) p.style.setProperty(varName, val);
      else p.style.removeProperty(varName);
    };
    setColor('--color-q', colors.question);
    setColor('--color-a', colors.answer);
    setColor('--color-o', colors.option);
    setColor('--color-e', colors.explanation);
    setColor('--color-support', colors.support);

    const border = (c.typography && c.typography.posterBorder) || 'on';
    if (border === 'off') p.setAttribute('data-border', 'off');
    else p.removeAttribute('data-border');

    const bw = (c.typography && Number.isFinite(c.typography.posterBorderWidth))
      ? c.typography.posterBorderWidth
      : 1;
    p.style.setProperty('--poster-border-w', (bw > 0 ? bw : 0) + 'px');

    const qHeadColor = (c.typography && c.typography.qHeadColor) || '#ef4444';
    p.style.setProperty('--q-head-color', qHeadColor);

    const qHeadOpacity = (c.typography && Number.isFinite(c.typography.qHeadOpacity))
      ? c.typography.qHeadOpacity
      : 0.8;
    p.style.setProperty('--q-opacity', String(qHeadOpacity));

    const bc = (c.typography && c.typography.posterBorderColor) || '#d1d6dc';
    p.style.setProperty('--poster-border-color', bc);

    const bm = (c.typography && Number.isFinite(c.typography.posterBorderMargin))
      ? c.typography.posterBorderMargin
      : 8;
    p.style.setProperty('--poster-border-margin', (bm >= 0 ? bm : 0) + 'px');

    const br = (c.typography && Number.isFinite(c.typography.posterBorderRadius))
      ? c.typography.posterBorderRadius
      : 6;
    p.style.setProperty('--poster-radius', (br >= 0 ? br : 0) + 'px');
  }

  // ===== DYNAMIC CONTENT FITTING =====

  function fitPoster(p) {
    const body = p.querySelector('.list');
    if (!body) return true;

    const c = PKStore.loadCfg();

    const base = {
      q: c.typography.questionSize,
      a: c.typography.answerSize,
      o: c.typography.optionSize,
      e: c.typography.explanationSize
    };

    const items = [...body.querySelectorAll('.item')];
    const isDirectBatch = p.dataset.type === 'direct' && items.length > 1;

    let scale = 1;

    function applyScale() {
      p.style.setProperty('--fs-q', (base.q * scale) + 'px');
      p.style.setProperty('--fs-a', (base.a * scale) + 'px');
      p.style.setProperty('--fs-o', (base.o * scale) + 'px');
      p.style.setProperty('--fs-e', (base.e * scale) + 'px');

      if (isDirectBatch) {
        const itemGap = Math.max(7, 16 * scale);
        const listMargin = Math.max(10, 28 * scale);

        body.style.marginTop = listMargin + 'px';
        body.style.marginBottom = listMargin + 'px';

        items.forEach((item, index) => {
          item.style.gap = itemGap + 'px';
          item.style.paddingTop = Math.max(
            6,
            (index === 0 ? 12 : 26) * scale
          ) + 'px';
          item.style.paddingBottom = Math.max(6, 26 * scale) + 'px';
        });
      }
    }

    for (let i = 0; i <= 30; i++) {
      applyScale();

      if (body.scrollHeight <= body.clientHeight + 1) {
        return true;
      }

      scale = Math.max(0.40, scale - 0.02);
    }

    applyScale();
    return body.scrollHeight <= body.clientHeight + 1;
  }

  function scaleViewport(poster, vp) {
    const w = vp.clientWidth;
    const pw = parseInt(poster.style.width) || 1080;
    const s = w / pw;

    poster.style.position = 'absolute';
    poster.style.top = '0';
    poster.style.left = '0';
    poster.style.transformOrigin = 'top left';
    poster.style.transform = `scale(${s})`;

    const dims = RATIO_DIMS[poster.dataset.ratio] || RATIO_DIMS['4:3'];
    vp.style.aspectRatio = `${dims.w} / ${dims.h}`;
  }

  // ===== QR CODE =====

  function renderQR(container, url) {
    if (!container) return;

    container.innerHTML = '';

    if (!url || !global.QRCode) return;

    try {
      new QRCode(container, {
        text: url,
        width: 200,
        height: 200,
        correctLevel: QRCode.CorrectLevel.M
      });
    } catch (error) {
      console.error('QR generation failed:', error);
    }
  }

  // ===== STATUS =====

  function setStatus(text, type) {
    const status = $('formStatus');
    status.textContent = text;
    status.className = 'form-status' + (type ? ' ' + type : '');
  }

  // ===== LIVE PREVIEW =====

  function renderPreview() {
    const token = ++previewRenderToken;

    const d = readForm();
    const cfg = PKStore.loadCfg();
    const seq = PKStore.loadSeq();

    let previewData = d;
    let totalPages = 1;
    let capacityPerImage = 0;

    if (d.type === 'direct' && Array.isArray(d.questions) && d.questions.length > 0) {
      capacityPerImage = getCapacity(cfg, d.ratio);
      totalPages = Math.ceil(d.questions.length / capacityPerImage);

      if (totalPages > 1) {
        previewData = {
          ...d,
          questions: d.questions.slice(0, capacityPerImage),
          totalPages,
          pageNum: 1
        };
      }
    }

    const nextId = d.subjectCode
      ? PKStore.peekNextId(cfg, seq, d.subjectCode)
      : `${cfg.idSettings.prefix}/.../--/--`;

    const vp = $('posterViewport');
    vp.innerHTML = buildPosterHTML(previewData, nextId);

    const poster = vp.querySelector('.poster');

    applyDimsAndTypo(poster);
    renderQR(poster.querySelector('.f-qr'), cfg.branding.qrUrl);

    $('previewId').textContent = nextId;

    const errors = validate(d);
    const downloadBtn = $('downloadBtn');

    downloadBtn.disabled = errors.length > 0;

    if (errors.length) {
      setStatus(errors[0], 'error');
    } else {
      setStatus('Preparing preview...', '');
    }

    const asPromise = d.language === 'as'
      ? waitForAssameseFont(getAssameseFont(cfg))
      : Promise.resolve(true);

    Promise.all([asPromise, waitForAllFonts()]).then(([fontLoaded]) => {
      if (token !== previewRenderToken || !poster.isConnected) return;

      if (!fontLoaded && d.language === 'as') {
        console.warn('Selected Assamese font is not registered. Check the local font files and CSS.');
      }

      requestAnimationFrame(() => {
        if (token !== previewRenderToken || !poster.isConnected) return;

        const fits = fitPoster(poster);
        scaleViewport(poster, vp);

        if (errors.length) return;

        if (!fits) {
          setStatus(
            'Content is too long for this image. Shorten the text or select another aspect ratio.',
            'error'
          );
          downloadBtn.disabled = true;
        } else if (totalPages > 1) {
          setStatus(
            `Ready. ${totalPages} images will be generated (${d.questions.length} pairs, ${capacityPerImage} per image).`,
            'success'
          );
          downloadBtn.disabled = false;
        } else {
          setStatus('Ready to generate.', 'success');
          downloadBtn.disabled = false;
        }
      });
    });
  }

  // ===== IMAGE DOWNLOAD =====

  async function handleDownload() {
    if (!global.html2canvas) {
      alert('Export library failed to load. Check your connection.');
      return;
    }

    const d = readForm();
    const errors = validate(d);

    if (errors.length) {
      alert(errors[0]);
      return;
    }

    const cfg = PKStore.loadCfg();
    const fontName = getAssameseFont(cfg);

    try {
      await waitForAllFonts();

      if (d.language === 'as') {
        const fontLoaded = await waitForAssameseFont(fontName);
        if (!fontLoaded) {
          console.warn(`Custom font ${fontName} was not detected. Check fonts/${fontName}.ttf.`);
        }
      }

      // Build chunks
      let chunks;
      let capacityPerImage = 1;

      if (d.type === 'direct' && Array.isArray(d.questions) && d.questions.length > 0) {
        capacityPerImage = getCapacity(cfg, d.ratio);
        chunks = [];
        for (let i = 0; i < d.questions.length; i += capacityPerImage) {
          chunks.push(d.questions.slice(i, i + capacityPerImage));
        }
      } else {
        chunks = [null];
      }

      const totalPages = chunks.length;
      let processed = 0;

      for (let idx = 0; idx < totalPages; idx++) {
        const chunk = chunks[idx];
        const chunkData = chunk
          ? { ...d, questions: chunk, totalPages, pageNum: idx + 1 }
          : { ...d, totalPages, pageNum: 1 };

        // Fit-check probe (does not reserve ID)
        const probe = document.createElement('div');
        probe.style.cssText = 'position:fixed;left:-99999px;top:0;pointer-events:none';
        probe.innerHTML = buildPosterHTML(chunkData, 'PROVISIONAL');
        const probePoster = probe.querySelector('.poster');
        applyDimsAndTypo(probePoster);
        renderQR(probePoster.querySelector('.f-qr'), cfg.branding.qrUrl);
        document.body.appendChild(probe);

        await document.fonts.ready;
        await new Promise(resolve => setTimeout(resolve, 150));

        const fits = fitPoster(probePoster);
        probe.remove();

        if (!fits) {
          alert(`Image ${idx + 1} of ${totalPages} does not fit. ${processed} image(s) already downloaded. Shorten the text or select another aspect ratio.`);
          break;
        }

        // Reserve the next sequential ID (advances seq each call)
        const seq = PKStore.loadSeq();
        const entry = PKStore.reserveId(cfg, seq, d.subjectCode, d.subjectName);

        // Render final with real ID
        const off = document.createElement('div');
        off.style.cssText = 'position:fixed;left:-99999px;top:0;pointer-events:none';
        off.innerHTML = buildPosterHTML(chunkData, entry.id);
        const poster = off.querySelector('.poster');
        applyDimsAndTypo(poster);
        renderQR(poster.querySelector('.f-qr'), cfg.branding.qrUrl);
        document.body.appendChild(off);

        await new Promise(resolve => setTimeout(resolve, 100));
        fitPoster(poster);

        const canvas = await global.html2canvas(poster, {
          scale: 2,
          backgroundColor: '#fafbfc',
          useCORS: true,
          logging: false
        });

        const url = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = url;
        a.download = entry.id.replace(/\//g, '-') + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();

        off.remove();
        processed++;

        if (global.PKHistory) {
          global.PKHistory.save({
            app: 'poster',
            type: 'poster',
            nativeId: entry.id,
            metadata: {
              subject: d.subjectName || '',
              subjectCode: d.subjectCode || '',
              type: d.type || 'direct',
              language: d.language || 'en',
              ratio: d.ratio || '4:5',
              pageNum: idx + 1,
              totalPages: totalPages
            }
          });
        }

        if (idx < totalPages - 1) {
          await new Promise(resolve => setTimeout(resolve, 400));
        }
      }

      setTimeout(() => renderPreview(), 250);

    } catch (error) {
      alert('Download failed: ' + (error.message || error));
    }
  }

  // ===== SETTINGS =====

  function renderSettings() {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const cfg = PKStore.loadCfg();

    const list = $('subjectList');
    list.innerHTML = '';

    cfg.subjects.forEach(s => {
      const row = document.createElement('div');
      row.className = 'subject-row';

      row.innerHTML = `
        <input class="subj-name-edit input" style="flex:1;min-width:100px" value="${esc(s.name)}" data-code="${esc(s.code)}">
        <input class="subj-code-edit input" style="max-width:90px" value="${esc(s.code)}" data-code="${esc(s.code)}">
        <button class="btn-secondary subj-save" data-code="${esc(s.code)}" type="button">Save</button>
        <button class="subj-remove" data-code="${esc(s.code)}" type="button">Remove</button>`;

      list.appendChild(row);
    });

    list.querySelectorAll('.subj-save').forEach(b =>
      b.addEventListener('click', () => saveSubjectEdit(b.dataset.code))
    );

    list.querySelectorAll('.subj-remove').forEach(b =>
      b.addEventListener('click', () => removeSubject(b.dataset.code))
    );

    $('setIdPrefix').value = cfg.idSettings.prefix;
    $('setPerSet').value = cfg.idSettings.perSet;
    $('setStartSet').value = cfg.idSettings.startSet;
    $('setStartQ').value = cfg.idSettings.startQ;

    $('fsQuestion').value = cfg.typography.questionSize;
    $('fsOption').value = cfg.typography.optionSize;
    $('fsAnswer').value = cfg.typography.answerSize;
    $('fsExplanation').value = cfg.typography.explanationSize;
    $('fsBrand').value = cfg.typography.brandSize || 26;
    $('fsSubject').value = cfg.typography.subjectSize || 20;

    if ($('setTextAlign')) {
      $('setTextAlign').value = cfg.typography.textAlign || 'left';
    }

    if ($('qHeadColor')) {
      $('qHeadColor').value = cfg.typography.qHeadColor || '#ef4444';
    }

    if ($('qHeadOpacity')) {
      const op = Number.isFinite(cfg.typography.qHeadOpacity) ? cfg.typography.qHeadOpacity : 0.8;
      const pct = Math.round(op * 100);
      $('qHeadOpacity').value = pct;
      const lbl = $('qHeadOpacityVal');
      if (lbl) lbl.textContent = pct;
    }

    if ($('setPosterBorder')) {
      $('setPosterBorder').value = cfg.typography.posterBorder || 'on';
    }

    if ($('setPosterBorderWidth')) {
      const bw = Number.isFinite(cfg.typography.posterBorderWidth)
        ? cfg.typography.posterBorderWidth
        : 1;
      $('setPosterBorderWidth').value = bw;
    }

    if ($('setPosterBorderColor')) {
      $('setPosterBorderColor').value = cfg.typography.posterBorderColor || '#d1d6dc';
    }

    if ($('setPosterBorderMargin')) {
      const bm = Number.isFinite(cfg.typography.posterBorderMargin)
        ? cfg.typography.posterBorderMargin
        : 8;
      $('setPosterBorderMargin').value = bm;
    }

    if ($('setPosterBorderRadius')) {
      const br = Number.isFinite(cfg.typography.posterBorderRadius)
        ? cfg.typography.posterBorderRadius
        : 6;
      $('setPosterBorderRadius').value = br;
    }

    const colors = cfg.typography.colors || {};

    if ($('colorQuestion'))    $('colorQuestion').value    = colors.question    || '#0f172a';
    if ($('colorAnswer'))      $('colorAnswer').value      = colors.answer      || '#0f172a';
    if ($('colorOption'))      $('colorOption').value      = colors.option      || '#334155';
    if ($('colorExplanation')) $('colorExplanation').value = colors.explanation || '#334155';
    if ($('colorSupport'))     $('colorSupport').value     = colors.support     || '#64748b';

    RATIO_ORDER.forEach(r => {
      const el = $('cap' + r.replace(':', ''));
      if (el) el.value = getCapacity(cfg, r);
    });

    if ($('setEnglishFont')) {
      const sel = $('setEnglishFont');
      sel.innerHTML = '';

      ENGLISH_FONT_PRESETS.forEach(p => {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.name;
        sel.appendChild(o);
      });

      const customs = loadStoredCustomFonts();
      customs.forEach(rec => {
        const o = document.createElement('option');
        o.value = rec.id;
        o.textContent = 'Custom: ' + rec.name;
        sel.appendChild(o);
      });

      sel.value = cfg.typography.englishFont || 'times';
      if (!sel.value) sel.value = 'times';
    }

    if ($('setAssameseFont')) {
      $('setAssameseFont').value = getAssameseFont(cfg);
    }

    $('setTopBrand').value = cfg.branding.topBrand || '';
    $('setBottomBrand').value = cfg.branding.bottomBrand || '';
    $('setQrUrl').value = cfg.branding.qrUrl || '';

    const seq = PKStore.loadSeq();
    const seqList = $('seqList');

    seqList.innerHTML = '';

    cfg.subjects.forEach(s => {
      const id = PKStore.peekNextId(cfg, seq, s.code);
      const r = document.createElement('div');

      r.className = 'seq-row';
      r.innerHTML = `<span>${esc(s.name)}</span><span class="seq-val">${esc(id)}</span>`;

      seqList.appendChild(r);
    });

    renderHistory();

    requestAnimationFrame(() => {
      window.scrollTo(0, scrollY);
    });
  }

  function renderHistory() {
    const hist = PKStore.loadHistory();
    const el = $('historyList');

    if (!el) return;

    if (!hist.length) {
      el.innerHTML = '<p class="settings-help">No IDs generated yet.</p>';
      return;
    }

    const rows = hist.slice().reverse().map(h => {
      const dt = new Date(h.createdAt);
      const dateStr = dt.toLocaleDateString() + ' ' + dt.toLocaleTimeString();

      return `<tr>
        <td style="font-family:ui-monospace,monospace;font-size:12px">${esc(h.id)}</td>
        <td>${esc(h.subjectName)}</td>
        <td>${esc(h.subjectCode)}</td>
        <td style="text-align:center">${h.set}</td>
        <td style="text-align:center">${h.question}</td>
        <td style="font-size:12px;color:var(--muted)">${esc(dateStr)}</td>
      </tr>`;
    }).join('');

    el.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr style="text-align:left;border-bottom:1px solid var(--border)">
        <th style="padding:8px 4px">ID</th>
        <th style="padding:8px 4px">Subject</th>
        <th style="padding:8px 4px">Code</th>
        <th style="padding:8px 4px;text-align:center">Set</th>
        <th style="padding:8px 4px;text-align:center">Q#</th>
        <th style="padding:8px 4px">Generated</th>
      </tr></thead>
      <tbody>${rows}</tbody></table>`;
  }

  function saveSubjectEdit(oldCode) {
    const row = document.querySelector(`.subj-name-edit[data-code="${oldCode}"]`).closest('.subject-row');

    const newName = row.querySelector('.subj-name-edit').value.trim();
    const newCode = row.querySelector('.subj-code-edit').value.trim().toUpperCase();

    if (!newName) {
      alert('Subject name required.');
      return;
    }

    if (!/^[A-Z0-9]{1,8}$/.test(newCode)) {
      alert('Code must be 1–8 letters/numbers.');
      return;
    }

    const cfg = PKStore.loadCfg();

    if (newCode !== oldCode && cfg.subjects.some(s => s.code === newCode)) {
      alert('Code already used.');
      return;
    }

    const subj = cfg.subjects.find(s => s.code === oldCode);
    if (!subj) return;

    subj.name = newName;
    subj.code = newCode;

    PKStore.saveCfg(cfg);

    if (newCode !== oldCode) {
      const seq = PKStore.loadSeq();

      if (seq[oldCode]) {
        seq[newCode] = seq[oldCode];
        delete seq[oldCode];
        PKStore.saveSeq(seq);
      }
    }

    renderSettings();
    loadSubjectDropdown();
  }

  function removeSubject(code) {
    const cfg = PKStore.loadCfg();

    if (cfg.subjects.length <= 1) {
      alert('At least one subject must remain.');
      return;
    }

    if (!confirm(`Remove subject "${code}"?`)) return;

    cfg.subjects = cfg.subjects.filter(s => s.code !== code);
    PKStore.saveCfg(cfg);

    const seq = PKStore.loadSeq();
    delete seq[code];
    PKStore.saveSeq(seq);

    renderSettings();
    loadSubjectDropdown();
  }

  function addSubject() {
    const name = $('newSubjectName').value.trim();
    const code = $('newSubjectCode').value.trim().toUpperCase();

    if (!name) {
      msg('subjMsg', 'Enter a subject name.', false);
      return;
    }

    if (!/^[A-Z0-9]{1,8}$/.test(code)) {
      msg('subjMsg', 'Code must be 1–8 letters/numbers.', false);
      return;
    }

    const cfg = PKStore.loadCfg();

    if (cfg.subjects.some(s => s.code === code)) {
      msg('subjMsg', 'Code already exists.', false);
      return;
    }

    cfg.subjects.push({ name, code });
    PKStore.saveCfg(cfg);

    $('newSubjectName').value = '';
    $('newSubjectCode').value = '';

    msg('subjMsg', 'Subject added.', true);

    renderSettings();
    loadSubjectDropdown();
  }

  function msg(id, text, ok) {
    const el = $(id);
    el.textContent = text;
    el.className = 'field-msg' + (ok ? ' success' : '');
  }

  function clamp(n, min, max, fb) {
    if (!Number.isFinite(n)) return fb;
    return Math.max(min, Math.min(max, n));
  }

  function wireSettings() {
    $('addSubjectBtn').addEventListener('click', addSubject);

    const enFontSelect = $('setEnglishFont');
    if (enFontSelect) {
      enFontSelect.addEventListener('change', () => {
        const c = PKStore.loadCfg();
        c.typography.englishFont = enFontSelect.value || 'times';
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    const importInput = $('importFontInput');
    if (importInput) {
      importInput.addEventListener('change', async () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;

        const validExts = ['.ttf', '.otf', '.woff', '.woff2'];
        const fname = file.name || '';
        const ext = '.' + fname.split('.').pop().toLowerCase();

        if (!validExts.includes(ext)) {
          setFontImportMsg('Unsupported format. Use TTF, OTF, WOFF or WOFF2.', false);
          importInput.value = '';
          return;
        }

        if (file.size > MAX_FONT_FILE_SIZE) {
          setFontImportMsg('File too large (max 5 MB).', false);
          importInput.value = '';
          return;
        }

        try {
          setFontImportMsg('Importing font…', true);
          const dataUrl = await readFileAsDataURL(file);
          const id = 'custom_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
          const displayName = fname.replace(/\.[^.]+$/, '');

          const record = { id, name: displayName, dataUrl, format: ext.replace('.', '') };

          const ok = await registerCustomFont(record);
          if (!ok) {
            setFontImportMsg('Font could not be loaded. File may be invalid.', false);
            importInput.value = '';
            return;
          }

          const list = loadStoredCustomFonts();
          list.push(record);
          const saved = saveStoredCustomFonts(list);

          setFontImportMsg(
            saved
              ? ('Font imported: ' + displayName)
              : 'Font loaded but could not be saved (storage full).',
            saved
          );

          const c = PKStore.loadCfg();
          c.typography.englishFont = id;
          PKStore.saveCfg(c);

          renderSettings();
          renderPreview();
          importInput.value = '';
        } catch (e) {
          setFontImportMsg('Import failed: ' + (e && e.message ? e.message : e), false);
          importInput.value = '';
        }
      });
    }

    const fontSelect = $('setAssameseFont');

    if (fontSelect) {
      fontSelect.addEventListener('change', () => {
        const c = PKStore.loadCfg();

        c.typography.assameseFont = ASSAMESE_FONTS.includes(fontSelect.value)
          ? fontSelect.value
          : 'Jyotirupa';

        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    const idFields = {
      setIdPrefix: (c, v) => c.idSettings.prefix = v.toUpperCase(),
      setPerSet: (c, v) => c.idSettings.perSet = Math.max(1, Number(v) || 99),
      setStartSet: (c, v) => c.idSettings.startSet = Math.max(1, Number(v) || 1),
      setStartQ: (c, v) => c.idSettings.startQ = Math.max(1, Number(v) || 1)
    };

    Object.keys(idFields).forEach(id => {
      $(id).addEventListener('change', () => {
        const c = PKStore.loadCfg();
        idFields[id](c, $(id).value);
        PKStore.saveCfg(c);
        renderSettings();
      });
    });

    const sizeVal = (v, fb) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 6 ? n : fb;
    };

    const tyFields = {
      fsQuestion: (c, v) => c.typography.questionSize = sizeVal(v, 24),
      fsOption: (c, v) => c.typography.optionSize = sizeVal(v, 20),
      fsAnswer: (c, v) => c.typography.answerSize = sizeVal(v, 24),
      fsExplanation: (c, v) => c.typography.explanationSize = sizeVal(v, 20),
      fsBrand: (c, v) => c.typography.brandSize = sizeVal(v, 26),
      fsSubject: (c, v) => c.typography.subjectSize = sizeVal(v, 20)
    };

    Object.keys(tyFields).forEach(id => {
      $(id).addEventListener('change', () => {
        const c = PKStore.loadCfg();
        tyFields[id](c, $(id).value);
        PKStore.saveCfg(c);
        renderPreview();
      });
    });

    RATIO_ORDER.forEach(r => {
      const el = $('cap' + r.replace(':', ''));
      if (!el) return;
      el.addEventListener('change', () => {
        const c = PKStore.loadCfg();
        c.capacity = c.capacity || {};
        const n = Number(el.value);
        c.capacity[r] = Number.isFinite(n) && n > 0
          ? Math.floor(n)
          : DEFAULT_CAPACITY;
        PKStore.saveCfg(c);
        renderPreview();
      });
    });

    // ---- SHARED Q + EXPLANATION HEADING COLOUR ----
    const qHeadColorInput = $('qHeadColor');
    if (qHeadColorInput) {
      qHeadColorInput.addEventListener('input', () => {
        const c = PKStore.loadCfg();
        c.typography.qHeadColor = qHeadColorInput.value;
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    // ---- Q TEXT OPACITY ----
    const qHeadOpacityInput = $('qHeadOpacity');
    if (qHeadOpacityInput) {
      qHeadOpacityInput.addEventListener('input', () => {
        const c = PKStore.loadCfg();
        const pct = Number(qHeadOpacityInput.value);
        const op = Number.isFinite(pct)
          ? Math.max(0.1, Math.min(1, pct / 100))
          : 0.8;
        c.typography.qHeadOpacity = op;
        PKStore.saveCfg(c);
        const lbl = $('qHeadOpacityVal');
        if (lbl) lbl.textContent = Math.round(op * 100);
        renderPreview();
      });
    }

    // ---- TEXT ALIGNMENT ----
    const alignSelect = $('setTextAlign');
    if (alignSelect) {
      alignSelect.addEventListener('change', () => {
        const c = PKStore.loadCfg();
        c.typography.textAlign = alignSelect.value;
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    const resetAlign = $('resetAlign');
    if (resetAlign) {
      resetAlign.addEventListener('click', () => {
        const c = PKStore.loadCfg();
        delete c.typography.textAlign;
        PKStore.saveCfg(c);
        renderSettings();
        renderPreview();
      });
    }

    // ---- POSTER BORDER TOGGLE ----
    const borderSelect = $('setPosterBorder');
    if (borderSelect) {
      borderSelect.addEventListener('change', () => {
        const c = PKStore.loadCfg();
        c.typography.posterBorder = borderSelect.value === 'off' ? 'off' : 'on';
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    // ---- POSTER BORDER WIDTH ----
    const borderWidthInput = $('setPosterBorderWidth');
    if (borderWidthInput) {
      borderWidthInput.addEventListener('change', () => {
        const c = PKStore.loadCfg();
        const n = Number(borderWidthInput.value);
        c.typography.posterBorderWidth = Number.isFinite(n) && n >= 0 ? n : 1;
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    // ---- POSTER BORDER COLOUR ----
    const borderColorInput = $('setPosterBorderColor');
    if (borderColorInput) {
      borderColorInput.addEventListener('input', () => {
        const c = PKStore.loadCfg();
        c.typography.posterBorderColor = borderColorInput.value;
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    // ---- POSTER BORDER MARGIN ----
    const borderMarginInput = $('setPosterBorderMargin');
    if (borderMarginInput) {
      borderMarginInput.addEventListener('change', () => {
        const c = PKStore.loadCfg();
        const n = Number(borderMarginInput.value);
        c.typography.posterBorderMargin = Number.isFinite(n) && n >= 0 ? n : 8;
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    // ---- POSTER BORDER RADIUS ----
    const borderRadiusInput = $('setPosterBorderRadius');
    if (borderRadiusInput) {
      borderRadiusInput.addEventListener('change', () => {
        const c = PKStore.loadCfg();
        const n = Number(borderRadiusInput.value);
        c.typography.posterBorderRadius = Number.isFinite(n) && n >= 0 ? n : 6;
        PKStore.saveCfg(c);
        renderPreview();
      });
    }

    // ---- TEXT COLOURS ----
    const colorFields = {
      colorQuestion: 'question',
      colorAnswer: 'answer',
      colorOption: 'option',
      colorExplanation: 'explanation',
      colorSupport: 'support'
    };

    Object.keys(colorFields).forEach(id => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const c = PKStore.loadCfg();
        c.typography.colors = c.typography.colors || {};
        c.typography.colors[colorFields[id]] = el.value;
        PKStore.saveCfg(c);
        renderPreview();
      });
    });

    const resetColors = $('resetColors');
    if (resetColors) {
      resetColors.addEventListener('click', () => {
        const c = PKStore.loadCfg();
        delete c.typography.colors;
        PKStore.saveCfg(c);
        renderSettings();
        renderPreview();
      });
    }

    const brFields = {
      setTopBrand: (c, v) => c.branding.topBrand = v,
      setBottomBrand: (c, v) => c.branding.bottomBrand = v,
      setQrUrl: (c, v) => c.branding.qrUrl = v
    };

    Object.keys(brFields).forEach(id => {
      $(id).addEventListener('change', () => {
        const c = PKStore.loadCfg();
        brFields[id](c, $(id).value.trim());
        PKStore.saveCfg(c);
        renderPreview();
      });
    });

    $('resetAllSeq').addEventListener('click', () => {
      if (!confirm('Reset all subject sequences to the starting set/question?')) return;

      const c = PKStore.loadCfg();
      PKStore.resetAllSeq(c);

      renderSettings();
      renderPreview();
    });
  }

  // ===== CREATE FORM EVENTS =====

  function wireCreate() {
    document.querySelectorAll('.ws-tab').forEach(t =>
      t.addEventListener('click', () => switchTab(t.dataset.tab))
    );

    document.querySelectorAll('.seg-btn[data-type]').forEach(b =>
      b.addEventListener('click', () => setType(b.dataset.type))
    );

    document.querySelectorAll('.seg-btn[data-lang]').forEach(b =>
      b.addEventListener('click', () => setLanguage(b.dataset.lang))
    );

    document.querySelectorAll('.ratio-btn').forEach(b =>
      b.addEventListener('click', () => setRatio(b.dataset.ratio))
    );

    const inputIds = [
      'inpSubject',
      'inpDirectBatch',
      'inpMcqStructured'
    ];

    inputIds.forEach(id => {
      const el = $(id);
      if (!el) return;

      el.addEventListener('input', renderPreview);
      el.addEventListener('change', renderPreview);
    });

    $('previewBtn').addEventListener('click', renderPreview);
    $('downloadBtn').addEventListener('click', handleDownload);

    window.addEventListener('resize', () => {
      const vp = $('posterViewport');
      const poster = vp && vp.querySelector('.poster');

      if (poster) scaleViewport(poster, vp);
    });
  }

  // ===== INITIALIZE =====

  function init() {
    // ---- SAFE LOAD ----
    let cfg;
    let seq;

    try {
      cfg = PKStore.loadCfg() || {};
    } catch (e) {
      console.warn('loadCfg failed, using defaults', e);
      cfg = {};
    }

    try {
      seq = PKStore.loadSeq() || {};
    } catch (e) {
      console.warn('loadSeq failed, using defaults', e);
      seq = {};
    }

    if (typeof cfg !== 'object' || cfg === null) cfg = {};
    if (typeof seq !== 'object' || seq === null) seq = {};

    // ---- FILL MISSING DEFAULTS (fresh device / fresh install) ----
    if (!Array.isArray(cfg.subjects) || !cfg.subjects.length) {
      cfg.subjects = [{ name: 'Science', code: 'SCI' }];
    }

    if (!cfg.idSettings || typeof cfg.idSettings !== 'object') {
      cfg.idSettings = { prefix: 'PK', perSet: 99, startSet: 1, startQ: 1 };
    }
    if (!cfg.idSettings.prefix) cfg.idSettings.prefix = 'PK';
    if (!Number.isFinite(cfg.idSettings.perSet) || cfg.idSettings.perSet < 1) cfg.idSettings.perSet = 99;
    if (!Number.isFinite(cfg.idSettings.startSet) || cfg.idSettings.startSet < 1) cfg.idSettings.startSet = 1;
    if (!Number.isFinite(cfg.idSettings.startQ) || cfg.idSettings.startQ < 1) cfg.idSettings.startQ = 1;

    if (!cfg.typography || typeof cfg.typography !== 'object') {
      cfg.typography = {};
    }
    if (!Number.isFinite(cfg.typography.questionSize)) cfg.typography.questionSize = 24;
    if (!Number.isFinite(cfg.typography.answerSize)) cfg.typography.answerSize = 24;
    if (!Number.isFinite(cfg.typography.optionSize)) cfg.typography.optionSize = 20;
    if (!Number.isFinite(cfg.typography.explanationSize)) cfg.typography.explanationSize = 20;
    if (!Number.isFinite(cfg.typography.brandSize)) cfg.typography.brandSize = 26;
    if (!Number.isFinite(cfg.typography.subjectSize)) cfg.typography.subjectSize = 20;
    if (!cfg.typography.assameseFont) cfg.typography.assameseFont = 'Jyotirupa';
    if (!cfg.typography.englishFont) cfg.typography.englishFont = 'times';

    if (!cfg.branding || typeof cfg.branding !== 'object') {
      cfg.branding = { topBrand: 'preparekora.in', bottomBrand: 'preparekora.in', qrUrl: '' };
    }
    if (typeof cfg.branding.topBrand !== 'string') cfg.branding.topBrand = 'preparekora.in';
    if (typeof cfg.branding.bottomBrand !== 'string') cfg.branding.bottomBrand = 'preparekora.in';
    if (typeof cfg.branding.qrUrl !== 'string') cfg.branding.qrUrl = '';

    if (!cfg.capacity || typeof cfg.capacity !== 'object') {
      cfg.capacity = {};
    }
    RATIO_ORDER.forEach(r => {
      if (!Number.isFinite(cfg.capacity[r]) || cfg.capacity[r] < 1) {
        cfg.capacity[r] = DEFAULT_CAPACITY;
      }
    });

    // Persist corrected defaults so future loads have full shape
    try { PKStore.saveCfg(cfg); } catch (e) { console.warn('saveCfg failed', e); }

    // ---- ENSURE SEQ HAS ENTRY FOR EVERY SUBJECT ----
    let changed = false;

    cfg.subjects.forEach(s => {
      if (!s || !s.code) return;
      if (!seq[s.code]) {
        seq[s.code] = {
          set: cfg.idSettings.startSet,
          q: cfg.idSettings.startQ
        };
        changed = true;
      }
    });

    if (changed) {
      try { PKStore.saveSeq(seq); } catch (e) { console.warn('saveSeq failed', e); }
    }

    // ---- BOOT UI ----
    loadSubjectDropdown();
    wireCreate();
    wireSettings();
    switchTab('create');

    loadAllCustomFonts().finally(() => {
      renderPreview();
    });
  }

  global.PKWorkspace = { init, renderPreview };
})(window);
