STEP 08 — REPLACE ONLY cards/poster/js/store.js
================================================

Purpose
-------
This is an intermediate, backward-compatible Store update. It keeps the
current synchronous PKStore.reserveId() API so the existing workspace.js
continues to generate poster IDs while the database-save flow is upgraded.
It adds awaited/checked persistence methods for the next Workspace.js patch.

IMPORTANT
---------
1. Back up the current js/store.js first.
2. Replace the complete contents of cards/poster/js/store.js with the code below.
3. Do NOT change app2.js or workspace.js in this step.
4. Test that the Workspace opens and that Create > Preview still works.
5. This step alone does not yet fix the Add Subject success message. That is the
   next workspace.js step, where the returned save result will be awaited.

FULL store.js
-------------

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
  let seqCache = {};
  let histCache = [];
  let fontsCache = [];
  let cfgConfirmed = null;
  let seqConfirmed = {};
  let histConfirmed = [];
  let fontsConfirmed = [];
  let bootstrapped = false;
  let bootstrapPromise = null;
  const writeQueues = new Map();

  function getToken() {
    try { return sessionStorage.getItem(SESSION_KEY); }
    catch (_) { return null; }
  }

  function authHeaders() {
    const token = getToken();
    return token ? { Authorization: 'Bearer ' + token } : {};
  }

  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function deepMerge(base, obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return base;
    for (const key of Object.keys(obj)) {
      const value = obj[key];
      if (value && typeof value === 'object' && !Array.isArray(value) &&
          base[key] && typeof base[key] === 'object' && !Array.isArray(base[key])) {
        base[key] = deepMerge(base[key], value);
      } else {
        base[key] = value && typeof value === 'object' ? clone(value) : value;
      }
    }
    return base;
  }

  async function apiRequest(path, method, body) {
    if (!getToken()) {
      throw new Error('Workspace session is missing or expired. Please sign in again.');
    }

    const options = {
      method: method || 'GET',
      headers: Object.assign({ Accept: 'application/json' }, authHeaders())
    };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetch(W + path, options);
    } catch (_) {
      throw new Error('Could not connect to the Workspace database service.');
    }

    const raw = await response.text();
    let data = null;
    if (raw) {
      try { data = JSON.parse(raw); }
      catch (_) { data = { message: raw }; }
    }

    if (!response.ok) {
      const message = data && (data.message || data.error || data.detail);
      throw new Error(message || ('Request failed with HTTP ' + response.status + '.'));
    }
    if (data && (data.ok === false || data.success === false)) {
      throw new Error(data.message || data.error || 'The server rejected the request.');
    }
    return data;
  }

  function makeSaveResult(ok, error) {
    return ok ? { ok: true } : { ok: false, error: error || 'Database save failed.' };
  }

  // Serializes writes to the same endpoint. On failure, restore the last
  // server-confirmed cache only when no newer local write has replaced it.
  function queueWrite(path, value, cacheFns) {
    if (!bootstrapped) {
      return Promise.resolve(makeSaveResult(false, 'Workspace data has not loaded from the database yet.'));
    }

    let snapshot;
    try { snapshot = clone(value); }
    catch (_) { return Promise.resolve(makeSaveResult(false, 'Data could not be prepared for saving.')); }

    const previous = writeQueues.get(path) || Promise.resolve();
    cacheFns.set(clone(snapshot));

    const current = previous.catch(() => undefined).then(async () => {
      try {
        await apiRequest(path, 'PUT', snapshot);
        cacheFns.confirm(clone(snapshot));
        return makeSaveResult(true);
      } catch (error) {
        if (JSON.stringify(cacheFns.get()) === JSON.stringify(snapshot)) {
          cacheFns.set(clone(cacheFns.confirmed()));
        }
        console.error('[PKStore] Save failed for ' + path + ':', error.message);
        return makeSaveResult(false, error.message);
      }
    });

    writeQueues.set(path, current);
    current.finally(() => {
      if (writeQueues.get(path) === current) writeQueues.delete(path);
    });
    return current;
  }

  async function bootstrap() {
    if (bootstrapped) return true;
    if (bootstrapPromise) return bootstrapPromise;
    if (!getToken()) {
      throw new Error('Workspace session is missing. Please sign in again.');
    }

    bootstrapPromise = (async () => {
      const [cfgData, seqData, histData, fontsData] = await Promise.all([
        apiRequest('/api/poster/config', 'GET'),
        apiRequest('/api/poster/data/seq', 'GET'),
        apiRequest('/api/poster/data/hist', 'GET'),
        apiRequest('/api/poster/data/fonts', 'GET')
      ]);

      cfgCache = cfgData && cfgData.config && typeof cfgData.config === 'object'
        ? clone(cfgData.config) : null;
      seqCache = seqData && seqData.value && typeof seqData.value === 'object'
        ? clone(seqData.value) : {};
      histCache = histData && Array.isArray(histData.value) ? clone(histData.value) : [];
      fontsCache = fontsData && Array.isArray(fontsData.value) ? clone(fontsData.value) : [];

      cfgConfirmed = clone(cfgCache);
      seqConfirmed = clone(seqCache);
      histConfirmed = clone(histCache);
      fontsConfirmed = clone(fontsCache);
      bootstrapped = true;
      return true;
    })();

    try {
      return await bootstrapPromise;
    } catch (error) {
      bootstrapped = false;
      cfgCache = null;
      seqCache = {};
      histCache = [];
      fontsCache = [];
      cfgConfirmed = null;
      seqConfirmed = {};
      histConfirmed = [];
      fontsConfirmed = [];
      console.error('[PKStore] Bootstrap failed:', error.message);
      throw error;
    } finally {
      bootstrapPromise = null;
    }
  }

  function isReady() { return bootstrapped; }

  function loadCfg() {
    return deepMerge(clone(DEFAULT_CFG), cfgCache || {});
  }

  function saveCfg(cfg) {
    return queueWrite('/api/poster/config', cfg, {
      get: () => cfgCache,
      set: value => { cfgCache = value; },
      confirm: value => { cfgConfirmed = value; },
      confirmed: () => cfgConfirmed
    });
  }

  function loadSeq() { return clone(seqCache || {}); }

  function saveSeq(seq) {
    return queueWrite('/api/poster/data/seq', seq, {
      get: () => seqCache,
      set: value => { seqCache = value; },
      confirm: value => { seqConfirmed = value; },
      confirmed: () => seqConfirmed
    });
  }

  function loadHistory() { return clone(histCache || []); }

  function saveHistory(history) {
    return queueWrite('/api/poster/data/hist', history, {
      get: () => histCache,
      set: value => { histCache = value; },
      confirm: value => { histConfirmed = value; },
      confirmed: () => histConfirmed
    });
  }

  function getCustomFonts() { return clone(fontsCache || []); }

  function setCustomFonts(list) {
    return queueWrite('/api/poster/data/fonts', list, {
      get: () => fontsCache,
      set: value => { fontsCache = value; },
      confirm: value => { fontsConfirmed = value; },
      confirmed: () => fontsConfirmed
    });
  }

  function getSubjectSeq(seq, code, cfg) {
    return seq[code] || { set: cfg.idSettings.startSet, q: cfg.idSettings.startQ };
  }

  function pad2(number) { return String(number).padStart(2, '0'); }

  function buildId(cfg, code, sequence) {
    return cfg.idSettings.prefix + '/' + code + '/' + pad2(sequence.set) + '/' + pad2(sequence.q);
  }

  function peekNextId(cfg, seq, code) {
    return buildId(cfg, code, getSubjectSeq(seq, code, cfg));
  }

  function idExists(history, id) {
    return history.some(item => item.id === id);
  }

  // Backward-compatible synchronous ID reservation for the currently deployed
  // workspace.js. The sequence/history writes are tracked and can be awaited
  // through reserveIdAsync() in the next Workspace patch.
  function reserveId(cfg, seq, code, subjectName) {
    const history = loadHistory();
    let sequence = getSubjectSeq(seq, code, cfg);
    let id = buildId(cfg, code, sequence);
    let guard = 0;

    while (idExists(history, id) && guard < 100000) {
      sequence = { set: sequence.set, q: sequence.q + 1 };
      if (sequence.q > cfg.idSettings.perSet) {
        sequence.set += 1;
        sequence.q = 1;
      }
      id = buildId(cfg, code, sequence);
      guard++;
    }
    if (guard >= 100000) throw new Error('Could not reserve a unique generated ID.');

    let nextSet = sequence.set;
    let nextQ = sequence.q + 1;
    if (nextQ > cfg.idSettings.perSet) { nextSet++; nextQ = 1; }

    seq[code] = { set: nextSet, q: nextQ };
    const entry = {
      id,
      subjectName,
      subjectCode: code,
      set: sequence.set,
      question: sequence.q,
      createdAt: new Date().toISOString()
    };
    history.push(entry);

    saveSeq(seq).then(result => {
      if (!result.ok) console.error('[PKStore] Generated sequence was not saved:', result.error);
    });
    saveHistory(history).then(result => {
      if (!result.ok) console.error('[PKStore] Generated ID history was not saved:', result.error);
    });
    return entry;
  }

  // Fully awaitable reservation for the next Workspace.js patch.
  async function reserveIdAsync(cfg, seq, code, subjectName) {
    const oldSeq = loadSeq();
    const oldHistory = loadHistory();
    const nextSeq = clone(oldSeq);
    const nextHistory = clone(oldHistory);

    let sequence = getSubjectSeq(nextSeq, code, cfg);
    let id = buildId(cfg, code, sequence);
    let guard = 0;
    while (idExists(nextHistory, id) && guard < 100000) {
      sequence = { set: sequence.set, q: sequence.q + 1 };
      if (sequence.q > cfg.idSettings.perSet) { sequence.set++; sequence.q = 1; }
      id = buildId(cfg, code, sequence);
      guard++;
    }
    if (guard >= 100000) throw new Error('Could not reserve a unique generated ID.');

    let nextSet = sequence.set;
    let nextQ = sequence.q + 1;
    if (nextQ > cfg.idSettings.perSet) { nextSet++; nextQ = 1; }
    nextSeq[code] = { set: nextSet, q: nextQ };
    const entry = {
      id,
      subjectName,
      subjectCode: code,
      set: sequence.set,
      question: sequence.q,
      createdAt: new Date().toISOString()
    };
    nextHistory.push(entry);

    const seqResult = await saveSeq(nextSeq);
    if (!seqResult.ok) throw new Error(seqResult.error);
    const historyResult = await saveHistory(nextHistory);
    if (!historyResult.ok) {
      const rollback = await saveSeq(oldSeq);
      if (!rollback.ok) console.error('[PKStore] Failed to roll back generated sequence.');
      throw new Error(historyResult.error);
    }
    Object.keys(seq).forEach(key => { delete seq[key]; });
    Object.assign(seq, nextSeq);
    return entry;
  }

  function resetAllSeq(cfg) {
    const empty = {};
    (cfg.subjects || []).forEach(subject => {
      empty[subject.code] = {
        set: cfg.idSettings.startSet,
        q: cfg.idSettings.startQ
      };
    });
    return saveSeq(empty);
  }

  async function flush() {
    const pending = Array.from(writeQueues.values());
    const results = await Promise.all(pending);
    return results.every(result => result && result.ok);
  }

  function setSession() { /* Portal session is managed by the parent application. */ }
  function clearSession() { /* Portal session is managed by the parent application. */ }
  function hasSession() { return Boolean(getToken()); }

  global.PKStore = {
    bootstrap,
    isReady,
    loadCfg,
    saveCfg,
    DEFAULT_CFG,
    loadSeq,
    saveSeq,
    getSubjectSeq,
    peekNextId,
    reserveId,
    reserveIdAsync,
    resetAllSeq,
    loadHistory,
    saveHistory,
    getCustomFonts,
    setCustomFonts,
    flush,
    setSession,
    clearSession,
    hasSession
  };
})(window);
