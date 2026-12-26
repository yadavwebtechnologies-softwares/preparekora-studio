(function (global) {
  'use strict';

  const W = 'https://preparekora-studio.yadavsubba2003.workers.dev';
  const SESSION_KEY = 'pk_studio_session';

  const DEFAULT_CFG = {
    version: 2,
    password: '08092003',
    subjects: [{ name: 'General Knowledge', code: 'GK' }],
    idSettings: { prefix: 'PK', perSet: 99, startSet: 1, startQ: 1 },
    typography: {
      questionSize: 100, optionSize: 98, answerSize: 96, explanationSize: 96,
      brandSize: 26, subjectSize: 20
    },
    branding: { topBrand: 'preparekora.in', bottomBrand: 'preparekora.in', qrUrl: '' }
  };

  let cfgCache = null;
  let seqCache = null;
  let histCache = null;
  let fontsCache = null;
  let bootstrapped = false;

  function getToken() {
    return sessionStorage.getItem(SESSION_KEY);
  }

  function authHeaders() {
    const t = getToken();
    return t ? { 'Authorization': 'Bearer ' + t } : {};
  }

  function fireAndForget(path, method, body) {
    const t = getToken();
    if (!t) return;

    fetch(W + path, {
      method: method,
      headers: Object.assign(
        { 'Content-Type': 'application/json' },
        authHeaders()
      ),
      body: body !== undefined ? JSON.stringify(body) : undefined
    }).catch(function () {});
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function deepMerge(base, o) {
    if (!o || typeof o !== 'object') return base;

    for (const k of Object.keys(o)) {
      const v = o[k];

      if (
        v &&
        typeof v === 'object' &&
        !Array.isArray(v) &&
        base[k] &&
        typeof base[k] === 'object'
      ) {
        base[k] = deepMerge(base[k], v);
      } else {
        base[k] = v;
      }
    }

    return base;
  }

  async function bootstrap() {
    if (bootstrapped) return;

    const t = getToken();

    if (!t) {
      bootstrapped = true;
      return;
    }

    try {
      const [cfgR, seqR, histR, fontsR] = await Promise.all([
        fetch(W + '/api/poster/config', { headers: authHeaders() }),
        fetch(W + '/api/poster/data/seq', { headers: authHeaders() }),
        fetch(W + '/api/poster/data/hist', { headers: authHeaders() }),
        fetch(W + '/api/poster/data/fonts', { headers: authHeaders() })
      ]);

      cfgCache = cfgR.ok
        ? await cfgR.json().then(d => d.config || null).catch(() => null)
        : null;

      seqCache = seqR.ok
        ? await seqR.json().then(d => d.value || {}).catch(() => ({}))
        : {};

      histCache = histR.ok
        ? await histR.json().then(d => d.value || []).catch(() => [])
        : [];

      fontsCache = fontsR.ok
        ? await fontsR.json().then(d => d.value || []).catch(() => [])
        : [];

    } catch (e) {
      console.warn('[PKStore] bootstrap failed', e);
    }

    bootstrapped = true;
  }

  function loadCfg() {
    return deepMerge(clone(DEFAULT_CFG), cfgCache || {});
  }

  function saveCfg(cfg) {
    cfgCache = clone(cfg);
    fireAndForget('/api/poster/config', 'PUT', cfg);
  }

  function loadSeq() {
    return clone(seqCache || {});
  }

  function saveSeq(seq) {
    seqCache = clone(seq);
    fireAndForget('/api/poster/data/seq', 'PUT', seq);
  }

  function loadHistory() {
    return clone(histCache || []);
  }

  function saveHistory(h) {
    histCache = clone(h);
    fireAndForget('/api/poster/data/hist', 'PUT', h);
  }

  function getCustomFonts() {
    return clone(fontsCache || []);
  }

  function setCustomFonts(list) {
    fontsCache = clone(list);
    fireAndForget('/api/poster/data/fonts', 'PUT', list);
  }

  function getSubjectSeq(seq, code, cfg) {
    return seq[code] || {
      set: cfg.idSettings.startSet,
      q: cfg.idSettings.startQ
    };
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function buildId(cfg, code, s) {
    return `${cfg.idSettings.prefix}/${code}/${pad2(s.set)}/${pad2(s.q)}`;
  }

  function peekNextId(cfg, seq, code) {
    return buildId(cfg, code, getSubjectSeq(seq, code, cfg));
  }

  function idExists(history, id) {
    return history.some(h => h.id === id);
  }

  function reserveId(cfg, seq, code, subjectName) {
    const history = loadHistory();

    let s = getSubjectSeq(seq, code, cfg);
    let id = buildId(cfg, code, s);
    let guard = 0;

    while (idExists(history, id) && guard < 100000) {
      s = { set: s.set, q: s.q + 1 };

      if (s.q > cfg.idSettings.perSet) {
        s.set += 1;
        s.q = 1;
      }

      id = buildId(cfg, code, s);
      guard++;
    }

    let nextSet = s.set;
    let nextQ = s.q + 1;

    if (nextQ > cfg.idSettings.perSet) {
      nextSet += 1;
      nextQ = 1;
    }

    seq[code] = { set: nextSet, q: nextQ };
    saveSeq(seq);

    const entry = {
      id: id,
      subjectName: subjectName,
      subjectCode: code,
      set: s.set,
      question: s.q,
      createdAt: new Date().toISOString()
    };

    history.push(entry);
    saveHistory(history);

    return entry;
  }

  function resetAllSeq(cfg) {
    const empty = {};

    cfg.subjects.forEach(s => {
      empty[s.code] = {
        set: cfg.idSettings.startSet,
        q: cfg.idSettings.startQ
      };
    });

    saveSeq(empty);
    return empty;
  }

  function setSession() {
    /* no-op — portal session used */
  }

  function clearSession() {
    /* no-op */
  }

  function hasSession() {
    return Boolean(getToken());
  }

  global.PKStore = {
    bootstrap: bootstrap,
    loadCfg,
    saveCfg,
    DEFAULT_CFG,
    loadSeq,
    saveSeq,
    getSubjectSeq,
    peekNextId,
    reserveId,
    resetAllSeq,
    loadHistory,
    saveHistory,
    getCustomFonts,
    setCustomFonts,
    setSession,
    clearSession,
    hasSession
  };

})(window);
