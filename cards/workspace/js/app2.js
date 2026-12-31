(function (global) {
  'use strict';

  const $ = id => document.getElementById(id);
  const SESSION_KEY = 'pk_studio_session';

  let workspaceStartPromise = null;

  function hasSession() {
    try {
      return Boolean(sessionStorage.getItem(SESSION_KEY));
    } catch (error) {
      console.error('[app2] Could not read the workspace session:', error);
      return false;
    }
  }

  function showIntro() {
    const workspace = $('workspaceScreen');
    const intro = $('introScreen');

    if (workspace) workspace.hidden = true;
    if (intro) intro.hidden = false;

    window.scrollTo(0, 0);
  }

  function showStartupError(error) {
    const workspace = $('workspaceScreen');
    const intro = $('introScreen');

    if (workspace) workspace.hidden = true;
    if (intro) intro.hidden = false;

    const message = error && error.message
      ? error.message
      : 'Unknown startup error.';

    console.error('[app2] Workspace startup failed:', error);

    window.alert(
      'Your saved Workspace data could not be loaded, so the Workspace was not started. ' +
      'No default configuration was intentionally saved over your existing data. ' +
      'Check your connection and sign in again.\n\nDetails: ' + message
    );
  }

  async function ensureStoreReady() {
    /* Poll for PKStore — handles script load timing.
       store.js must finish executing before PKStore is available. */
    const start = Date.now();
    const maxWait = 3000;

    while (Date.now() - start < maxWait) {
      if (global.PKStore && typeof global.PKStore.bootstrap === 'function') {
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    if (!global.PKStore || typeof global.PKStore.bootstrap !== 'function') {
      console.error('[app2] PKStore diagnostic:', {
        exists: Boolean(global.PKStore),
        type: typeof global.PKStore,
        hasBootstrap: global.PKStore ? typeof global.PKStore.bootstrap : 'N/A',
        keys: global.PKStore ? Object.keys(global.PKStore) : [],
        waitedMs: Date.now() - start
      });
      throw new Error('The Workspace data module (PKStore) did not load.');
    }

    if (typeof global.PKStore.isReady === 'function' && global.PKStore.isReady()) {
      return true;
    }

    await global.PKStore.bootstrap();

    if (typeof global.PKStore.isReady === 'function' && !global.PKStore.isReady()) {
      throw new Error('The database bootstrap did not complete successfully.');
    }

    return true;
  }

  async function startWorkspace() {
    if (!hasSession()) {
      window.location.replace('../../index.html');
      return false;
    }

    const intro = $('introScreen');
    const workspace = $('workspaceScreen');

    if (!workspace) {
      throw new Error('Workspace screen element was not found.');
    }

    await ensureStoreReady();

    if (typeof global.PKStore.setSession === 'function') {
      global.PKStore.setSession();
    }

    if (!global.PKWorkspace || typeof global.PKWorkspace.init !== 'function') {
      throw new Error('The Workspace application module (PKWorkspace) did not load.');
    }

    // Show the workspace before initialization so preview sizing can measure
    // its real layout width. If initialization fails, it is hidden again.
    if (intro) intro.hidden = true;
    workspace.hidden = false;

    const initialized = await global.PKWorkspace.init();
    if (initialized === false) {
      throw new Error('Workspace initialization was not completed. Check the browser console for details.');
    }

    window.scrollTo(0, 0);
    return true;
  }

  function showWorkspace() {
    if (workspaceStartPromise) return workspaceStartPromise;

    workspaceStartPromise = startWorkspace()
      .catch(error => {
        showStartupError(error);
        return false;
      })
      .finally(() => {
        workspaceStartPromise = null;
      });

    return workspaceStartPromise;
  }

  async function boot() {
    if (!hasSession()) {
      window.location.replace('../../index.html');
      return;
    }

    try {
      await showWorkspace();
    } catch (error) {
      // showWorkspace normally handles its own errors. This is a final guard
      // so startup never produces an unhandled promise rejection.
      showStartupError(error);
    }
  }

  function wireIntroButton() {
    const button = $('goToWorkspace');
    if (!button || button.dataset.pkAppWired === '1') return;

    button.dataset.pkAppWired = '1';
    button.addEventListener('click', () => {
      void showWorkspace();
    });
  }

  global.PKApp = {
    showIntro,
    showWorkspace
  };

  function initializeApp() {
    wireIntroButton();
    void boot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeApp, { once: true });
  } else {
    initializeApp();
  }

})(window);
