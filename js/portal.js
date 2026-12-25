(function () {
  'use strict';

  const CFG = window.PK_CONFIG;
  const WORKER_URL = CFG.WORKER_URL;
  const SESSION_KEY = CFG.SESSION_KEY;
  const AUTHED_KEY = CFG.AUTHED_KEY;

  const $ = id => document.getElementById(id);

  function showScreen(name) {
    $('login-screen').hidden = name !== 'login';
    $('home-screen').hidden = name !== 'home';
  }

  async function verifySession(token) {
    try {
      const resp = await fetch(`${WORKER_URL}/api/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      return resp.ok;
    } catch (e) { return false; }
  }

  function clearSession() {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(AUTHED_KEY);
    sessionStorage.removeItem('pk_studio_unlocked'); // legacy compat
  }

  function lock() {
    clearSession();
    $('login-email').value = '';
    $('login-password').value = '';
    $('login-msg').textContent = '';
    $('login-msg').classList.remove('success');
    showScreen('login');
  }

  function initLogin() {
    const form = $('login-form');
    const msg = $('login-msg');
    const submit = $('login-submit');

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const email = $('login-email').value.trim();
      const password = $('login-password').value;

      if (!email || !password) {
        msg.textContent = 'Enter email and password.';
        return;
      }

      submit.disabled = true;
      submit.textContent = 'Signing in...';
      msg.textContent = '';
      msg.classList.remove('success');

      try {
        const resp = await fetch(`${WORKER_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await resp.json();

        if (resp.ok && data.sessionToken) {
          sessionStorage.setItem(SESSION_KEY, data.sessionToken);
          sessionStorage.setItem(AUTHED_KEY, 'true');
          sessionStorage.setItem('pk_studio_unlocked', 'true'); // legacy compat for card inline checks
          msg.textContent = 'Signed in.';
          msg.classList.add('success');
          setTimeout(() => {
            showScreen('home');
            if (window.PKPortalRefreshAdminButton) window.PKPortalRefreshAdminButton();
          }, 250);
        } else {
          msg.textContent = data.error || 'Sign in failed.';
        }
      } catch (err) {
        msg.textContent = 'Connection error. Try again.';
      } finally {
        submit.disabled = false;
        submit.textContent = 'Sign in';
      }
    });
  }

  async function boot() {
    initLogin();
    $('lock-btn').addEventListener('click', lock);

    // Show admin button if logged in as admin
    const showAdminIfEligible = async () => {
      const token = sessionStorage.getItem(SESSION_KEY);
      if (!token) return;
      try {
        const resp = await fetch(`${WORKER_URL}/api/auth/me`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!resp.ok) return;
        const data = await resp.json();
        if (data.role === 'admin') {
          const btn = $('admin-btn');
          if (btn) btn.style.display = '';
        }
      } catch (e) {}
    };
    window.PKPortalRefreshAdminButton = showAdminIfEligible;
    showAdminIfEligible();

    const saved = sessionStorage.getItem(SESSION_KEY);
    const authed = sessionStorage.getItem(AUTHED_KEY);

    if (saved && authed === 'true') {
      const valid = await verifySession(saved);
      if (valid) { showScreen('home'); return; }
      clearSession();
    }

    showScreen('login');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
