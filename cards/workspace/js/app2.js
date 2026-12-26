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
    if (global.PKStore && typeof global.PKStore.isReady === 'function' && !global.PKStore.isReady()) {
      alert('Saved Workspace data has not loaded yet. Please reload and try again.');
      return;
    }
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
      if (global.PKStore && typeof global.PKStore.setSession === 'function') {
        global.PKStore.setSession();
      }
      await global.PKStore.bootstrap();
      if (typeof global.PKStore.isReady === 'function' && !global.PKStore.isReady()) {
        throw new Error('Workspace data did not finish loading.');
      }
    } catch (error) {
      console.error('[app2] Could not load saved workspace data:', error);
      alert('Your saved Workspace data could not be loaded. No default data has been saved over it. Please check your connection and sign in again.\n\nDetails: ' + (error.message || error));
      return;
    }

    showWorkspace();
  }

  global.PKApp = { showIntro, showWorkspace };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})(window);
