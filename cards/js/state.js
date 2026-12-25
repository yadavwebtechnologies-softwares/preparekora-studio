(function initState(global){
  'use strict';

  const VERSION = 3;
  const W = 'https://preparekora-studio.yadavsubba2003.workers.dev';
  const SESSION_KEY = 'pk_studio_session';

  const SUBJECT_CODES = {
    'Mathematics':       'MATH',
    'Reasoning':         'REAS',
    'General Knowledge': 'GK',
    'History':           'HIST',
    'Geography':         'GEO',
    'Current Affairs':   'CA',
    'Computer':          'COMP',
    'Custom':            'CUST'
  };

  const VALID_MODES = ['bi', 'en', 'as'];
  const DEFAULT_MODE = 'bi';

  let testData = null;
  let serialCache = {};
  const listeners = [];

  function getToken() { return sessionStorage.getItem(SESSION_KEY); }

  async function bootstrapSerials() {
    const token = getToken();
    if (!token) return;
    try {
      const r = await fetch(W + '/api/studio/data/mtSerial', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if (r.ok) {
        const d = await r.json();
        if (d.value && typeof d.value === 'object') {
          serialCache = d.value;
        }
      }
    } catch (e) {}
  }

  function subjectCode(subject) {
    if (!subject) return 'GEN';
    const key = String(subject).trim();
    if (SUBJECT_CODES[key]) return SUBJECT_CODES[key];
    const lower = key.toLowerCase();
    for (const [k, v] of Object.entries(SUBJECT_CODES)) {
      if (k.toLowerCase() === lower) return v;
    }
    const letters = key.replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4);
    return letters || 'CUST';
  }

  function pad3(n) { return String(n).padStart(3, '0'); }

  function buildId(subject, serialNum) {
    return 'MT-' + subjectCode(subject) + '-' + pad3(serialNum);
  }

  function getSerial(subject) {
    const code = subjectCode(subject || '');
    const v = parseInt(serialCache[code], 10);
    return (Number.isFinite(v) && v >= 0) ? v : 0;
  }

  function peekMTId(subject) {
    return buildId(subject, getSerial(subject) + 1);
  }

  async function consumeMTId(subject) {
    const code = subjectCode(subject || '');
    const current = parseInt(serialCache[code], 10) || 0;
    const next = current + 1;
    const id = buildId(subject, next);

    serialCache[code] = String(next);

    const token = getToken();
    if (token) {
      try {
        await fetch(W + '/api/studio/data/mtSerial', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify(serialCache)
        });
      } catch (e) {
        console.warn('[state] serial sync failed', e);
      }
    }

    return id;
  }

  // testData — memory only (regenerated per test)
  function load() { testData = null; return null; }

  function save(data) {
    if (!data || !Array.isArray(data.questions)) return false;
    testData = Object.assign({}, data, { __v: VERSION, updatedAt: Date.now() });
    emit();
    return true;
  }

  function reset() { testData = null; emit(); }
  function get() { return testData; }
  function has() {
    return !!(testData && Array.isArray(testData.questions) && testData.questions.length);
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function(){};
    listeners.push(fn);
    return function(){
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    };
  }

  function emit() {
    const detail = testData;
    listeners.slice().forEach(function(fn){
      try { fn(detail); } catch (e) { console.error('[PKState listener]', e); }
    });
    try {
      global.dispatchEvent(new CustomEvent('pk:testdatachanged', { detail }));
    } catch (e) {}
  }

  function normalizeMode(m) {
    const mode = String(m || '').trim().toLowerCase();
    return VALID_MODES.includes(mode) ? mode : DEFAULT_MODE;
  }

  function buildTestData(opts) {
    opts = opts || {};
    const s = String(opts.subject || '').trim() || 'General Knowledge';
    const subtopic = String(opts.subtopic || '').trim();
    const list = Array.isArray(opts.questions) ? opts.questions : [];
    return {
      mtId: String(opts.mtId || '').trim(),
      subject: s,
      subtopic: subtopic,
      subjectCode: subjectCode(s),
      title: String(opts.title || '').trim() || (s + ' — MCQ Practice Paper'),
      examType: String(opts.examType || '').trim(),
      examName: String(opts.examName || '').trim(),
      qrUrl: String(opts.qrUrl || '').trim(),
      mode: normalizeMode(opts.mode),
      totalQuestions: list.length,
      questions: list,
      createdAt: Date.now()
    };
  }

  global.PKState = {
    VERSION: VERSION,
    SUBJECT_CODES: SUBJECT_CODES,
    VALID_MODES: VALID_MODES,
    DEFAULT_MODE: DEFAULT_MODE,
    subjectCode: subjectCode,
    peekMTId: peekMTId,
    consumeMTId: consumeMTId,
    getSerial: getSerial,
    buildTestData: buildTestData,
    load: load,
    save: save,
    reset: reset,
    get: get,
    has: has,
    onChange: onChange
  };

  window.PK_SETTINGS_READY = (async function bootstrap() {
    await bootstrapSerials();

    const token = getToken();
    if (!token) return;

    const keys = [
      ['pdfFontSizes',    'pk.pdfFontSizes.v3'],
      ['pdfTextColors',   'pk.pdfTextColors.v2'],
      ['pdfFontFamilies', 'pk.pdfFontFamilies'],
      ['pdfColumns',      'pk.pdfColumns'],
      ['pdfMathSizes',    'pk.pdfMathSizes.v2'],
      ['pdfUploadedFonts','pk.pdfUploadedFonts']
    ];

    for (const [remote, local] of keys) {
      try {
        const r = await fetch(W + '/api/studio/data/' + remote, {
          headers: { 'Authorization': 'Bearer ' + token }
        });
        if (!r.ok) continue;
        const d = await r.json();
        if (d.value !== null && d.value !== undefined) {
          localStorage.setItem(local, JSON.stringify(d.value));
        }
      } catch (e) {}
    }
  })();

  console.info('[PKState] Initialized (RTDB-backed).');

})(window);
