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
        // Clone arrays and nested objects as well. Without this, loadCfg() could
        // return the same subjects array held in cfgCache; pushing a subject
        // would mutate the cache before the database save had succeeded.
        base[key] = value && typeof value === 'object' ? clone(value) : value;
      }
    }
    return base;
  }

  async function apiRequest(path, method, body) {
    if (!getToken()) {
      throw new Error('Your workspace session has expired. Please sign in again.');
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
      throw new Error('Unable to reach the database service. Check your connection and try again.');
    }

    const raw = await response.text();
    let data = null;
    if (raw) {
      try { data = JSON.parse(raw); }
      catch (_) { data = { message: raw }; }
    }

    if (!response.ok) {
      const message = data && (data.message || data.error || data.detail);
      throw new Error(message || ('Database request failed (HTTP ' + response.status + ').'));
    }
    if (data && (data.ok === false || data.success === false)) {
      throw new Error(data.message || data.error || 'The database rejected the save request.');
    }
    return data;
  }

  // Writes are serialized per endpoint. The cache is updated optimistically so
  // previews remain responsive, but a failed request rolls back only if no newer
  // value has replaced this write in the meantime.
  function queueWrite(path, value, updateCache, readCache) {
    let snapshot;
    try { snapshot = clone(value); }
    catch (_) { return Promise.resolve({ ok: false, error: 'The data could not be prepared for saving.' }); }

    if (!bootstrapped) {
      return Promise.resolve({ ok: false, error: 'Workspace data has not loaded from the database yet. Please reload and try again.' });
    }

    const previousCache = typeof readCache === 'function' ? clone(readCache()) : undefined;
    if (typeof updateCache === 'function') updateCache(clone(snapshot));

    const previous = writeQueues.get(path) || Promise.resolve();
    const current = previous
      .catch(() => undefined)
      .then(async () => {
        await apiRequest(path, 'PUT', snapshot);
        return { ok: true };
      })
      .catch(error => {
        if (typeof updateCache === 'function' && typeof readCache === 'function') {
          let currentCache;
          try { currentCache = readCache(); } catch (_) { currentCache = undefined; }
          if (JSON.stringify(currentCache) === JSON.stringify(snapshot)) {
            updateCache(previousCache);
          }
        }
        console.error('[PKStore] Save failed for ' + path + ':', error.message);
        return { ok: false, error: error.message || 'Database save failed.' };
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
    if (!getToken()) throw new Error('Workspace session is missing. Please sign in again.');

    bootstrapPromise = (async () => {
      // Load every dataset before allowing writes. Several endpoints use PUT
      // replacement semantics, so writing after a partial read could erase
      // sequence/history/font records that were not loaded.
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

      bootstrapped = true;
      return true;
    })();

    try {
      return await bootstrapPromise;
    } catch (error) {
      // Keep bootstrapped false. Never allow a default config to be saved after
      // a failed config read.
      cfgCache = null;
      bootstrapped = false;
      console.error('[PKStore] Bootstrap failed; saved configuration was not changed:', error.message);
      throw error;
    } finally {
      bootstrapPromise = null;
    }
  }

  function isReady() { return bootstrapped; }

  function loadCfg() {
    if (!bootstrapped) throw new Error('Workspace data is not ready. Load the database data before reading settings.');
    return deepMerge(clone(DEFAULT_CFG), cfgCache || {});
  }

  function saveCfg(cfg) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      return Promise.resolve({ ok: false, error: 'Invalid workspace settings.' });
    }
    return queueWrite('/api/poster/config', cfg, value => { cfgCache = value; }, () => cfgCache);
  }

  function loadSeq() { return clone(seqCache || {}); }
  function saveSeq(seq) {
    return queueWrite('/api/poster/data/seq', seq, value => { seqCache = value; }, () => seqCache);
  }

  function loadHistory() { return clone(histCache || []); }
  function saveHistory(history) {
    return queueWrite('/api/poster/data/hist', history, value => { histCache = value; }, () => histCache);
  }

  function getCustomFonts() { return clone(fontsCache || []); }
  function setCustomFonts(list) {
    return queueWrite('/api/poster/data/fonts', list, value => { fontsCache = value; }, () => fontsCache);
  }

  function getSubjectSeq(seq, code, cfg) {
    return seq[code] || { set: cfg.idSettings.startSet, q: cfg.idSettings.startQ };
  }

  function pad2(number) { return String(number).padStart(2, '0'); }
  function buildId(cfg, code, sequence) {
    return `${cfg.idSettings.prefix}/${code}/${pad2(sequence.set)}/${pad2(sequence.q)}`;
  }

  function peekNextId(cfg, seq, code) {
    return buildId(cfg, code, getSubjectSeq(seq, code, cfg));
  }

  function idExists(history, id) {
    return history.some(item => item.id === id);
  }

  async function reserveId(cfg, seq, code, subjectName) {
    const oldSeq = clone(seq || {});
    const oldHistory = loadHistory();
    const nextSeq = clone(oldSeq);
    const nextHistory = clone(oldHistory);

    let sequence = getSubjectSeq(nextSeq, code, cfg);
    let id = buildId(cfg, code, sequence);
    let guard = 0;

    while (idExists(nextHistory, id) && guard < 100000) {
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
    if (nextQ > cfg.idSettings.perSet) {
      nextSet += 1;
      nextQ = 1;
    }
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
    if (!seqResult || !seqResult.ok) {
      throw new Error((seqResult && seqResult.error) || 'Could not save the generated ID sequence.');
    }

    const historyResult = await saveHistory(nextHistory);
    if (!historyResult || !historyResult.ok) {
      // Roll the sequence back so a failed history write does not consume an ID.
      const rollback = await saveSeq(oldSeq);
      if (!rollback || !rollback.ok) {
        console.error('[PKStore] Sequence rollback failed after history save failure.');
      }
      throw new Error((historyResult && historyResult.error) || 'Could not save generated ID history.');
    }

    // Keep the caller's sequence object in sync for the remainder of this operation.
    Object.keys(seq).forEach(key => { delete seq[key]; });
    Object.assign(seq, nextSeq);
    return entry;
  }

  async function resetAllSeq(cfg) {
    const empty = {};
    (cfg.subjects || []).forEach(subject => {
      empty[subject.code] = {
        set: cfg.idSettings.startSet,
        q: cfg.idSettings.startQ
      };
    });
    const result = await saveSeq(empty);
    if (!result || !result.ok) {
      throw new Error((result && result.error) || 'Could not reset subject sequences in the database.');
    }
    return empty;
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
    loadCfg, saveCfg, DEFAULT_CFG,
    loadSeq, saveSeq, getSubjectSeq,
    peekNextId, reserveId, resetAllSeq,
    loadHistory, saveHistory,
    getCustomFonts, setCustomFonts,
    flush,
    setSession, clearSession, hasSession
  };
})(window);
