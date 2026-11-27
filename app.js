/* ================================================================
   PREPAREKORA STUDIO
   Main application controller

   Navigation:
   Home → Workspace PIN → Admin Login → Studio Dashboard

   Security:
   - Server-side Workspace PIN verification
   - 6-minute inactivity logout
   - Manual logout
   - Existing 1-hour server session expiry
   ================================================================ */

(function initApp(global, document){
  'use strict';


  /* ================= CONFIGURATION ================= */

  const API_BASE =
    'https://preparekora-studio-api.yadavsubba2003.workers.dev';

  const TABS = ['paper', 'settings'];
  const DEFAULT_TAB = 'paper';

  const INACTIVITY_TIMEOUT = 6 * 60 * 1000;
  const MOUSE_ACTIVITY_THROTTLE = 1000;


  /* ================= ELEMENTS ================= */

  const pages = {
    home: document.getElementById('home-page'),
    workspace: document.getElementById('workspace-page'),
    dashboard: document.getElementById('studio-dashboard')
  };

  const sections = {
    paper: document.getElementById('tool-paper'),
    settings: document.getElementById('tool-settings')
  };

  const tabButtons = Array.from(
    document.querySelectorAll('.tool-tabs button[data-tool]')
  );

  const header = document.getElementById('header');

  const brandHomeLink =
    document.getElementById('brand-home-link');

  const homeWorkspaceButton =
    document.getElementById('home-workspace-btn');

  const workspaceHomeButton =
    document.getElementById('workspace-home-btn');

  const navigation =
    document.getElementById('studio-navigation');

  const burger =
    document.getElementById('nav-toggle');

  const logoutButton =
    document.getElementById('nav-logout-btn');


  /* ================= PIN ELEMENTS ================= */

  const pinPanel =
    document.getElementById('workspace-pin-panel');

  const pinInput =
    document.getElementById('workspace-pin-input');

  const pinKeypad =
    document.getElementById('workspace-pin-keypad');

  const pinSubmit =
    document.getElementById('workspace-pin-submit');

  const pinClear =
    document.getElementById('workspace-pin-clear');

  const pinBackspace =
    document.getElementById('workspace-pin-backspace');

  const pinMessage =
    document.getElementById('workspace-pin-message');

  const pinLockoutMessage =
    document.getElementById('workspace-pin-lockout');


  /* ================= ADMIN LOGIN ELEMENTS ================= */

  const loginPanel =
    document.getElementById('settings-login-panel');

  const loginForm =
    document.getElementById('settings-login-form');

  const authMessage =
    document.getElementById('settings-auth-message');

  const loginButton =
    document.getElementById('settings-unlock-btn');


  /* ================= APPLICATION STATE ================= */

  let currentTab = null;

  let workspaceUnlocked = false;
  let pinVerified = false;
  let pinSubmitting = false;

  let lockoutInterval = null;
  let lockoutEndTime = 0;

  let inactivityTimer = null;
  let inactivityDeadline = 0;
  let lastMouseActivity = 0;

  let logoutInProgress = false;


  /* ================================================================
     GENERAL HELPERS
     ================================================================ */

  function getElement(id){
    return document.getElementById(id);
  }


  function isMobile(){
    return global.matchMedia(
      '(max-width: 760px)'
    ).matches;
  }


  function clearMessage(element){
    if(!element) return;

    element.textContent = '';

    element.classList.remove('success');
  }


  function showMessage(element, message, success){
    if(!element) return;

    element.textContent = message || '';

    element.classList.toggle(
      'success',
      Boolean(success)
    );
  }


  function getErrorMessage(data, fallback){
    if(data && typeof data.error === 'string'){
      return data.error;
    }

    if(data && typeof data.message === 'string'){
      return data.message;
    }

    return fallback;
  }


  /* ================================================================
     PAGE NAVIGATION
     ================================================================ */

  function showPage(pageName){
    Object.keys(pages).forEach(function(name){

      const page = pages[name];

      if(!page) return;

      const active = name === pageName;

      page.hidden = !active;

      page.classList.toggle(
        'active',
        active
      );
    });

    global.scrollTo({
      top: 0,
      behavior: 'auto'
    });
  }


  /* ================================================================
     WORKSPACE NAVIGATION
     ================================================================ */

  function openHome(){
    showPage('home');

    closeNavigation();
  }


  function openWorkspace(){
    if(workspaceUnlocked){
      showPage('dashboard');
      return;
    }

    showPage('workspace');

    clearMessage(pinMessage);
    clearMessage(pinLockoutMessage);

    if(pinVerified){

      if(pinPanel){
        pinPanel.hidden = true;
      }

      if(loginPanel){
        loginPanel.hidden = false;
      }

    }else{

      if(pinPanel){
        pinPanel.hidden = false;
      }

      if(loginPanel){
        loginPanel.hidden = true;
      }
    }

    closeNavigation();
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

    inactivityDeadline =
      Date.now() + INACTIVITY_TIMEOUT;

    inactivityTimer = global.setTimeout(
      checkInactivityTimeout,
      INACTIVITY_TIMEOUT
    );
  }


  async function checkInactivityTimeout(){
    if(!workspaceUnlocked){
      stopInactivityTimer();
      return;
    }

    const remaining =
      inactivityDeadline - Date.now();

    if(remaining > 0){

      inactivityTimer = global.setTimeout(
        checkInactivityTimeout,
        remaining
      );

      return;
    }

    await automaticLogout();
  }


  function registerActivity(){
    if(!workspaceUnlocked){
      return;
    }

    scheduleInactivityLogout();
  }


  async function automaticLogout(){
    if(!workspaceUnlocked || logoutInProgress){
      return;
    }

    console.info(
      '[PrepareKora] Automatic logout: 6 minutes of inactivity.'
    );

    await exitWorkspace('inactivity');
  }


  /* ================================================================
     USER ACTIVITY DETECTION
     ================================================================ */

  function handleMouseMovement(){
    if(!workspaceUnlocked){
      return;
    }

    const now = Date.now();

    if(
      now - lastMouseActivity <
      MOUSE_ACTIVITY_THROTTLE
    ){
      return;
    }

    lastMouseActivity = now;

    registerActivity();
  }


  /*
   * Mouse movement.
   */

  document.addEventListener(
    'mousemove',
    handleMouseMovement,
    { passive: true }
  );


  /*
   * Mouse clicks, touch interactions and pen input.
   */

  document.addEventListener(
    'pointerdown',
    registerActivity,
    { passive: true }
  );


  /*
   * Keyboard activity.
   */

  document.addEventListener(
    'keydown',
    registerActivity
  );


  /*
   * Touch support.
   */

  document.addEventListener(
    'touchstart',
    registerActivity,
    { passive: true }
  );


  /*
   * Scrolling activity.
   */

  document.addEventListener(
    'scroll',
    registerActivity,
    { passive: true }
  );


  /*
   * Mouse wheel activity.
   */

  document.addEventListener(
    'wheel',
    registerActivity,
    { passive: true }
  );


  /*
   * Detect timeout when returning to the browser tab.
   */

  document.addEventListener(
    'visibilitychange',
    function(){

      if(
        document.visibilityState === 'visible' &&
        workspaceUnlocked
      ){
        checkInactivityTimeout();
      }

    }
  );


  /*
   * Also verify timeout when the browser regains focus.
   */

  global.addEventListener(
    'focus',
    function(){

      if(workspaceUnlocked){
        checkInactivityTimeout();
      }

    }
  );


  /* ================================================================
     EXIT / LOGOUT WORKSPACE
     ================================================================ */

  async function exitWorkspace(reason){
    if(logoutInProgress){
      return;
    }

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

      }else{

        setSettingsUnlocked(false);
      }

    }catch(error){

      console.error(
        '[PrepareKora] Workspace logout error:',
        error
      );

      setSettingsUnlocked(false);

    }finally{

      pinVerified = false;

      resetPinEntry();

      setSettingsUnlocked(false);

      openHome();

      logoutInProgress = false;
    }

    if(reason === 'inactivity'){

      console.info(
        '[PrepareKora] Workspace closed after inactivity.'
      );

    }else{

      console.info(
        '[PrepareKora] Manual workspace logout completed.'
      );
    }
  }


  /* ================================================================
     RESET PIN ENTRY
     ================================================================ */

  function resetPinEntry(){
    if(pinInput){
      pinInput.value = '';
    }

    clearMessage(pinMessage);

    clearMessage(pinLockoutMessage);

    pinSubmitting = false;

    if(pinSubmit){
      pinSubmit.disabled = false;
      pinSubmit.textContent = 'Continue';
    }

    if(pinKeypad){
      pinKeypad.querySelectorAll('button').forEach(
        function(button){
          button.disabled = false;
        }
      );
    }

    stopLockoutTimer();
  }


  /* ================================================================
     ADMIN AUTHENTICATION STATE
     ================================================================ */

  function setSettingsUnlocked(unlocked){
    workspaceUnlocked = Boolean(unlocked);

    if(workspaceUnlocked){

      pinVerified = true;

      if(pinPanel){
        pinPanel.hidden = true;
      }

      if(loginPanel){
        loginPanel.hidden = true;
      }

      if(navigation){
        navigation.hidden = false;
      }

      if(burger){
        burger.hidden = false;
      }

      showPage('dashboard');

      setTab(DEFAULT_TAB, {
        scroll: false
      });

      /*
       * Start the 6-minute inactivity timer
       * after successful admin login.
       */

      scheduleInactivityLogout();

    }else{

      stopInactivityTimer();

      if(navigation){
        navigation.hidden = true;
      }

      if(burger){
        burger.hidden = true;
      }

      if(logoutButton){
        logoutButton.disabled = true;
      }

      if(loginPanel){
        loginPanel.hidden = true;
      }

      if(pinPanel){
        pinPanel.hidden = false;
      }

      pinVerified = false;

      resetPinEntry();

      closeNavigation();

      showPage('home');
    }

    if(logoutButton){
      logoutButton.disabled = !workspaceUnlocked;
    }

    global.dispatchEvent(
      new CustomEvent(
        'pk:settingslockchanged',
        {
          detail: {
            unlocked: workspaceUnlocked
          }
        }
      )
    );
  }


  /* ================================================================
     LOCK SETTINGS / WORKSPACE
     ================================================================ */

  async function lockSettings(){
    await exitWorkspace('manual');
  }


  /* ================================================================
     STUDIO TAB SWITCHING
     ================================================================ */

  function normalizeTab(name){
    return TABS.includes(name)
      ? name
      : DEFAULT_TAB;
  }


  function setTab(name, options){
    options = options || {};

    if(!workspaceUnlocked){
      return false;
    }

    const tab = normalizeTab(name);

    TABS.forEach(function(key){

      const active = key === tab;

      const section = sections[key];

      if(section){
        section.classList.toggle(
          'active',
          active
        );
      }
    });


    tabButtons.forEach(function(button){

      const active =
        button.dataset.tool === tab;

      button.classList.toggle(
        'active',
        active
      );

      if(active){

        button.setAttribute(
          'aria-current',
          'page'
        );

      }else{

        button.removeAttribute('aria-current');
      }
    });


    currentTab = tab;

    closeNavigation();

    if(options.scroll !== false){

      global.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }

    return true;
  }


  /* ================================================================
     MOBILE NAVIGATION
     ================================================================ */

  function openNavigation(){
    if(!navigation || !burger || !isMobile()){
      return;
    }

    if(!workspaceUnlocked){
      return;
    }

    navigation.classList.add('open');

    burger.setAttribute(
      'aria-expanded',
      'true'
    );

    burger.setAttribute(
      'aria-label',
      'Close menu'
    );
  }


  function closeNavigation(){
    if(!navigation || !burger){
      return;
    }

    navigation.classList.remove('open');

    burger.setAttribute(
      'aria-expanded',
      'false'
    );

    burger.setAttribute(
      'aria-label',
      'Open menu'
    );
  }


  function toggleNavigation(){
    if(!navigation || !burger || !isMobile()){
      return;
    }

    if(navigation.classList.contains('open')){
      closeNavigation();
    }else{
      openNavigation();
    }
  }


  /* ================================================================
     WORKSPACE PIN KEYPAD
     ================================================================ */

  function appendPinDigit(digit){
    if(
      !pinInput ||
      pinSubmitting ||
      lockoutEndTime > Date.now()
    ){
      return;
    }

    if(!/^[0-9]$/.test(String(digit))){
      return;
    }

    if(pinInput.value.length >= 12){
      return;
    }

    pinInput.value += String(digit);

    clearMessage(pinMessage);
  }


  function clearPin(){
    if(!pinInput || pinSubmitting){
      return;
    }

    pinInput.value = '';

    clearMessage(pinMessage);
  }


  function removePinDigit(){
    if(!pinInput || pinSubmitting){
      return;
    }

    pinInput.value =
      pinInput.value.slice(0, -1);

    clearMessage(pinMessage);
  }


  /* ================================================================
     PIN LOCKOUT TIMER
     ================================================================ */

  function stopLockoutTimer(){
    if(lockoutInterval){
      global.clearInterval(lockoutInterval);
      lockoutInterval = null;
    }

    lockoutEndTime = 0;
  }


  function formatRemainingTime(seconds){
    const safeSeconds = Math.max(0, seconds);

    const minutes = Math.floor(
      safeSeconds / 60
    );

    const remainingSeconds =
      safeSeconds % 60;

    return (
      String(minutes).padStart(2, '0') +
      ':' +
      String(remainingSeconds).padStart(2, '0')
    );
  }


  function startLockout(seconds){
    const duration = Math.max(
      1,
      Math.min(Number(seconds) || 300, 3600)
    );

    stopLockoutTimer();

    lockoutEndTime =
      Date.now() + duration * 1000;

    if(pinSubmit){
      pinSubmit.disabled = true;
    }

    if(pinKeypad){
      pinKeypad.querySelectorAll('button').forEach(
        function(button){
          button.disabled = true;
        }
      );
    }

    if(pinInput){
      pinInput.value = '';
    }

    clearMessage(pinMessage);

    function updateLockout(){
      const remaining = Math.ceil(
        (lockoutEndTime - Date.now()) / 1000
      );

      if(remaining <= 0){

        stopLockoutTimer();

        if(pinSubmit){
          pinSubmit.disabled = false;
        }

        if(pinKeypad){
          pinKeypad.querySelectorAll('button').forEach(
            function(button){
              button.disabled = false;
            }
          );
        }

        if(pinLockoutMessage){
          pinLockoutMessage.hidden = true;
          pinLockoutMessage.textContent = '';
        }

        showMessage(
          pinMessage,
          'You can try entering your PIN again.',
          false
        );

        return;
      }

      if(pinLockoutMessage){
        pinLockoutMessage.hidden = false;

        pinLockoutMessage.textContent =
          'Workspace access is temporarily blocked. Try again in ' +
          formatRemainingTime(remaining) +
          '.';
      }
    }

    if(pinLockoutMessage){
      pinLockoutMessage.hidden = false;
    }

    updateLockout();

    lockoutInterval = global.setInterval(
      updateLockout,
      1000
    );
  }


  /* ================================================================
     WORKSPACE PIN API
     ================================================================ */

  async function verifyWorkspacePin(){
    if(pinSubmitting){
      return;
    }

    if(lockoutEndTime > Date.now()){
      return;
    }

    const pin = pinInput
      ? pinInput.value.trim()
      : '';

    if(!/^[0-9]{4,12}$/.test(pin)){

      showMessage(
        pinMessage,
        'Enter a valid numeric PIN.',
        false
      );

      return;
    }

    pinSubmitting = true;

    if(pinSubmit){
      pinSubmit.disabled = true;
      pinSubmit.textContent = 'Verifying...';
    }

    clearMessage(pinMessage);
    clearMessage(pinLockoutMessage);

    try{

      const response = await fetch(
        API_BASE + '/api/workspace/verify-pin',
        {
          method: 'POST',

          headers: {
            'Content-Type': 'application/json'
          },

          body: JSON.stringify({
            pin: pin
          })
        }
      );

      const data = await response.json().catch(
        function(){
          return {};
        }
      );


      /* SUCCESSFUL PIN VERIFICATION */

      if(response.ok && data.ok === true){

        pinVerified = true;

        pinInput.value = '';

        if(pinPanel){
          pinPanel.hidden = true;
        }

        if(loginPanel){
          loginPanel.hidden = false;
        }

        clearMessage(pinMessage);
        clearMessage(pinLockoutMessage);

        if(authMessage){
          authMessage.textContent = '';
          authMessage.classList.remove('success');
        }

        if(loginButton){
          loginButton.disabled = false;
        }

        const emailInput =
          getElement('settings-admin-email');

        if(emailInput){
          emailInput.focus({
            preventScroll: true
          });
        }

        return;
      }


      /* SERVER-SIDE LOCKOUT */

      if(
        response.status === 429 ||
        data.locked === true
      ){

        const retryAfter =
          Number(data.retryAfter) || 300;

        startLockout(retryAfter);

        return;
      }


      /* INCORRECT PIN */

      const attemptsRemaining =
        Number(data.attemptsRemaining);

      if(Number.isInteger(attemptsRemaining)){

        if(attemptsRemaining > 0){

          showMessage(
            pinMessage,
            'Incorrect PIN. ' +
            attemptsRemaining +
            (
              attemptsRemaining === 1
                ? ' attempt remaining.'
                : ' attempts remaining.'
            ),
            false
          );

        }else{

          startLockout(300);
        }

      }else{

        showMessage(
          pinMessage,
          getErrorMessage(
            data,
            'Unable to verify the workspace PIN.'
          ),
          false
        );
      }

      if(pinInput){
        pinInput.value = '';
      }

    }catch(error){

      console.error(
        '[PrepareKora] Workspace PIN verification:',
        error
      );

      showMessage(
        pinMessage,
        'Could not connect to the Workspace security service. Please try again.',
        false
      );

    }finally{

      pinSubmitting = false;

      if(
        pinSubmit &&
        lockoutEndTime <= Date.now()
      ){
        pinSubmit.disabled = false;
        pinSubmit.textContent = 'Continue';
      }
    }
  }


  /* ================================================================
     KEYPAD EVENTS
     ================================================================ */

  if(pinKeypad){

    pinKeypad.addEventListener(
      'click',
      function(event){

        const button = event.target.closest(
          'button[data-pin-key]'
        );

        if(!button || button.disabled){
          return;
        }

        appendPinDigit(
          button.dataset.pinKey
        );
      }
    );
  }


  if(pinClear){
    pinClear.addEventListener(
      'click',
      clearPin
    );
  }


  if(pinBackspace){
    pinBackspace.addEventListener(
      'click',
      removePinDigit
    );
  }


  if(pinSubmit){
    pinSubmit.addEventListener(
      'click',
      verifyWorkspacePin
    );
  }


  /* ================================================================
     BLOCK NATIVE KEYBOARD FOR PIN INPUT
     ================================================================ */

  if(pinInput){

    pinInput.addEventListener(
      'keydown',
      function(event){
        event.preventDefault();
      }
    );

    pinInput.addEventListener(
      'beforeinput',
      function(event){
        event.preventDefault();
      }
    );

    pinInput.addEventListener(
      'paste',
      function(event){
        event.preventDefault();
      }
    );

    pinInput.addEventListener(
      'drop',
      function(event){
        event.preventDefault();
      }
    );

    pinInput.addEventListener(
      'contextmenu',
      function(event){
        event.preventDefault();
      }
    );
  }


  /* ================================================================
     ADMIN LOGIN
     ================================================================ */

  if(loginForm){

    loginForm.addEventListener(
      'submit',
      async function(event){

        event.preventDefault();

        if(!pinVerified){

          showMessage(
            authMessage,
            'Verify the Workspace PIN first.',
            false
          );

          if(pinPanel){
            pinPanel.hidden = false;
          }

          if(loginPanel){
            loginPanel.hidden = true;
          }

          return;
        }

        clearMessage(authMessage);

        const emailInput =
          getElement('settings-admin-email');

        const passwordInput =
          getElement('settings-admin-password');

        if(!emailInput || !passwordInput){

          showMessage(
            authMessage,
            'Login form is incomplete.',
            false
          );

          return;
        }

        const email = emailInput.value.trim();

        const password = passwordInput.value;

        if(!email || !password){

          showMessage(
            authMessage,
            'Enter your admin email and password.',
            false
          );

          return;
        }

        if(
          !global.PKSettings ||
          typeof global.PKSettings.unlock !== 'function'
        ){

          showMessage(
            authMessage,
            'Admin authentication service is not connected.',
            false
          );

          return;
        }

        const originalButtonText =
          loginButton
            ? loginButton.textContent
            : 'Sign In';

        if(loginButton){
          loginButton.disabled = true;
          loginButton.textContent = 'Signing in...';
        }

        try{

          await global.PKSettings.unlock(
            email,
            password
          );

          /*
           * studio.js also calls this after login.
           * Calling again ensures the dashboard is opened
           * and starts the 6-minute inactivity timer.
           */

          setSettingsUnlocked(true);

        }catch(error){

          console.error(
            '[PrepareKora] Admin authentication:',
            error
          );

          showMessage(
            authMessage,
            error.message || 'Admin login failed.',
            false
          );

        }finally{

          if(loginButton){
            loginButton.disabled = false;
            loginButton.textContent = originalButtonText;
          }
        }
      }
    );
  }


  /* ================================================================
     HOME BUTTONS
     ================================================================ */

  if(homeWorkspaceButton){

    homeWorkspaceButton.addEventListener(
      'click',
      openWorkspace
    );
  }


  if(workspaceHomeButton){

    workspaceHomeButton.addEventListener(
      'click',
      function(){

        pinVerified = false;

        resetPinEntry();

        openHome();
      }
    );
  }


  if(brandHomeLink){

    brandHomeLink.addEventListener(
      'click',
      function(event){

        event.preventDefault();

        exitWorkspace('manual');
      }
    );
  }


  /* ================================================================
     MANUAL LOGOUT BUTTON
     ================================================================ */

  if(logoutButton){

    logoutButton.addEventListener(
      'click',
      function(){

        exitWorkspace('manual');
      }
    );
  }


  /* ================================================================
     STUDIO NAVIGATION
     ================================================================ */

  tabButtons.forEach(function(button){

    button.addEventListener(
      'click',
      function(){

        setTab(button.dataset.tool);
      }
    );
  });


  /* ================================================================
     HAMBURGER
     ================================================================ */

  if(burger){

    burger.addEventListener(
      'click',
      function(event){

        event.stopPropagation();

        toggleNavigation();
      }
    );
  }


  document.addEventListener(
    'click',
    function(event){

      if(
        navigation &&
        burger &&
        navigation.classList.contains('open') &&
        !navigation.contains(event.target) &&
        !burger.contains(event.target)
      ){
        closeNavigation();
      }
    }
  );


  /* ================================================================
     KEYBOARD NAVIGATION
     ================================================================ */

  document.addEventListener(
    'keydown',
    function(event){

      if(event.key === 'Escape'){
        closeNavigation();
      }
    }
  );


  /* ================================================================
     RESPONSIVE NAVIGATION
     ================================================================ */

  global.addEventListener(
    'resize',
    function(){

      if(!isMobile()){
        closeNavigation();
      }
    }
  );


  /* ================================================================
     HEADER SCROLL EFFECT
     ================================================================ */

  function updateHeader(){

    if(!header) return;

    header.classList.toggle(
      'scrolled',
      global.scrollY > 8
    );
  }


  global.addEventListener(
    'scroll',
    updateHeader,
    { passive: true }
  );

  updateHeader();


  /* ================================================================
     PUBLIC API
     ================================================================ */

  global.PKApp = {

    switchTool: function(name){
      return setTab(name);
    },

    currentTab: function(){
      return currentTab;
    },

    openHome: function(){
      return exitWorkspace('manual');
    },

    openWorkspace: openWorkspace,

    openCreate: function(){
      return setTab('paper');
    },

    openSettings: function(){
      return setTab('settings');
    },

    closeNavigation: closeNavigation,

    setSettingsUnlocked: setSettingsUnlocked,

    isSettingsUnlocked: function(){
      return workspaceUnlocked;
    },

    lockSettings: lockSettings,

    isWorkspacePinVerified: function(){
      return pinVerified;
    },

    registerActivity: registerActivity

  };


  /* ================================================================
     INITIALIZATION
     ================================================================ */

  stopInactivityTimer();

  showPage('home');

  if(navigation){
    navigation.hidden = true;
  }

  if(burger){
    burger.hidden = true;
  }

  if(logoutButton){
    logoutButton.disabled = true;
  }

  if(pinPanel){
    pinPanel.hidden = false;
  }

  if(loginPanel){
    loginPanel.hidden = true;
  }

  if(pinInput){
    pinInput.value = '';
  }

  console.info(
    'PrepareKora Studio application controller initialized.'
  );

})(window, document);
