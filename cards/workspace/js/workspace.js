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
  const ASSAMESE_FONTS = ['Jyotirupa', 'Rangmon'];

  const ENGLISH_FONT_PRESETS = [
    { id: 'inter', name: 'Default (Inter)', family: "'Inter', system-ui, -apple-system, sans-serif" },
    { id: 'times', name: 'Times New Roman', family: "'Times New Roman', Times, serif" },
    { id: 'roboto-bold', name: 'Roboto Bold', family: "'Roboto', sans-serif" }
  ];

  const CUSTOM_FONTS_KEY = 'pk_custom_fonts_v1';
  const MAX_FONT_FILE_SIZE = 5 * 1024 * 1024;
  const registeredCustomFonts = new Map();

  let previewRenderToken = 0;
  let eventHandlersWired = false;

  /* ===== HELPERS ===== */

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getCapacity(cfg, ratio) {
    const value = cfg && cfg.capacity ? cfg.capacity[ratio] : null;
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_CAPACITY;
  }

  /* ===== ENGLISH FONT SYSTEM ===== */

  function loadStoredCustomFonts() {
    if (global.PKStore && typeof global.PKStore.getCustomFonts === 'function') {
      try {
        return global.PKStore.getCustomFonts() || [];
      } catch (error) {
        console.warn('[Workspace] Could not read custom fonts from PKStore:', error);
      }
    }

    // Legacy fallback for environments where PKStore is genuinely unavailable.
    try {
      const raw = localStorage.getItem(CUSTOM_FONTS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.warn('[Workspace] Could not read legacy custom fonts:', error);
      return [];
    }
  }

  async function saveStoredCustomFonts(list) {
    if (global.PKStore && typeof global.PKStore.setCustomFonts === 'function') {
      try {
        const result = await global.PKStore.setCustomFonts(list);
        return Boolean(result && result.ok);
      } catch (error) {
        console.warn('Failed to save custom fonts:', error);
        return false;
      }
    }

    // Keep the legacy local fallback only when PKStore is absent.
    try {
      localStorage.setItem(CUSTOM_FONTS_KEY, JSON.stringify(list));
      return true;
    } catch (error) {
      console.warn('Failed to save custom fonts:', error);
      return false;
    }
  }

  async function registerCustomFont(record) {
    if (!record || !record.id || !record.dataUrl) return false;
    if (registeredCustomFonts.has(record.id)) return true;

    try {
      const face = new FontFace(record.id, 'url(' + record.dataUrl + ')');
      await face.load();
      document.fonts.add(face);
      registeredCustomFonts.set(record.id, face);
      return true;
    } catch (error) {
      console.warn('Custom font registration failed:', record.name, error);
      return false;
    }
  }

  async function loadAllCustomFonts() {
    const list = loadStoredCustomFonts();
    await Promise.all(list.map(registerCustomFont));
  }

  function getEnglishFont(cfg) {
    const selected = (cfg && cfg.typography && cfg.typography.englishFont) || 'times';
    const preset = ENGLISH_FONT_PRESETS.find(item => item.id === selected);
    if (preset) return preset;

    if (typeof selected === 'string' && selected.indexOf('custom_') === 0) {
      const list = loadStoredCustomFonts();
      const record = list.find(item => item.id === selected);
      if (record) {
        return { id: record.id, name: record.name, family: '"' + record.id + '", sans-serif' };
      }
    }

    return ENGLISH_FONT_PRESETS.find(item => item.id === 'times') || ENGLISH_FONT_PRESETS[0];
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
    const element = $('fontImportMsg');
    if (!element) return;
    element.textContent = text || '';
    element.className = 'field-msg' + (ok ? ' success' : '');
  }

  async function waitForAllFonts() {
    if (!document.fonts) return;
    if (document.fonts.status === 'loaded') return;   /* fast path — no await */
    if (document.fonts.ready) {
      try { await document.fonts.ready; } catch (_) {}
    }
  }

  /* ===== MATHJAX ===== */

  async function waitForMathJax() {
    if (global.MathJax && typeof global.MathJax.typesetPromise === 'function') {
      return true;
    }
    const start = Date.now();
    while (Date.now() - start < 8000) {
      if (global.MathJax && typeof global.MathJax.typesetPromise === 'function') {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
  }

  async function typesetMathIn(root) {
    const ready = await waitForMathJax();
    if (!ready) {
      console.warn('[Workspace] MathJax not loaded — math may show as source text.');
      return;
    }
    try {
      await global.MathJax.typesetPromise([root]);
    } catch (error) {
      console.warn('[Workspace] MathJax typeset failed:', error);
    }
  }

  /* ===== ASSAMESE FONT MANAGEMENT ===== */

  function getAssameseFont(cfg) {
    if (!cfg) cfg = PKStore.loadCfg();
    const selected = cfg && cfg.typography ? cfg.typography.assameseFont : null;
    return ASSAMESE_FONTS.includes(selected) ? selected : 'Jyotirupa';
  }

  async function waitForAssameseFont(fontName) {
    if (!document.fonts || typeof document.fonts.load !== 'function') return false;
    try {
      const sample = 'অসমীয়া ৰ ৱ';
      /* Fast path — font already loaded from previous render */
      if (document.fonts.check('16px "' + fontName + '"', sample)) {
        return true;
      }
      const faces = await document.fonts.load('16px "' + fontName + '"', sample);
      await document.fonts.ready;
      return faces.length > 0 && document.fonts.check('16px "' + fontName + '"', sample);
    } catch (error) {
      console.warn('Assamese font loading:', error);
      return false;
    }
  }

  /* ===== INPUT PARSERS ===== */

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

        errors.push('Unexpected field "' + match[1] + ':" in Direct Answer module.');
        activeField = '';
        return;
      }

      if (current && activeField) {
        current[activeField] += (current[activeField] ? ' ' : '') + value;
      } else {
        errors.push('Unrecognised input line: ' + value);
      }
    });

    flush();
    if (!entries.length) errors.push('Enter at least one Question and Answer pair.');
    if (entries.length > 100) errors.push('Maximum 100 Question and Answer pairs are allowed per submission.');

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
      Q: 'question', QUESTION: 'question',
      A: 'optionA', B: 'optionB', C: 'optionC', D: 'optionD',
      CORRECT: 'correct', 'CORRECT ANSWER': 'correct',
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
          errors.push('Unknown field "' + match[1] + ':".');
          activeField = '';
          return;
        }

        if (Object.prototype.hasOwnProperty.call(fields, field)) {
          errors.push('Duplicate ' + match[1] + ' field found.');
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
        errors.push('Unrecognised input line: ' + value);
      }
    });

    const options = {};
    ['A', 'B', 'C', 'D'].forEach(letter => {
      options[letter] = fields['option' + letter] || '';
    });

    const correctMatch = String(fields.correct || '').trim().match(/^(?:OPTION\s*)?([A-D])$/i);
    const correct = correctMatch ? correctMatch[1].toUpperCase() : '';
    if (!correct) errors.push('Correct must be A, B, C or D.');

    return {
      question: fields.question || '',
      options,
      correct,
      explanation: fields.explanation || '',
      errors
    };
  }

  function parseMathInput(raw) {
    const errors = [];
    const fields = {};
    let activeField = '';
    let inFigure = false;
    let figureBuf = [];

    const labels = {
      Q: 'question', QUESTION: 'question',
      A: 'optionA', B: 'optionB', C: 'optionC', D: 'optionD',
      CORRECT: 'correct', 'CORRECT ANSWER': 'correct',
      EXPLANATION: 'explanation', EXP: 'explanation',
      SHORTCUT: 'shortcut', SHORT: 'shortcut', TRICK: 'shortcut'
    };

    const lines = String(raw || '').split(/\r?\n/);

    lines.forEach(line => {
      const value = line.trim();

      if (value === '[figure]') { inFigure = true; figureBuf = []; return; }
      if (value === '[/figure]') {
        inFigure = false;
        fields.figure = figureBuf.join('\n').trim();
        figureBuf = [];
        return;
      }
      if (inFigure) { figureBuf.push(line); return; }
      if (!value) return;

      const match = value.match(/^([a-zA-Z]+(?:\s+[a-zA-Z]+)?)\s*:\s*(.*)$/);
      if (match) {
        const label = match[1].trim().toUpperCase();
        const field = labels[label];
        if (field) {
          if (Object.prototype.hasOwnProperty.call(fields, field)) {
            errors.push('Duplicate ' + match[1] + ' field found.');
            activeField = '';
            return;
          }
          fields[field] = match[2].trim();
          activeField = field;
          return;
        }
      }

      if (activeField) {
        fields[activeField] += (fields[activeField] ? ' ' : '') + value;
      } else {
        errors.push('Unrecognised input line: ' + value);
      }
    });

    if (inFigure && figureBuf.length) {
      fields.figure = figureBuf.join('\n').trim();
    }

    const options = {};
    ['A', 'B', 'C', 'D'].forEach(letter => {
      options[letter] = fields['option' + letter] || '';
    });

    const correctMatch = String(fields.correct || '').trim().match(/^(?:OPTION\s*)?([A-D])$/i);
    const correct = correctMatch ? correctMatch[1].toUpperCase() : '';
    if (!correct) errors.push('Correct must be A, B, C or D.');

    return {
      question: fields.question || '',
      options,
      correct,
      explanation: fields.explanation || '',
      shortcut: fields.shortcut || '',
      figure: fields.figure || '',
      errors
    };
  }

  /* ===== NAVIGATION ===== */

  function switchTab(name) {
    document.querySelectorAll('.ws-tab').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.tab === name);
    });

    const createTab = $('createTab');
    const settingsTab = $('settingsTab');
    if (createTab) {
      createTab.classList.toggle('active', name === 'create');
      createTab.hidden = name !== 'create';
    }
    if (settingsTab) {
      settingsTab.hidden = name !== 'settings';
      settingsTab.classList.toggle('active', name === 'settings');
    }

    if (name === 'settings') renderSettings();
    if (name === 'create') renderPreview();
  }

  /* ===== SUBJECT DROPDOWN ===== */

  function loadSubjectDropdown() {
    const cfg = PKStore.loadCfg();
    const select = $('inpSubject');
    if (!select) return;

    const previous = select.value;
    select.innerHTML = '';

    (Array.isArray(cfg.subjects) ? cfg.subjects : []).forEach(subject => {
      const option = document.createElement('option');
      option.value = subject.code;
      option.textContent = subject.name + ' (' + subject.code + ')';
      select.appendChild(option);
    });

    if (previous && cfg.subjects.some(subject => subject.code === previous)) {
      select.value = previous;
    }
  }

  /* ===== FORM READ ===== */

  function readForm() {
    const cfg = PKStore.loadCfg();
    const code = $('inpSubject') ? $('inpSubject').value : '';
    const subjects = Array.isArray(cfg.subjects) ? cfg.subjects : [];
    const subject = subjects.find(item => item.code === code);

    const base = {
      type: state.questionType,
      language: state.language,
      subjectCode: code,
      subjectName: subject ? subject.name : '',
      ratio: state.ratio
    };

    if (state.questionType === 'direct') {
      const parsed = parseDirectBatch($('inpDirectBatch') ? $('inpDirectBatch').value : '');
      return Object.assign({}, base, {
        questions: parsed.questions,
        parseErrors: parsed.errors
      });
    }

    if (state.questionType === 'math') {
      const parsed = parseMathInput($('inpMathInput') ? $('inpMathInput').value : '');
      const errors = parsed.errors;
      const questionData = Object.assign({}, parsed);
      delete questionData.errors;
      return Object.assign({}, base, questionData, { parseErrors: errors });
    }

    const parsed = parseMcqInput($('inpMcqStructured') ? $('inpMcqStructured').value : '');
    const errors = parsed.errors;
    const questionData = Object.assign({}, parsed);
    delete questionData.errors;

    return Object.assign({}, base, questionData, { parseErrors: errors });
  }

  /* ===== VALIDATION ===== */

  function validate(data) {
    const errors = [];
    if (!data.subjectCode) errors.push('Select a subject.');
    if (data.parseErrors && data.parseErrors.length) errors.push.apply(errors, data.parseErrors);

    if (data.type === 'direct') {
      if (!data.questions || !data.questions.length) {
        errors.push('Enter at least one Question and Answer pair.');
      } else {
        data.questions.forEach((question, index) => {
          if (!question.question) errors.push('Question ' + (index + 1) + ' is required.');
          if (!question.answer) errors.push('Answer ' + (index + 1) + ' is required.');
        });
      }
    } else if (data.type === 'math') {
      if (!data.question) errors.push('Question is required.');
      ['A', 'B', 'C', 'D'].forEach(letter => {
        if (!data.options || !data.options[letter]) errors.push('Option ' + letter + ' is required.');
      });
      if (!data.correct) errors.push('Select the correct answer.');
      if (!data.explanation) errors.push('Explanation is required.');
    } else {
      if (!data.question) errors.push('Question is required.');
      ['A', 'B', 'C', 'D'].forEach(letter => {
        if (!data.options || !data.options[letter]) errors.push('Option ' + letter + ' is required.');
      });
      if (!data.correct) errors.push('Select the correct answer.');
      if (!data.explanation) errors.push('Explanation is required.');
    }

    return Array.from(new Set(errors));
  }

  /* ===== TYPE / LANGUAGE / RATIO ===== */
  function setType(type) {
    state.questionType = type;
    document.querySelectorAll('.seg-btn[data-type]').forEach(button => {
      button.classList.toggle('active', button.dataset.type === type);
    });
    if ($('directFields')) $('directFields').hidden = type !== 'direct';
    if ($('optionsFields')) $('optionsFields').hidden = type !== 'options';
    if ($('mathFields')) $('mathFields').hidden = type !== 'math';

    /* Math type needs vertical room — auto-switch 1:1 to 4:5 */
    if (type === 'math' && state.ratio === '1:1') {
      state.ratio = '4:5';
      document.querySelectorAll('.ratio-btn').forEach(button => {
        button.classList.toggle('active', button.dataset.ratio === '4:5');
      });
    }

    renderPreview();
  }

  function setLanguage(language) {
    state.language = language === 'as' ? 'as' : 'en';
    document.querySelectorAll('.seg-btn[data-lang]').forEach(button => {
      button.classList.toggle('active', button.dataset.lang === state.language);
    });
    renderPreview();
  }

  function setRatio(ratio) {
    if (!RATIO_DIMS[ratio]) return;
    state.ratio = ratio;
    document.querySelectorAll('.ratio-btn').forEach(button => {
      button.classList.toggle('active', button.dataset.ratio === ratio);
    });
    renderPreview();
  }

  /* ===== BUILD POSTER ===== */

  function buildPosterHTML(data, id) {
    const cfg = PKStore.loadCfg();
    const top = cfg.branding.topBrand || 'preparekora.in';
    const bottom = cfg.branding.bottomBrand || 'preparekora.in';
    const subject = (data.subjectName || 'SUBJECT').toUpperCase();

    const header = '<div class="header">' +
      '<div class="h-brand">' + esc(top) + '</div>' +
      '<div class="h-subject">' + esc(subject) + '</div>' +
      '<div class="h-badge">' + esc(id) + '</div>' +
      '</div>';

    const pageInfo = data.totalPages && data.totalPages > 1
      ? (data.pageNum || 1) + ' / ' + data.totalPages
      : '1 / 1';

    const footer = '<div class="footer">' +
      '<div class="f-left">' + esc(bottom) + '</div>' +
      '<div class="f-page">' + esc(pageInfo) + '</div>' +
      '<div class="f-qr"></div>' +
      '</div>';

    let body;

    if (data.type === 'direct') {
      const questions = Array.isArray(data.questions)
        ? data.questions
        : [{ question: data.question, answer: data.answer }];

      const items = questions.map((question, index) => {
        const separator = index ? 'style="border-top:var(--line-border-w,1px) solid var(--line-border-color,var(--line));"' : '';
        return '<div class="item" ' + separator + '>' +
          '<div class="row">' +
            '<div class="marker">Q</div>' +
            '<div class="text">' + esc(question.question) + '</div>' +
          '</div>' +
          '<div class="row">' +
            '<div class="marker marker-ans">Ans</div>' +
            '<div class="ans-text">' + esc(question.answer) + '</div>' +
          '</div>' +
        '</div>';
      }).join('');

      body = '<div class="list">' + items + '</div>';
    } else if (data.type === 'math') {
      let figureHtml = '';
      if (data.figure) {
        const svgMatch = String(data.figure).match(/<svg[\s\S]*?<\/svg>/i);
        if (svgMatch) {
          const cleanSvg = svgMatch[0]
            .replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
            .replace(/javascript:/gi, '');
          figureHtml = '<div class="figure-block">' + cleanSvg + '</div>';
        }
      }

      const option = letter => '<div class="opt' + (data.correct === letter ? ' correct' : '') + '">' +
        '<div class="key">' + letter + '</div>' +
        '<div>' + esc(data.options[letter]) + '</div>' +
      '</div>';

      let explanationHtml = '';
      if (data.explanation) {
        explanationHtml = '<div class="explanation">' +
          '<div class="exp-label">Explanation</div>' +
          '<div class="exp-text">' + esc(data.explanation) + '</div>' +
        '</div>';
      }

      let shortcutHtml = '';
      if (data.shortcut) {
        shortcutHtml = '<div class="explanation shortcut-block">' +
          '<div class="exp-label">Shortcut</div>' +
          '<div class="exp-text">' + esc(data.shortcut) + '</div>' +
        '</div>';
      }

      body = '<div class="list">' +
        '<div class="item">' +
          '<div class="q-row">' +
            '<div class="marker">Q</div>' +
            '<div class="q-text">' + esc(data.question) + '</div>' +
          '</div>' +
          figureHtml +
          '<div class="options-grid">' +
            option('A') + option('B') + option('C') + option('D') +
          '</div>' +
          explanationHtml +
          shortcutHtml +
        '</div>' +
      '</div>';
    } else {
      const option = letter => '<div class="opt' + (data.correct === letter ? ' correct' : '') + '">' +
        '<div class="key">' + letter + '</div>' +
        '<div>' + esc(data.options[letter]) + '</div>' +
      '</div>';

      body = '<div class="list">' +
        '<div class="item">' +
          '<div class="q-row">' +
            '<div class="marker">Q</div>' +
            '<div class="q-text">' + esc(data.question) + '</div>' +
          '</div>' +
          '<div class="options-grid">' +
            option('A') + option('B') + option('C') + option('D') +
          '</div>' +
          '<div class="explanation">' +
            '<div class="exp-label">Explanation</div>' +
            '<div class="exp-text">' + esc(data.explanation) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    const languageAttribute = data.language === 'as' ? ' data-lang="as"' : ' data-lang="en"';

    return '<div class="poster"' + languageAttribute + ' data-type="' + data.type + '" data-ratio="' + data.ratio + '">' +
      '<div class="poster-inner">' + header + body + footer + '</div>' +
    '</div>';
  }

  /* ===== DIMENSIONS + TYPOGRAPHY ===== */

  function applyDimsAndTypo(poster) {
    const cfg = PKStore.loadCfg();
    const dims = RATIO_DIMS[poster.dataset.ratio] || RATIO_DIMS['4:5'];

    poster.style.width = dims.w + 'px';
    poster.style.height = dims.h + 'px';

    poster.style.setProperty('--fs-q', cfg.typography.questionSize + 'px');
    poster.style.setProperty('--fs-a', cfg.typography.answerSize + 'px');
    poster.style.setProperty('--fs-o', cfg.typography.optionSize + 'px');
    poster.style.setProperty('--fs-e', cfg.typography.explanationSize + 'px');
    poster.style.setProperty('--fs-h', cfg.typography.brandSize + 'px');
    poster.style.setProperty('--fs-b', cfg.typography.subjectSize + 'px');

    poster.style.setProperty('--font-as', '"' + getAssameseFont(cfg) + '", sans-serif');
    const englishFont = getEnglishFont(cfg);
    poster.style.setProperty('--font-en', englishFont.family);

    const align = (cfg.typography && cfg.typography.textAlign) || 'left';
    if (align === 'justify' || align === 'center' || align === 'right') {
      poster.setAttribute('data-align', align);
    } else {
      poster.removeAttribute('data-align');
    }

    const colors = (cfg.typography && cfg.typography.colors) || {};
    const setColor = (variable, value) => {
      if (value) poster.style.setProperty(variable, value);
      else poster.style.removeProperty(variable);
    };
    setColor('--color-q', colors.question);
    setColor('--color-a', colors.answer);
    setColor('--color-o', colors.option);
    setColor('--color-e', colors.explanation);
    setColor('--color-support', colors.support);

    const border = (cfg.typography && cfg.typography.posterBorder) || 'on';
    if (border === 'off') poster.setAttribute('data-border', 'off');
    else poster.removeAttribute('data-border');

    const borderWidth = (cfg.typography && Number.isFinite(cfg.typography.posterBorderWidth))
      ? cfg.typography.posterBorderWidth : 1;
    poster.style.setProperty('--poster-border-w', (borderWidth > 0 ? borderWidth : 0) + 'px');

    const questionHeadingColor = (cfg.typography && cfg.typography.qHeadColor) || '#ef4444';
    poster.style.setProperty('--q-head-color', questionHeadingColor);

    const questionOpacity = (cfg.typography && Number.isFinite(cfg.typography.qHeadOpacity))
      ? cfg.typography.qHeadOpacity : 0.8;
    poster.style.setProperty('--q-opacity', String(questionOpacity));

    const borderColor = (cfg.typography && cfg.typography.posterBorderColor) || '#d1d6dc';
    poster.style.setProperty('--poster-border-color', borderColor);

    const borderMargin = (cfg.typography && Number.isFinite(cfg.typography.posterBorderMargin))
      ? cfg.typography.posterBorderMargin : 8;
    poster.style.setProperty('--poster-border-margin', (borderMargin >= 0 ? borderMargin : 0) + 'px');

    const borderRadius = (cfg.typography && Number.isFinite(cfg.typography.posterBorderRadius))
      ? cfg.typography.posterBorderRadius : 6;
    poster.style.setProperty('--poster-radius', (borderRadius >= 0 ? borderRadius : 0) + 'px');

    /* ---- OPTION BOX BORDER ---- */
    const optBorderWidth = (cfg.typography && Number.isFinite(cfg.typography.optBorderWidth))
      ? cfg.typography.optBorderWidth : 1.5;
    poster.style.setProperty('--opt-border-w', (optBorderWidth >= 0 ? optBorderWidth : 1.5) + 'px');

    const optBorderColor = (cfg.typography && cfg.typography.optBorderColor) || '';
    if (optBorderColor) poster.style.setProperty('--opt-border-color', optBorderColor);
    else poster.style.removeProperty('--opt-border-color');

    const optRadius = (cfg.typography && Number.isFinite(cfg.typography.optRadius))
      ? cfg.typography.optRadius : 12;
    poster.style.setProperty('--opt-radius', (optRadius >= 0 ? optRadius : 12) + 'px');

    const optBg = (cfg.typography && cfg.typography.optBg) || '';
    if (optBg) poster.style.setProperty('--opt-bg', optBg);
    else poster.style.removeProperty('--opt-bg');

    /* ---- LINE BORDERS ---- */
    const lineBorderWidth = (cfg.typography && Number.isFinite(cfg.typography.lineBorderWidth))
      ? cfg.typography.lineBorderWidth : 1;
    poster.style.setProperty('--line-border-w', (lineBorderWidth >= 0 ? lineBorderWidth : 1) + 'px');

    const lineBorderColor = (cfg.typography && cfg.typography.lineBorderColor) || '';
    if (lineBorderColor) poster.style.setProperty('--line-border-color', lineBorderColor);
    else poster.style.removeProperty('--line-border-color');

    const expBorderWidth = (cfg.typography && Number.isFinite(cfg.typography.expBorderWidth))
      ? cfg.typography.expBorderWidth : 4;
    poster.style.setProperty('--exp-border-w', (expBorderWidth >= 0 ? expBorderWidth : 4) + 'px');

    const expBorderColor = (cfg.typography && cfg.typography.expBorderColor) || '';
    if (expBorderColor) poster.style.setProperty('--exp-border-color', expBorderColor);
    else poster.style.removeProperty('--exp-border-color');
  }

  /* ===== CONTENT FITTING ===== */

  function fitPoster(poster) {
    const body = poster.querySelector('.list');
    if (!body) return true;

    const cfg = PKStore.loadCfg();
    const base = {
      q: cfg.typography.questionSize,
      a: cfg.typography.answerSize,
      o: cfg.typography.optionSize,
      e: cfg.typography.explanationSize
    };

    const items = Array.from(body.querySelectorAll('.item'));
    const isDirectBatch = poster.dataset.type === 'direct' && items.length > 1;
    let scale = 1;

    function applyScale() {
      poster.style.setProperty('--fs-q', (base.q * scale) + 'px');
      poster.style.setProperty('--fs-a', (base.a * scale) + 'px');
      poster.style.setProperty('--fs-o', (base.o * scale) + 'px');
      poster.style.setProperty('--fs-e', (base.e * scale) + 'px');

      if (isDirectBatch) {
        const itemGap = Math.max(7, 16 * scale);
        const listMargin = Math.max(10, 28 * scale);
        body.style.marginTop = listMargin + 'px';
        body.style.marginBottom = listMargin + 'px';

        items.forEach((item, index) => {
          item.style.gap = itemGap + 'px';
          item.style.paddingTop = Math.max(6, (index === 0 ? 12 : 26) * scale) + 'px';
          item.style.paddingBottom = Math.max(6, 26 * scale) + 'px';
        });
      }
    }

    for (let index = 0; index <= 30; index++) {
      applyScale();
      if (body.scrollHeight <= body.clientHeight + 1) return true;
      scale = Math.max(0.40, scale - 0.02);
    }

    applyScale();
    return body.scrollHeight <= body.clientHeight + 1;
  }

  function scaleViewport(poster, viewport) {
    const width = viewport.clientWidth;
    const posterWidth = parseInt(poster.style.width, 10) || 1080;
    const scale = width / posterWidth;

    poster.style.position = 'absolute';
    poster.style.top = '0';
    poster.style.left = '0';
    poster.style.transformOrigin = 'top left';
    poster.style.transform = 'scale(' + scale + ')';

    const dims = RATIO_DIMS[poster.dataset.ratio] || RATIO_DIMS['4:5'];
    viewport.style.aspectRatio = dims.w + ' / ' + dims.h;
  }

  /* ===== QR CACHE — render once per URL, reuse as <img> ===== */
  const qrCache = { url: null, dataUrl: null };

  function renderQR(container, url) {
    if (!container) return;
    container.innerHTML = '';
    if (!url || !global.QRCode) return;

    /* Cache hit — instant */
    if (qrCache.url === url && qrCache.dataUrl) {
      const img = document.createElement('img');
      img.src = qrCache.dataUrl;
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.display = 'block';
      container.appendChild(img);
      return;
    }

    /* Cache miss — render QRCode in offscreen, extract data URL, cache */
    try {
      const temp = document.createElement('div');
      temp.style.cssText = 'position:fixed;left:-99999px;top:0;opacity:0;pointer-events:none;';
      document.body.appendChild(temp);

      new QRCode(temp, {
        text: url,
        width: 200,
        height: 200,
        correctLevel: QRCode.CorrectLevel.M
      });

      const qrCanvas = temp.querySelector('canvas');
      const qrImg = temp.querySelector('img');
      let dataUrl = null;

      if (qrCanvas) {
        try { dataUrl = qrCanvas.toDataURL('image/png'); } catch (_) {}
      }
      if (!dataUrl && qrImg && qrImg.src && qrImg.src.indexOf('data:') === 0) {
        dataUrl = qrImg.src;
      }

      temp.remove();

      if (dataUrl) {
        qrCache.url = url;
        qrCache.dataUrl = dataUrl;

        const img = document.createElement('img');
        img.src = dataUrl;
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.display = 'block';
        container.appendChild(img);
        return;
      }
    } catch (error) {
      console.error('QR generation failed:', error);
    }

    /* Fallback — direct render (if cache-miss extraction failed) */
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

  /* ===== STATUS ===== */

  function setStatus(text, type) {
    const status = $('formStatus');
    if (!status) return;
    status.textContent = text;
    status.className = 'form-status' + (type ? ' ' + type : '');
  }

  /* ===== LIVE PREVIEW ===== */

  function renderPreview() {
    const token = ++previewRenderToken;
    const data = readForm();
    const cfg = PKStore.loadCfg();
    const seq = PKStore.loadSeq();

    let previewData = data;
    let totalPages = 1;
    let capacityPerImage = 0;

    if (data.type === 'direct' && Array.isArray(data.questions) && data.questions.length > 0) {
      capacityPerImage = getCapacity(cfg, data.ratio);
      totalPages = Math.ceil(data.questions.length / capacityPerImage);

      if (totalPages > 1) {
        previewData = Object.assign({}, data, {
          questions: data.questions.slice(0, capacityPerImage),
          totalPages,
          pageNum: 1
        });
      }
    }

    const nextId = data.subjectCode
      ? PKStore.peekNextId(cfg, seq, data.subjectCode)
      : cfg.idSettings.prefix + '/.../--/--';

    const viewport = $('posterViewport');
    if (!viewport) return;
    viewport.innerHTML = buildPosterHTML(previewData, nextId);

    const poster = viewport.querySelector('.poster');
    applyDimsAndTypo(poster);
    renderQR(poster.querySelector('.f-qr'), cfg.branding.qrUrl);

    if ($('previewId')) $('previewId').textContent = nextId;

    const errors = validate(data);
    const downloadButton = $('downloadBtn');
    if (downloadButton) downloadButton.disabled = errors.length > 0;

    if (errors.length) setStatus(errors[0], 'error');
    else setStatus('Preparing preview...', '');

    const assamesePromise = data.language === 'as'
      ? waitForAssameseFont(getAssameseFont(cfg))
      : Promise.resolve(true);

    Promise.all([assamesePromise, waitForAllFonts()]).then(async results => {
      const fontLoaded = results[0];
      if (token !== previewRenderToken || !poster.isConnected) return;

      if (!fontLoaded && data.language === 'as') {
        console.warn('Selected Assamese font is not registered.');
      }

      if (data.type === 'math') {
        await typesetMathIn(poster);
        if (token !== previewRenderToken || !poster.isConnected) return;
      }

      requestAnimationFrame(() => {
        if (token !== previewRenderToken || !poster.isConnected) return;

        const fits = fitPoster(poster);
        scaleViewport(poster, viewport);
        if (errors.length) return;

        if (!fits) {
          setStatus('Content is too long for this image. Shorten the text or select another aspect ratio.', 'error');
          if (downloadButton) downloadButton.disabled = true;
        } else if (totalPages > 1) {
          setStatus(
            'Ready. ' + totalPages + ' images will be generated (' + data.questions.length + ' pairs, ' + capacityPerImage + ' per image).',
            'success'
          );
          if (downloadButton) downloadButton.disabled = false;
        } else {
          setStatus('Ready to generate.', 'success');
          if (downloadButton) downloadButton.disabled = false;
        }
      });
    }).catch(error => {
      console.error('[Workspace] Preview rendering failed:', error);
      setStatus('Preview could not be rendered. Check the browser console.', 'error');
    });
  }

  async function handleDownload() {
    if (!global.html2canvas) {
      alert('Export library failed to load. Check your connection.');
      return;
    }

    const data = readForm();
    const errors = validate(data);
    if (errors.length) {
      alert(errors[0]);
      return;
    }

    const cfg = PKStore.loadCfg();
    const fontName = getAssameseFont(cfg);
    const downloadButton = $('downloadBtn');
    if (downloadButton) downloadButton.disabled = true;

    try {
      await waitForAllFonts();

      if (data.language === 'as') {
        const fontLoaded = await waitForAssameseFont(fontName);
        if (!fontLoaded) console.warn('Custom font ' + fontName + ' was not detected.');
      }

      let chunks;
      let capacityPerImage = 1;

      if (data.type === 'direct' && Array.isArray(data.questions) && data.questions.length > 0) {
        capacityPerImage = getCapacity(cfg, data.ratio);
        chunks = [];
        for (let index = 0; index < data.questions.length; index += capacityPerImage) {
          chunks.push(data.questions.slice(index, index + capacityPerImage));
        }
      } else {
        chunks = [null];
      }

      const totalPages = chunks.length;
      let processed = 0;

      const dims = RATIO_DIMS[data.ratio] || RATIO_DIMS['4:5'];
      const maxDim = Math.max(dims.w, dims.h);
      const captureScale = Math.max(2, Math.min(3, 4000 / maxDim));

      for (let index = 0; index < totalPages; index++) {
        const chunk = chunks[index];
        const chunkData = chunk
          ? Object.assign({}, data, { questions: chunk, totalPages, pageNum: index + 1 })
          : Object.assign({}, data, { totalPages, pageNum: 1 });

        setStatus('Rendering page ' + (index + 1) + ' of ' + totalPages + '…', '');

        const offscreen = document.createElement('div');
        offscreen.style.cssText = 'position:fixed;left:-99999px;top:0;pointer-events:none';
        offscreen.innerHTML = buildPosterHTML(chunkData, 'PROVISIONAL');
        const poster = offscreen.querySelector('.poster');
        applyDimsAndTypo(poster);
        renderQR(poster.querySelector('.f-qr'), cfg.branding.qrUrl);
        document.body.appendChild(offscreen);

        let entry = null;

        try {
          void poster.offsetHeight;
          await new Promise(resolve => requestAnimationFrame(resolve));

          if (data.type === 'math') {
            await typesetMathIn(poster);
          }

          const fits = fitPoster(poster);
          if (!fits) {
            alert('Image ' + (index + 1) + ' of ' + totalPages + ' does not fit. ' + processed + ' image(s) already downloaded.');
            break;
          }

          /* Reserve ID — parallel DB writes now inside reserveIdAsync */
          entry = await PKStore.reserveIdAsync(
            cfg,
            PKStore.loadSeq(),
            data.subjectCode,
            data.subjectName
          );

          const badge = poster.querySelector('.h-badge');
          if (badge) badge.textContent = entry.id;

          void poster.offsetHeight;
          const bodyElement = poster.querySelector('.list');
          if (bodyElement && bodyElement.scrollHeight > bodyElement.clientHeight + 1) {
            fitPoster(poster);
          }

          await new Promise(resolve => requestAnimationFrame(resolve));

          /* Capture — imageTimeout reduced from 8000 to 5000 */
          const canvas = await global.html2canvas(poster, {
            scale: captureScale,
            backgroundColor: '#fafbfc',
            useCORS: true,
            allowTaint: false,
            logging: false,
            imageTimeout: 5000
          });

          /* toBlob — async PNG encode, no base64 step, doesn't block UI */
          const blob = await new Promise(function(resolve) {
            canvas.toBlob(resolve, 'image/png');
          });

          canvas.width = 0;
          canvas.height = 0;

          if (!blob) throw new Error('PNG encoding failed.');

          const imageUrl = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = imageUrl;
          anchor.download = entry.id.replace(/\//g, '-') + '.png';
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          setTimeout(function() { URL.revokeObjectURL(imageUrl); }, 10000);
        } finally {
          offscreen.remove();
        }

        processed++;

        /* Fire-and-forget history save — don't await, don't block button */
        if (global.PKHistory && entry) {
          global.PKHistory.save({
            app: 'poster',
            type: 'poster',
            nativeId: entry.id,
            metadata: {
              subject: data.subjectName || '',
              subjectCode: data.subjectCode || '',
              type: data.type || 'direct',
              language: data.language || 'en',
              ratio: data.ratio || '4:5',
              pageNum: index + 1,
              totalPages: totalPages
            }
          }).catch(function(historyError) {
            console.warn('[Workspace] Shared generated-content history save failed:', historyError);
          });
        }

        if (index < totalPages - 1) {
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      }

      if (processed > 0) {
        const dimsOutput = RATIO_DIMS[data.ratio] || RATIO_DIMS['4:5'];
        const outW = Math.round(dimsOutput.w * captureScale);
        const outH = Math.round(dimsOutput.h * captureScale);
        setStatus(processed + ' poster image(s) generated — ' + outW + ' × ' + outH + ' px', 'success');
      }
      setTimeout(renderPreview, 200);
    } catch (error) {
      console.error('[Workspace] Download failed:', error);
      alert('Download failed: ' + (error && error.message ? error.message : error));
    } finally {
      if (downloadButton) downloadButton.disabled = false;
    }
  }

  /* ===== SETTINGS RENDER ===== */

  function renderSettings() {
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const cfg = PKStore.loadCfg();

    const list = $('subjectList');
    if (list) {
      list.innerHTML = '';
      (Array.isArray(cfg.subjects) ? cfg.subjects : []).forEach(subject => {
        const row = document.createElement('div');
        row.className = 'subject-row';
        row.innerHTML =
          '<input class="subj-name-edit input" style="flex:1;min-width:100px" value="' + esc(subject.name) + '" data-code="' + esc(subject.code) + '">' +
          '<input class="subj-code-edit input" style="max-width:90px" value="' + esc(subject.code) + '" data-code="' + esc(subject.code) + '">' +
          '<button class="btn-secondary subj-save" data-code="' + esc(subject.code) + '" type="button">Save</button>' +
          '<button class="subj-remove" data-code="' + esc(subject.code) + '" type="button">Remove</button>';
        list.appendChild(row);
      });

      list.querySelectorAll('.subj-save').forEach(button => {
        button.addEventListener('click', () => { void saveSubjectEdit(button.dataset.code); });
      });
      list.querySelectorAll('.subj-remove').forEach(button => {
        button.addEventListener('click', () => { void removeSubject(button.dataset.code); });
      });
    }

    if ($('setIdPrefix')) $('setIdPrefix').value = cfg.idSettings.prefix;
    if ($('setPerSet')) $('setPerSet').value = cfg.idSettings.perSet;
    if ($('setStartSet')) $('setStartSet').value = cfg.idSettings.startSet;
    if ($('setStartQ')) $('setStartQ').value = cfg.idSettings.startQ;

    if ($('fsQuestion')) $('fsQuestion').value = cfg.typography.questionSize;
    if ($('fsOption')) $('fsOption').value = cfg.typography.optionSize;
    if ($('fsAnswer')) $('fsAnswer').value = cfg.typography.answerSize;
    if ($('fsExplanation')) $('fsExplanation').value = cfg.typography.explanationSize;
    if ($('fsBrand')) $('fsBrand').value = cfg.typography.brandSize || 26;
    if ($('fsSubject')) $('fsSubject').value = cfg.typography.subjectSize || 20;

    if ($('setTextAlign')) $('setTextAlign').value = cfg.typography.textAlign || 'left';
    if ($('qHeadColor')) $('qHeadColor').value = cfg.typography.qHeadColor || '#ef4444';

    if ($('qHeadOpacity')) {
      const opacity = Number.isFinite(cfg.typography.qHeadOpacity) ? cfg.typography.qHeadOpacity : 0.8;
      const percentage = Math.round(opacity * 100);
      $('qHeadOpacity').value = percentage;
      const label = $('qHeadOpacityVal');
      if (label) label.textContent = percentage;
    }

    if ($('setPosterBorder')) $('setPosterBorder').value = cfg.typography.posterBorder || 'on';
    if ($('setPosterBorderWidth')) {
      $('setPosterBorderWidth').value = Number.isFinite(cfg.typography.posterBorderWidth)
        ? cfg.typography.posterBorderWidth : 1;
    }
    if ($('setPosterBorderColor')) $('setPosterBorderColor').value = cfg.typography.posterBorderColor || '#d1d6dc';
    if ($('setPosterBorderMargin')) {
      $('setPosterBorderMargin').value = Number.isFinite(cfg.typography.posterBorderMargin)
        ? cfg.typography.posterBorderMargin : 8;
    }
    if ($('setPosterBorderRadius')) {
      $('setPosterBorderRadius').value = Number.isFinite(cfg.typography.posterBorderRadius)
        ? cfg.typography.posterBorderRadius : 6;
    }

    if ($('setOptBorderWidth')) {
      $('setOptBorderWidth').value = Number.isFinite(cfg.typography.optBorderWidth)
        ? cfg.typography.optBorderWidth : 1.5;
    }
    if ($('setOptBorderColor')) $('setOptBorderColor').value = cfg.typography.optBorderColor || '#e2e8f0';
    if ($('setOptRadius')) {
      $('setOptRadius').value = Number.isFinite(cfg.typography.optRadius)
        ? cfg.typography.optRadius : 12;
    }
    if ($('setOptBg')) $('setOptBg').value = cfg.typography.optBg || '#ffffff';

    if ($('setLineBorderWidth')) {
      $('setLineBorderWidth').value = Number.isFinite(cfg.typography.lineBorderWidth)
        ? cfg.typography.lineBorderWidth : 1;
    }
    if ($('setLineBorderColor')) $('setLineBorderColor').value = cfg.typography.lineBorderColor || '#e2e8f0';
    if ($('setExpBorderWidth')) {
      $('setExpBorderWidth').value = Number.isFinite(cfg.typography.expBorderWidth)
        ? cfg.typography.expBorderWidth : 4;
    }
    if ($('setExpBorderColor')) $('setExpBorderColor').value = cfg.typography.expBorderColor || '#4f46e5';

    const colors = cfg.typography.colors || {};
    if ($('colorQuestion')) $('colorQuestion').value = colors.question || '#0f172a';
    if ($('colorAnswer')) $('colorAnswer').value = colors.answer || '#0f172a';
    if ($('colorOption')) $('colorOption').value = colors.option || '#334155';
    if ($('colorExplanation')) $('colorExplanation').value = colors.explanation || '#334155';
    if ($('colorSupport')) $('colorSupport').value = colors.support || '#64748b';

    RATIO_ORDER.forEach(ratio => {
      const element = $('cap' + ratio.replace(':', ''));
      if (element) element.value = getCapacity(cfg, ratio);
    });

    if ($('setEnglishFont')) {
      const select = $('setEnglishFont');
      select.innerHTML = '';

      ENGLISH_FONT_PRESETS.forEach(preset => {
        const option = document.createElement('option');
        option.value = preset.id;
        option.textContent = preset.name;
        select.appendChild(option);
      });

      const customFonts = loadStoredCustomFonts();
      customFonts.forEach(record => {
        const option = document.createElement('option');
        option.value = record.id;
        option.textContent = 'Custom: ' + record.name;
        select.appendChild(option);
      });

      select.value = cfg.typography.englishFont || 'times';
      if (!select.value) select.value = 'times';
    }

    if ($('setAssameseFont')) $('setAssameseFont').value = getAssameseFont(cfg);
    if ($('setTopBrand')) $('setTopBrand').value = cfg.branding.topBrand || '';
    if ($('setBottomBrand')) $('setBottomBrand').value = cfg.branding.bottomBrand || '';
    if ($('setQrUrl')) $('setQrUrl').value = cfg.branding.qrUrl || '';

    const sequence = PKStore.loadSeq();
    const sequenceList = $('seqList');
    if (sequenceList) {
      sequenceList.innerHTML = '';
      (Array.isArray(cfg.subjects) ? cfg.subjects : []).forEach(subject => {
        const id = PKStore.peekNextId(cfg, sequence, subject.code);
        const row = document.createElement('div');
        row.className = 'seq-row';
        row.innerHTML = '<span>' + esc(subject.name) + '</span><span class="seq-val">' + esc(id) + '</span>';
        sequenceList.appendChild(row);
      });
    }

    renderHistory();
    requestAnimationFrame(() => window.scrollTo(0, scrollY));
  }

  function renderHistory() {
    const history = PKStore.loadHistory();
    const element = $('historyList');
    if (!element) return;

    if (!history.length) {
      element.innerHTML = '<p class="settings-help">No IDs generated yet.</p>';
      return;
    }

    const rows = history.slice().reverse().map(item => {
      const date = new Date(item.createdAt);
      const dateString = Number.isNaN(date.getTime())
        ? '' : date.toLocaleDateString() + ' ' + date.toLocaleTimeString();
      return '<tr>' +
        '<td style="font-family:ui-monospace,monospace;font-size:12px">' + esc(item.id) + '</td>' +
        '<td>' + esc(item.subjectName) + '</td>' +
        '<td>' + esc(item.subjectCode) + '</td>' +
        '<td style="text-align:center">' + esc(item.set) + '</td>' +
        '<td style="text-align:center">' + esc(item.question) + '</td>' +
        '<td style="font-size:12px;color:var(--muted)">' + esc(dateString) + '</td>' +
      '</tr>';
    }).join('');

    element.innerHTML = '<table style="width:100%;border-collapse:collapse;font-size:13px">' +
      '<thead><tr style="text-align:left;border-bottom:1px solid var(--border)">' +
        '<th style="padding:8px 4px">ID</th>' +
        '<th style="padding:8px 4px">Subject</th>' +
        '<th style="padding:8px 4px">Code</th>' +
        '<th style="padding:8px 4px;text-align:center">Set</th>' +
        '<th style="padding:8px 4px;text-align:center">Q#</th>' +
        '<th style="padding:8px 4px">Generated</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  /* ===== SUBJECT PERSISTENCE ===== */

  async function saveSubjectEdit(oldCode) {
    const rows = Array.from(document.querySelectorAll('.subject-row'));
    const row = rows.find(item => {
      const input = item.querySelector('.subj-name-edit');
      return input && input.dataset.code === oldCode;
    });

    if (!row) {
      msg('subjMsg', 'Could not find the subject row. Please refresh and try again.', false);
      return;
    }

    const nameInput = row.querySelector('.subj-name-edit');
    const codeInput = row.querySelector('.subj-code-edit');
    const saveButton = row.querySelector('.subj-save');
    const newName = nameInput.value.trim();
    const newCode = codeInput.value.trim().toUpperCase();

    if (!newName) {
      msg('subjMsg', 'Subject name is required.', false);
      nameInput.focus();
      return;
    }
    if (!/^[A-Z0-9()\[\]{},/\-_. ]{1,8}$/.test(newCode)) {
      msg('subjMsg', 'Code must be 1–8 characters: letters, numbers, brackets ( ) [ ] { }, comma, /, dash, underscore, dot or space.', false);
      codeInput.focus();
      return;
    }

    const cfg = PKStore.loadCfg();
    if (newCode !== oldCode && cfg.subjects.some(subject => subject.code === newCode)) {
      msg('subjMsg', 'This subject code is already in use.', false);
      codeInput.focus();
      return;
    }

    if (cfg.subjects.some(subject => subject.code !== oldCode &&
      String(subject.name).trim().toLowerCase() === newName.toLowerCase())) {
      msg('subjMsg', 'A subject with this name already exists.', false);
      nameInput.focus();
      return;
    }

    const subject = cfg.subjects.find(item => item.code === oldCode);
    if (!subject) {
      msg('subjMsg', 'Subject not found. Refresh the page and try again.', false);
      return;
    }

    const oldSequence = PKStore.loadSeq();
    let sequenceWasMigrated = false;
    if (saveButton) {
      saveButton.disabled = true;
      saveButton.textContent = 'Saving…';
    }

    try {
      if (newCode !== oldCode) {
        const oldKey = PKStore.encodeKey(oldCode);
        const newKey = PKStore.encodeKey(newCode);
        const migratedSequence = Object.assign({}, oldSequence);
        migratedSequence[newKey] = migratedSequence[newKey] || migratedSequence[oldKey] || {
          set: cfg.idSettings.startSet,
          q: cfg.idSettings.startQ
        };
        delete migratedSequence[oldKey];

        const sequenceResult = await PKStore.saveSeq(migratedSequence);
        if (!sequenceResult || !sequenceResult.ok) {
          throw new Error((sequenceResult && sequenceResult.error) || 'Could not save the updated subject sequence.');
        }
        sequenceWasMigrated = true;
      }

      subject.name = newName;
      subject.code = newCode;

      const configResult = await PKStore.saveCfg(cfg);
      if (!configResult || !configResult.ok) {
        if (sequenceWasMigrated) {
          const rollback = await PKStore.saveSeq(oldSequence);
          if (!rollback || !rollback.ok) {
            console.error('[Workspace] Sequence rollback failed after subject update failure.');
          }
        }
        throw new Error((configResult && configResult.error) || 'The database did not confirm the subject update.');
      }

      loadSubjectDropdown();
      renderSettings();
      msg('subjMsg', 'Subject updated and saved to the database.', true);
    } catch (error) {
      console.error('[Workspace] Subject update failed:', error);
      msg('subjMsg', 'Subject was not updated: ' + (error.message || error), false);
    } finally {
      if (saveButton && saveButton.isConnected) {
        saveButton.disabled = false;
        saveButton.textContent = 'Save';
      }
    }
  }

  async function removeSubject(code) {
    const cfg = PKStore.loadCfg();
    if (!Array.isArray(cfg.subjects) || cfg.subjects.length <= 1) {
      msg('subjMsg', 'At least one subject must remain.', false);
      return;
    }

    if (!confirm('Remove subject "' + code + '"? Previously generated ID history will be preserved.')) {
      return;
    }

    const removeButton = Array.from(document.querySelectorAll('.subj-remove'))
      .find(button => button.dataset.code === code);
    if (removeButton) {
      removeButton.disabled = true;
      removeButton.textContent = 'Removing…';
    }

    const oldSequence = PKStore.loadSeq();
    const nextSequence = Object.assign({}, oldSequence);
    delete nextSequence[PKStore.encodeKey(code)];

    const nextConfig = Object.assign({}, cfg, {
      subjects: cfg.subjects.filter(subject => subject.code !== code)
    });

    try {
      const sequenceResult = await PKStore.saveSeq(nextSequence);
      if (!sequenceResult || !sequenceResult.ok) {
        throw new Error((sequenceResult && sequenceResult.error) || 'Could not update the subject sequence.');
      }

      const configResult = await PKStore.saveCfg(nextConfig);
      if (!configResult || !configResult.ok) {
        const rollback = await PKStore.saveSeq(oldSequence);
        if (!rollback || !rollback.ok) {
          console.error('[Workspace] Sequence rollback failed after subject removal failure.');
        }
        throw new Error((configResult && configResult.error) || 'The database did not confirm subject removal.');
      }

      loadSubjectDropdown();
      renderSettings();
      msg('subjMsg', 'Subject removed and database updated. Existing ID history was preserved.', true);
    } catch (error) {
      console.error('[Workspace] Subject removal failed:', error);
      msg('subjMsg', 'Subject was not removed: ' + (error.message || error), false);
      if (removeButton && removeButton.isConnected) {
        removeButton.disabled = false;
        removeButton.textContent = 'Remove';
      }
    }
  }

  async function addSubject() {
    const nameInput = $('newSubjectName');
    const codeInput = $('newSubjectCode');
    const button = $('addSubjectBtn');
    if (!nameInput || !codeInput) return;

    const name = nameInput.value.trim();
    const code = codeInput.value.trim().toUpperCase();

    if (!name) {
      msg('subjMsg', 'Enter a subject name.', false);
      nameInput.focus();
      return;
    }
    if (!/^[A-Z0-9()\[\]{},/\-_. ]{1,8}$/.test(code)) {
      msg('subjMsg', 'Code must be 1–8 characters: letters, numbers, brackets ( ) [ ] { }, comma, /, dash, underscore, dot or space.', false);
      codeInput.focus();
      return;
    }

    const cfg = PKStore.loadCfg();
    if (cfg.subjects.some(subject => subject.code === code)) {
      msg('subjMsg', 'This subject code already exists.', false);
      codeInput.focus();
      return;
    }
    if (cfg.subjects.some(subject => String(subject.name).trim().toLowerCase() === name.toLowerCase())) {
      msg('subjMsg', 'A subject with this name already exists.', false);
      nameInput.focus();
      return;
    }

    cfg.subjects.push({ name, code });
    if (button) {
      button.disabled = true;
      button.textContent = 'Saving…';
    }
    msg('subjMsg', 'Saving subject to the database…', true);

    try {
      const configResult = await PKStore.saveCfg(cfg);
      if (!configResult || !configResult.ok) {
        throw new Error((configResult && configResult.error) || 'The database did not confirm the subject save.');
      }

      let sequenceWarning = '';
      const sequence = PKStore.loadSeq();
      const seqKey = PKStore.encodeKey(code);
      if (!sequence[seqKey]) {
        sequence[seqKey] = {
          set: cfg.idSettings.startSet,
          q: cfg.idSettings.startQ
        };
        const sequenceResult = await PKStore.saveSeq(sequence);
        if (!sequenceResult || !sequenceResult.ok) {
          sequenceWarning = ' The subject is saved, but its ID sequence could not be synced yet.';
        }
      }

      nameInput.value = '';
      codeInput.value = '';
      loadSubjectDropdown();
      renderSettings();
      msg('subjMsg', 'Subject added and saved to the database.' + sequenceWarning, !sequenceWarning);
    } catch (error) {
      console.error('[Workspace] Subject add failed:', error);
      msg('subjMsg', 'Subject was not saved: ' + (error.message || error), false);
      // Preserve both input values so the user can retry.
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = 'Add subject';
      }
    }
  }

  function msg(id, text, ok) {
    const element = $(id);
    if (!element) {
      console.warn('[Workspace] Message element not found:', id);
      return false;
    }
    element.textContent = String(text ?? '');
    element.className = 'field-msg' + (ok ? ' success' : '');
    element.setAttribute('role', ok ? 'status' : 'alert');
    element.setAttribute('aria-live', ok ? 'polite' : 'assertive');
    return true;
  }

  /* ===== AUTO-HEAL: create sequence entries for any subject that is missing one ===== */
  async function ensureSequencesForAllSubjects() {
    const cfg = PKStore.loadCfg();
    const subjects = Array.isArray(cfg.subjects) ? cfg.subjects : [];
    if (!subjects.length) return;

    const seq = PKStore.loadSeq();
    let changed = false;

    subjects.forEach(subject => {
      if (!subject || !subject.code) return;
      const key = PKStore.encodeKey(subject.code);
      if (!seq[key]) {
        seq[key] = {
          set: cfg.idSettings.startSet,
          q: cfg.idSettings.startQ
        };
        changed = true;
      }
    });

    if (!changed) return;

    try {
      const result = await PKStore.saveSeq(seq);
      if (result && result.ok) {
        console.log('[Workspace] Auto-created missing sequence entries for orphan subject(s).');
      } else {
        console.warn('[Workspace] Could not auto-create sequence entries:', result && result.error);
      }
    } catch (error) {
      console.warn('[Workspace] Auto-heal sequence save failed:', error && error.message ? error.message : error);
    }
  }

  /* ===== SETTINGS WIRING ===== */

  function wireSettings() {
    const addSubjectButton = $('addSubjectBtn');
    if (addSubjectButton) addSubjectButton.addEventListener('click', () => { void addSubject(); });

    const englishFontSelect = $('setEnglishFont');
    if (englishFontSelect) {
      englishFontSelect.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.englishFont = englishFontSelect.value || 'times';
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'English font setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const importInput = $('importFontInput');
    if (importInput) {
      importInput.addEventListener('change', async () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;

        const validExtensions = ['.ttf', '.otf', '.woff', '.woff2'];
        const fileName = file.name || '';
        const extension = '.' + fileName.split('.').pop().toLowerCase();

        if (!validExtensions.includes(extension)) {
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
          const displayName = fileName.replace(/\.[^.]+$/, '');
          const record = { id, name: displayName, dataUrl, format: extension.replace('.', '') };

          const loaded = await registerCustomFont(record);
          if (!loaded) {
            setFontImportMsg('Font could not be loaded. File may be invalid.', false);
            importInput.value = '';
            return;
          }

          const list = loadStoredCustomFonts();
          list.push(record);
          const saved = await saveStoredCustomFonts(list);

          if (!saved) {
            setFontImportMsg('Font could not be saved to the database. Please try again.', false);
            importInput.value = '';
            return;
          }

          const cfg = PKStore.loadCfg();
          cfg.typography.englishFont = id;
          const configSave = await PKStore.saveCfg(cfg);
          if (!configSave || !configSave.ok) {
            setFontImportMsg(
              'Font was saved, but selecting it in settings failed: ' +
              ((configSave && configSave.error) || 'database did not confirm the update.'),
              false
            );
            importInput.value = '';
            renderSettings();
            return;
          }

          setFontImportMsg('Font imported and saved: ' + displayName, true);
          renderSettings();
          renderPreview();
          importInput.value = '';
        } catch (error) {
          setFontImportMsg('Import failed: ' + (error && error.message ? error.message : error), false);
          importInput.value = '';
        }
      });
    }

    const assameseFontSelect = $('setAssameseFont');
    if (assameseFontSelect) {
      assameseFontSelect.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.assameseFont = ASSAMESE_FONTS.includes(assameseFontSelect.value)
          ? assameseFontSelect.value : 'Jyotirupa';
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Assamese font setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const idFields = {
      setIdPrefix: (cfg, value) => { cfg.idSettings.prefix = value.toUpperCase(); },
      setPerSet: (cfg, value) => { cfg.idSettings.perSet = Math.max(1, Number(value) || 99); },
      setStartSet: (cfg, value) => { cfg.idSettings.startSet = Math.max(1, Number(value) || 1); },
      setStartQ: (cfg, value) => { cfg.idSettings.startQ = Math.max(1, Number(value) || 1); }
    };

    Object.keys(idFields).forEach(id => {
      const element = $(id);
      if (!element) return;
      element.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        idFields[id](cfg, element.value);
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderSettings();
      });
    });

    const sizeValue = (value, fallback) => {
      const number = Number(value);
      return Number.isFinite(number) && number >= 6 ? number : fallback;
    };

    const typographyFields = {
      fsQuestion: (cfg, value) => { cfg.typography.questionSize = sizeValue(value, 24); },
      fsOption: (cfg, value) => { cfg.typography.optionSize = sizeValue(value, 20); },
      fsAnswer: (cfg, value) => { cfg.typography.answerSize = sizeValue(value, 24); },
      fsExplanation: (cfg, value) => { cfg.typography.explanationSize = sizeValue(value, 20); },
      fsBrand: (cfg, value) => { cfg.typography.brandSize = sizeValue(value, 26); },
      fsSubject: (cfg, value) => { cfg.typography.subjectSize = sizeValue(value, 20); }
    };

    Object.keys(typographyFields).forEach(id => {
      const element = $(id);
      if (!element) return;
      element.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        typographyFields[id](cfg, element.value);
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Typography setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    });

    RATIO_ORDER.forEach(ratio => {
      const element = $('cap' + ratio.replace(':', ''));
      if (!element) return;
      element.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        cfg.capacity = cfg.capacity || {};
        const number = Number(element.value);
        cfg.capacity[ratio] = Number.isFinite(number) && number > 0 ? Math.floor(number) : DEFAULT_CAPACITY;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Capacity setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    });

    const questionHeadingColorInput = $('qHeadColor');
    if (questionHeadingColorInput) {
      questionHeadingColorInput.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.qHeadColor = questionHeadingColorInput.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Colour setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const questionHeadingOpacityInput = $('qHeadOpacity');
    if (questionHeadingOpacityInput) {
      questionHeadingOpacityInput.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        const percentage = Number(questionHeadingOpacityInput.value);
        const opacity = Number.isFinite(percentage) ? Math.max(0.1, Math.min(1, percentage / 100)) : 0.8;
        cfg.typography.qHeadOpacity = opacity;
        const result = await PKStore.saveCfg(cfg);
        const label = $('qHeadOpacityVal');
        if (label) label.textContent = Math.round(opacity * 100);
        if (!result || !result.ok) {
          msg('subjMsg', 'Opacity setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const alignmentSelect = $('setTextAlign');
    if (alignmentSelect) {
      alignmentSelect.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.textAlign = alignmentSelect.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Text alignment was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const resetAlignment = $('resetAlign');
    if (resetAlignment) {
      resetAlignment.addEventListener('click', async () => {
        const cfg = PKStore.loadCfg();
        delete cfg.typography.textAlign;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Text alignment could not be reset: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderSettings();
        renderPreview();
      });
    }

    const borderSelect = $('setPosterBorder');
    if (borderSelect) {
      borderSelect.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.posterBorder = borderSelect.value === 'off' ? 'off' : 'on';
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Poster border setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const borderWidthInput = $('setPosterBorderWidth');
    if (borderWidthInput) {
      borderWidthInput.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        const number = Number(borderWidthInput.value);
        cfg.typography.posterBorderWidth = Number.isFinite(number) && number >= 0 ? number : 1;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Border width was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const borderColorInput = $('setPosterBorderColor');
    if (borderColorInput) {
      borderColorInput.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.posterBorderColor = borderColorInput.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Border colour was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const borderMarginInput = $('setPosterBorderMargin');
    if (borderMarginInput) {
      borderMarginInput.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        const number = Number(borderMarginInput.value);
        cfg.typography.posterBorderMargin = Number.isFinite(number) && number >= 0 ? number : 8;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Border margin was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const borderRadiusInput = $('setPosterBorderRadius');
    if (borderRadiusInput) {
      borderRadiusInput.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        const number = Number(borderRadiusInput.value);
        cfg.typography.posterBorderRadius = Number.isFinite(number) && number >= 0 ? number : 6;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Border radius was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    /* ---- OPTION BOX BORDER ---- */
    const optBorderWidthInput = $('setOptBorderWidth');
    if (optBorderWidthInput) {
      optBorderWidthInput.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        const number = Number(optBorderWidthInput.value);
        cfg.typography.optBorderWidth = Number.isFinite(number) && number >= 0 ? number : 1.5;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Option border width was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const optBorderColorInput = $('setOptBorderColor');
    if (optBorderColorInput) {
      optBorderColorInput.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.optBorderColor = optBorderColorInput.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Option border colour was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const optRadiusInput = $('setOptRadius');
    if (optRadiusInput) {
      optRadiusInput.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        const number = Number(optRadiusInput.value);
        cfg.typography.optRadius = Number.isFinite(number) && number >= 0 ? number : 12;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Option corner radius was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const optBgInput = $('setOptBg');
    if (optBgInput) {
      optBgInput.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.optBg = optBgInput.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Option background colour was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    /* ---- LINE BORDERS ---- */
    const lineBorderWidthInput = $('setLineBorderWidth');
    if (lineBorderWidthInput) {
      lineBorderWidthInput.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        const number = Number(lineBorderWidthInput.value);
        cfg.typography.lineBorderWidth = Number.isFinite(number) && number >= 0 ? number : 1;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Line border width was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const lineBorderColorInput = $('setLineBorderColor');
    if (lineBorderColorInput) {
      lineBorderColorInput.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.lineBorderColor = lineBorderColorInput.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Line border colour was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const expBorderWidthInput = $('setExpBorderWidth');
    if (expBorderWidthInput) {
      expBorderWidthInput.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        const number = Number(expBorderWidthInput.value);
        cfg.typography.expBorderWidth = Number.isFinite(number) && number >= 0 ? number : 4;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Explanation border width was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const expBorderColorInput = $('setExpBorderColor');
    if (expBorderColorInput) {
      expBorderColorInput.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.expBorderColor = expBorderColorInput.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Explanation border colour was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    }

    const colorFields = {
      colorQuestion: 'question',
      colorAnswer: 'answer',
      colorOption: 'option',
      colorExplanation: 'explanation',
      colorSupport: 'support'
    };

    Object.keys(colorFields).forEach(id => {
      const element = $(id);
      if (!element) return;
      element.addEventListener('input', async () => {
        const cfg = PKStore.loadCfg();
        cfg.typography.colors = cfg.typography.colors || {};
        cfg.typography.colors[colorFields[id]] = element.value;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Text colour was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    });

    const resetColors = $('resetColors');
    if (resetColors) {
      resetColors.addEventListener('click', async () => {
        const cfg = PKStore.loadCfg();
        delete cfg.typography.colors;
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Text colours could not be reset: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderSettings();
        renderPreview();
      });
    }

    const brandingFields = {
      setTopBrand: (cfg, value) => { cfg.branding.topBrand = value; },
      setBottomBrand: (cfg, value) => { cfg.branding.bottomBrand = value; },
      setQrUrl: (cfg, value) => { cfg.branding.qrUrl = value; }
    };

    Object.keys(brandingFields).forEach(id => {
      const element = $(id);
      if (!element) return;
      element.addEventListener('change', async () => {
        const cfg = PKStore.loadCfg();
        brandingFields[id](cfg, element.value.trim());
        const result = await PKStore.saveCfg(cfg);
        if (!result || !result.ok) {
          msg('subjMsg', 'Branding setting was not saved: ' + ((result && result.error) || 'database did not confirm the update.'), false);
          return;
        }
        renderPreview();
      });
    });

    const resetSequenceButton = $('resetAllSeq');
    if (resetSequenceButton) {
      resetSequenceButton.addEventListener('click', async () => {
        if (!confirm('Reset all subject sequences to the starting set/question?')) return;
        const button = $('resetAllSeq');
        const cfg = PKStore.loadCfg();
        if (button) button.disabled = true;

        try {
          const result = await PKStore.resetAllSeq(cfg);
          if (!result || !result.ok) {
            throw new Error((result && result.error) || 'The database did not confirm the sequence reset.');
          }
          renderSettings();
          renderPreview();
          msg('subjMsg', 'All subject sequences were reset and saved to the database.', true);
        } catch (error) {
          console.error('[Workspace] Sequence reset failed:', error);
          msg('subjMsg', 'Sequences were not reset: ' + (error.message || error), false);
        } finally {
          if (button) button.disabled = false;
        }
      });
    }
  }

  /* ===== CREATE FORM WIRING ===== */

  function wireCreate() {
    document.querySelectorAll('.ws-tab').forEach(tab => {
      tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    document.querySelectorAll('.seg-btn[data-type]').forEach(button => {
      button.addEventListener('click', () => setType(button.dataset.type));
    });

    document.querySelectorAll('.seg-btn[data-lang]').forEach(button => {
      button.addEventListener('click', () => setLanguage(button.dataset.lang));
    });

    document.querySelectorAll('.ratio-btn').forEach(button => {
      button.addEventListener('click', () => setRatio(button.dataset.ratio));
    });

    ['inpSubject', 'inpDirectBatch', 'inpMcqStructured', 'inpMathInput'].forEach(id => {
      const element = $(id);
      if (!element) return;
      element.addEventListener('input', renderPreview);
      element.addEventListener('change', renderPreview);
    });

    if ($('previewBtn')) $('previewBtn').addEventListener('click', renderPreview);
    if ($('downloadBtn')) $('downloadBtn').addEventListener('click', handleDownload);

    window.addEventListener('resize', () => {
      const viewport = $('posterViewport');
      const poster = viewport && viewport.querySelector('.poster');
      if (poster) scaleViewport(poster, viewport);
    });
  }

  /* ===== INIT ===== */

  async function init() {
    // Ensure data is loaded before rendering or allowing any save operation.
    try {
      if (!PKStore.isReady()) {
        await PKStore.bootstrap();
      }
      if (!PKStore.isReady()) {
        throw new Error('Workspace database is not ready.');
      }
    } catch (error) {
      console.error('[Workspace] Database loading failed:', error);
      setStatus('Unable to load saved data. Please refresh and try again.', 'error');
      msg('subjMsg', 'Database connection failed. Existing data has not been modified.', false);
      return false;
    }

    let cfg;
    try {
      cfg = PKStore.loadCfg();
      if (!cfg || typeof cfg !== 'object') {
        throw new Error('Invalid workspace configuration.');
      }
      if (!Array.isArray(cfg.subjects)) {
        throw new Error('Saved subjects data is invalid. No changes were made.');
      }

      // Normalize missing configuration fields for display only. Do not write
      // normalized defaults to Firebase automatically during startup.
      if (!cfg.idSettings || typeof cfg.idSettings !== 'object') {
        cfg.idSettings = { prefix: 'PK', perSet: 99, startSet: 1, startQ: 1 };
      }
      if (!cfg.idSettings.prefix) cfg.idSettings.prefix = 'PK';
      if (!Number.isFinite(cfg.idSettings.perSet) || cfg.idSettings.perSet < 1) cfg.idSettings.perSet = 99;
      if (!Number.isFinite(cfg.idSettings.startSet) || cfg.idSettings.startSet < 1) cfg.idSettings.startSet = 1;
      if (!Number.isFinite(cfg.idSettings.startQ) || cfg.idSettings.startQ < 1) cfg.idSettings.startQ = 1;

      if (!cfg.typography || typeof cfg.typography !== 'object') cfg.typography = {};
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

      if (!cfg.capacity || typeof cfg.capacity !== 'object') cfg.capacity = {};
      RATIO_ORDER.forEach(ratio => {
        if (!Number.isFinite(cfg.capacity[ratio]) || cfg.capacity[ratio] < 1) {
          cfg.capacity[ratio] = DEFAULT_CAPACITY;
        }
      });
    } catch (error) {
      console.error('[Workspace] Configuration error:', error);
      setStatus('Workspace configuration could not be loaded: ' + (error.message || error), 'error');
      return false;
    }

    try {
      loadSubjectDropdown();

      // Wire handlers once, even if init() is called again after navigating back.
      if (!eventHandlersWired) {
        wireCreate();
        wireSettings();
        eventHandlersWired = true;
      }

      switchTab('create');
      await loadAllCustomFonts();
      await ensureSequencesForAllSubjects();
      renderPreview();
      console.log('[Workspace] Initialized successfully.');
      return true;
    } catch (error) {
      console.error('[Workspace] Initialization failed:', error);
      setStatus('Workspace initialization failed: ' + (error.message || error), 'error');
      return false;
    }
  }

  global.PKWorkspace = { init, renderPreview };
})(window);
