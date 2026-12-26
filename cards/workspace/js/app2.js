(function (global) {
  'use strict';

  const $ = id => document.getElementById(id);

  function showIntro() {
    const ws = $('workspaceScreen');
    const intro = $('introScreen');

    if (ws) ws.hidden = true;
    if (intro) intro.hidden = false;

    window.scrollTo(0, 0);
  }

  function showWorkspace() {
    const intro = $('introScreen');
    const ws = $('workspaceScreen');

    if (intro) intro.hidden = true;
    if (ws) ws.hidden = false;

    global.PKWorkspace.init();
  }

  async function boot() {
    if (!sessionStorage.getItem('pk_studio_session')) {
      window.location.replace('../../index.html');
      return;
    }

    try {
      PKStore.setSession();
    } catch (e) {}

    try {
      await PKStore.bootstrap();
    } catch (e) {
      console.warn('[app2] bootstrap failed:', e);
    }

    showWorkspace();
  }

  global.PKApp = {
    showIntro,
    showWorkspace
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

})(window);
