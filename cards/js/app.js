(function initApp(global, document){
  'use strict';

  /* ================= CONFIGURATION ================= */

  const API_BASE = 'https://preparekora-studio.yadavsubba2003.workers.dev';

  const TABS = ['paper', 'math', 'settings'];
  const DEFAULT_TAB = 'paper';

  const INACTIVITY_TIMEOUT = 6 * 60 * 1000;
  const MOUSE_ACTIVITY_THROTTLE = 1000;


  /* ================= ELEMENTS ================= */

  const dashboard = document.getElementById('studio-dashboard');

  const sections = {
    paper: document.getElementById('tool-paper'),
    math: document.getElementById('tool-math'),
    settings: document.getElementById('tool-settings')
  };

  const tabButtons = Array.from(
    document.querySelectorAll('.tool-tabs button[data-tool]')
  );

  const header = document.getElementById('header');
  const brandHomeLink = document.getElementById('brand-home-link');
  const navigation = document.getElementById('studio-navigation');
  const burger = document.getElementById('nav-toggle');
  const logoutButton = document.getElementById('nav-logout-btn');


  /* ================= APPLICATION STATE ================= */

  let currentTab = null;
  let workspaceUnlocked = false;
  let inactivityTimer = null;
  let inactivityDeadline = 0;
  let lastMouseActivity = 0;
  let logoutInProgress = false;


  /* ================================================================
     HELPERS
     ================================================================ */

  function isMobile(){
    return global.matchMedia('(max-width: 760px)').matches;
  }

  function hasSession(){
    try {
      return Boolean(sessionStorage.getItem('pk_studio_session'));
    } catch (e) {
      return false;
    }
  }

  function clearPortalSession(){
    try {
      sessionStorage.removeItem('pk_studio_session');
      sessionStorage.removeItem('pk_studio_authed');
      sessionStorage.removeItem('pk_studio_unlocked');
    } catch (e) {}
  }

  function redirectToPortal(){
    clearPortalSession();
    window.location.replace('../index.html');
  }


  /* ================================================================
     INACTIVITY TIMER
     ================================================================ */

  function stopInactivityTimer(){
    if(inactivityTimer){
      global.clearTimeout(inactivityTimer);
      inactivityTimer = null;
    }
    inactivityDeadline = 0;
  }

  function scheduleInactivityLogout(){
    if(!workspaceUnlocked){
      stopInactivityTimer();
      return;
    }

    if(inactivityTimer){
      global.clearTimeout(inactivityTimer);
      inactivityTimer = null;
    }

    let last = Date.now();

    try{
      if(global.PKSettings && typeof global.PKSettings.getLastActivity === 'function'){
        const la = global.PKSettings.getLastActivity();
        if(la > 0) last = la;
      }
    }catch(e){}

    inactivityDeadline = last + INACTIVITY_TIMEOUT;

    const remaining = inactivityDeadline - Date.now();

    if(remaining <= 0){
      automaticLogout();
      return;
    }

    inactivityTimer = global.setTimeout(checkInactivityTimeout, remaining);
  }

  async function checkInactivityTimeout(){
    if(!workspaceUnlocked){
      stopInactivityTimer();
      return;
    }

    const remaining = inactivityDeadline - Date.now();

    if(remaining > 0){
      inactivityTimer = global.setTimeout(checkInactivityTimeout, remaining);
      return;
    }

    await automaticLogout();
  }

  function registerActivity(){
    if(!workspaceUnlocked) return;

    try{
      if(global.PKSettings && typeof global.PKSettings.touch === 'function'){
        global.PKSettings.touch();
      }
    }catch(e){}

    scheduleInactivityLogout();
  }

  async function automaticLogout(){
    if(!workspaceUnlocked || logoutInProgress) return;
    console.info('[PrepareKora] Automatic logout: 6 minutes of inactivity.');
    await exitWorkspace('inactivity');
  }


  /* ================================================================
     ACTIVITY LISTENERS
     ================================================================ */

  function handleMouseMovement(){
    if(!workspaceUnlocked) return;
    const now = Date.now();
    if(now - lastMouseActivity < MOUSE_ACTIVITY_THROTTLE) return;
    lastMouseActivity = now;
    registerActivity();
  }

  document.addEventListener('mousemove', handleMouseMovement, { passive: true });
  document.addEventListener('pointerdown', registerActivity, { passive: true });
  document.addEventListener('keydown', registerActivity);
  document.addEventListener('touchstart', registerActivity, { passive: true });
  document.addEventListener('scroll', registerActivity, { passive: true });
  document.addEventListener('wheel', registerActivity, { passive: true });

  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState === 'visible' && workspaceUnlocked){
      checkInactivityTimeout();
    }
  });

  global.addEventListener('focus', function(){
    if(workspaceUnlocked){
      checkInactivityTimeout();
    }
  });


  /* ================================================================
     EXIT / LOGOUT
     ================================================================ */

  async function exitWorkspace(reason){
    if(logoutInProgress) return;
    logoutInProgress = true;

    stopInactivityTimer();
    closeNavigation();

    try{
      if(
        workspaceUnlocked &&
        global.PKSettings &&
        typeof global.PKSettings.lock === 'function'
      ){
        await global.PKSettings.lock();
      }
    }catch(error){
      console.error('[PrepareKora] Workspace logout error:', error);
    }finally{
      workspaceUnlocked = false;
      if(navigation) navigation.hidden = true;
      if(burger) burger.hidden = true;
      if(logoutButton) logoutButton.disabled = true;
      logoutInProgress = false;
      redirectToPortal();
    }

    if(reason === 'inactivity'){
      console.info('[PrepareKora] Workspace closed after inactivity.');
    }else{
      console.info('[PrepareKora] Manual workspace logout completed.');
    }
  }


  /* ================================================================
     UNLOCK STATE
     ================================================================ */

  function setSettingsUnlocked(unlocked){
    workspaceUnlocked = Boolean(unlocked);

    if(workspaceUnlocked){
      if(navigation) navigation.hidden = false;
      if(burger) burger.hidden = false;
      if(logoutButton) logoutButton.disabled = false;
      if(dashboard){
        dashboard.hidden = false;
        dashboard.classList.add('active');
      }
      setTab(DEFAULT_TAB, { scroll: false });
      scheduleInactivityLogout();
    }else{
      stopInactivityTimer();
      if(navigation) navigation.hidden = true;
      if(burger) burger.hidden = true;
      if(logoutButton) logoutButton.disabled = true;
      closeNavigation();
    }

    global.dispatchEvent(
      new CustomEvent('pk:settingslockchanged', {
        detail: { unlocked: workspaceUnlocked }
      })
    );
  }

  async function lockSettings(){
    await exitWorkspace('manual');
  }


  /* ================================================================
     TAB SWITCHING
     ================================================================ */

  function normalizeTab(name){
    return TABS.includes(name) ? name : DEFAULT_TAB;
  }

  function setTab(name, options){
    options = options || {};
    if(!workspaceUnlocked) return false;

    const tab = normalizeTab(name);

    TABS.forEach(function(key){
      const active = key === tab;
      const section = sections[key];
      if(section){
        section.classList.toggle('active', active);
      }
    });

    tabButtons.forEach(function(button){
      const active = button.dataset.tool === tab;
      button.classList.toggle('active', active);
      if(active){
        button.setAttribute('aria-current', 'page');
      }else{
        button.removeAttribute('aria-current');
      }
    });

    currentTab = tab;
    closeNavigation();

    if(options.scroll !== false){
      global.scrollTo({ top: 0, behavior: 'smooth' });
    }

    return true;
  }


  /* ================================================================
     MOBILE NAVIGATION
     ================================================================ */

  function openNavigation(){
    if(!navigation || !burger || !isMobile()) return;
    if(!workspaceUnlocked) return;
    navigation.classList.add('open');
    burger.setAttribute('aria-expanded', 'true');
    burger.setAttribute('aria-label', 'Close menu');
  }

  function closeNavigation(){
    if(!navigation || !burger) return;
    navigation.classList.remove('open');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'Open menu');
  }

  function toggleNavigation(){
    if(!navigation || !burger || !isMobile()) return;
    if(navigation.classList.contains('open')){
      closeNavigation();
    }else{
      openNavigation();
    }
  }


  /* ================================================================
     HEADER SCROLL EFFECT
     ================================================================ */

  function updateHeader(){
    if(!header) return;
    header.classList.toggle('scrolled', global.scrollY > 8);
  }

  global.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();


  /* ================================================================
     EVENT BINDINGS
     ================================================================ */

  if(brandHomeLink){
    brandHomeLink.addEventListener('click', function(event){
      event.preventDefault();
      exitWorkspace('manual');
    });
  }

  if(logoutButton){
    logoutButton.addEventListener('click', function(){
      exitWorkspace('manual');
    });
  }

  global.addEventListener('pk:sessionrestored', function(){
    try{
      if(global.PKSettings && typeof global.PKSettings.touch === 'function'){
        global.PKSettings.touch();
      }
    }catch(e){}
    if(hasSession()){
      setSettingsUnlocked(true);
    }
  });

  tabButtons.forEach(function(button){
    button.addEventListener('click', function(){
      setTab(button.dataset.tool);
    });
  });

  if(burger){
    burger.addEventListener('click', function(event){
      event.stopPropagation();
      toggleNavigation();
    });
  }

  document.addEventListener('click', function(event){
    if(
      navigation &&
      burger &&
      navigation.classList.contains('open') &&
      !navigation.contains(event.target) &&
      !burger.contains(event.target)
    ){
      closeNavigation();
    }
  });

  document.addEventListener('keydown', function(event){
    if(event.key === 'Escape'){
      closeNavigation();
    }
  });

  global.addEventListener('resize', function(){
    if(!isMobile()){
      closeNavigation();
    }
  });


  /* ================================================================
     PUBLIC API
     ================================================================ */

  global.PKApp = {
    switchTool: function(name){ return setTab(name); },
    currentTab: function(){ return currentTab; },
    openHome: function(){ return exitWorkspace('manual'); },
    openWorkspace: function(){ if(hasSession()) setSettingsUnlocked(true); },
    openCreate: function(){ return setTab('paper'); },
    openSettings: function(){ return setTab('settings'); },
    closeNavigation: closeNavigation,
    setSettingsUnlocked: setSettingsUnlocked,
    isSettingsUnlocked: function(){ return workspaceUnlocked; },
    lockSettings: lockSettings,
    registerActivity: registerActivity
  };


  /* ================================================================
     INITIALIZATION
     ================================================================ */

  stopInactivityTimer();

  if(navigation) navigation.hidden = true;
  if(burger) burger.hidden = true;
  if(logoutButton) logoutButton.disabled = true;

  if(hasSession()){
    setSettingsUnlocked(true);
    console.info('PrepareKora Studio — session active, dashboard unlocked.');
  }else{
    console.warn('PrepareKora Studio — no portal session. Redirecting to portal...');
    redirectToPortal();
  }

})(window, document);
