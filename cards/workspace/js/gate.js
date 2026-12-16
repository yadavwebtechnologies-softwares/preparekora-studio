(function (global) {
  'use strict';
  const $ = id => document.getElementById(id);

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  let pin = '';
  let failCount = 0;
  const MAX_ATTEMPTS = 5;
  const MAX_LENGTH = 12;

  // ---------- display ----------

  function updateDisplay() {
    const el = $('workspace-pin-input');
    if (el) el.value = pin;
  }

  function setMsg(text, cls) {
    const m = $('workspace-pin-message');
    if (!m) return;
    m.textContent = text || '';
    m.className = 'gate-msg' + (cls ? ' ' + cls : '');
  }

  function setLockout(text) {
    const el = $('workspace-pin-lockout');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  function shake() {
    const panel = $('workspace-pin-panel');
    if (!panel) return;
    panel.classList.remove('shake');
    void panel.offsetWidth;
    panel.classList.add('shake');
  }

  // ---------- keypad ----------

  function buildKeypad() {
    const keypad = $('workspace-pin-keypad');
    if (!keypad) return;

    // Remove any previously injected digit buttons but keep static ones if present.
    keypad.querySelectorAll('button[data-pin-key]').forEach(b => b.remove());

    const clearBtn = $('workspace-pin-clear');
    const backBtn = $('workspace-pin-backspace');

    const digits = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const digitButtons = digits.map(d => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.pinKey = String(d);
      b.textContent = String(d);
      b.addEventListener('click', () => press(String(d)));
      return b;
    });

    // Rebuild in 3-column order: digits 0-8 then Clear, digit 9, Delete
    keypad.innerHTML = '';
    for (let i = 0; i < 9; i++) keypad.appendChild(digitButtons[i]);

    const clear = document.createElement('button');
    clear.type = 'button';
    clear.id = 'workspace-pin-clear';
    clear.className = 'keypad-action';
    clear.textContent = 'Clear';
    clear.addEventListener('click', () => {
      pin = '';
      updateDisplay();
      setMsg('');
    });
    keypad.appendChild(clear);

    keypad.appendChild(digitButtons[9]);

    const back = document.createElement('button');
    back.type = 'button';
    back.id = 'workspace-pin-backspace';
    back.className = 'keypad-action';
    back.setAttribute('aria-label', 'Delete last digit');
    back.textContent = 'Delete';
    back.addEventListener('click', () => {
      pin = pin.slice(0, -1);
      updateDisplay();
      setMsg('');
    });
    keypad.appendChild(back);

    const submitBtn = $('workspace-pin-submit');
    if (submitBtn && !submitBtn.dataset.wired) {
      submitBtn.dataset.wired = '1';
      submitBtn.addEventListener('click', tryUnlock);
    }
  }

  // ---------- input handling ----------

  function press(d) {
    if (failCount >= MAX_ATTEMPTS) return;
    if (pin.length >= MAX_LENGTH) return;

    pin += d;
    updateDisplay();
    setMsg('');
    if (pin.length >= 4) tryUnlock();
  }

  function tryUnlock() {
    const cfg = PKStore.loadCfg();
    const expected = String(cfg.password || '');

    if (!expected) {
      setMsg('No password configured. Contact the administrator.', 'error');
      return;
    }

    if (pin === expected) {
      setMsg('Unlocked.', 'success');
      setTimeout(() => {
        PKStore.setSession();
        global.PKApp.showWorkspace();
      }, 260);
      return;
    }

    // Match old behaviour: only auto-reject once typed length equals password length
    if (pin.length >= expected.length) {
      failCount++;
      shake();
      pin = '';
      updateDisplay();

      if (failCount >= MAX_ATTEMPTS) {
        setMsg('Incorrect password.', 'error');
        setLockout('Too many failed attempts. Reload the page to try again.');
        const keypad = $('workspace-pin-keypad');
        if (keypad) keypad.querySelectorAll('button').forEach(b => { b.disabled = true; });
        const submit = $('workspace-pin-submit');
        if (submit) submit.disabled = true;
      } else {
        const remaining = MAX_ATTEMPTS - failCount;
        setMsg(
          'Incorrect password. ' + remaining + ' attempt' +
          (remaining === 1 ? '' : 's') + ' remaining.',
          'error'
        );
      }
    }
  }

  // ---------- lifecycle ----------

  function openGate() {
    pin = '';
    failCount = 0;
    updateDisplay();
    setMsg('');
    setLockout('');
    buildKeypad();
    const keypad = $('workspace-pin-keypad');
    if (keypad) keypad.querySelectorAll('button').forEach(b => { b.disabled = false; });
    const submit = $('workspace-pin-submit');
    if (submit) submit.disabled = false;

    $('introScreen').hidden = true;
    $('gateScreen').hidden = false;
  }

  function closeGate() {
    $('gateScreen').hidden = true;
    $('introScreen').hidden = false;
  }

  function init() {
    const goBtn = $('goToWorkspace');
    if (goBtn) goBtn.addEventListener('click', openGate);

    const backBtn = $('gateBack');
    if (backBtn) backBtn.addEventListener('click', closeGate);

    // Keyboard support (gate visible only)
    document.addEventListener('keydown', e => {
      const gate = $('gateScreen');
      if (!gate || gate.hidden) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        press(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        pin = pin.slice(0, -1);
        updateDisplay();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        tryUnlock();
      } else if (e.key === 'Escape') {
        pin = '';
        updateDisplay();
        setMsg('');
      }
    });
  }

  global.PKGate = { init, openGate, closeGate };
})(window);
