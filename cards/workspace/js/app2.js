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

  function boot() {
    const btn = $('goToWorkspace');
    if (btn) {
      btn.addEventListener('click', function () {
        PKStore.setSession();
        showWorkspace();
      });
    }

    if (PKStore.hasSession()) showWorkspace();
    else showIntro();
  }

  global.PKApp = { showIntro, showWorkspace };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})(window);
