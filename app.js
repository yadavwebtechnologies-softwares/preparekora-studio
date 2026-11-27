
/* ================================================================
   PREPAREKORA STUDIO
   Main application controller

   Navigation:
   Home → Workspace PIN → Admin Login → Studio Dashboard

   Workspace PIN verification:
   POST /api/workspace/verify-pin
   Request:  { "pin": "1234" }
   Success:  { "ok": true }
   Failure:  { "ok": false, "attemptsRemaining": 2 }
   Lockout:  { "ok": false, "locked": true, "retryAfter": 300 }

   PIN verification and attempt limits are enforced by the Worker.
   ================================================================ */

(function initApp(global, document){
  'use strict';


  /* ================= CONFIGURATION ================= */

  const API_BASE =
    'https://preparekora-studio-api.yadavsubba2003.workers.dev';

  const TABS = ['paper', 'settings'];
  const DEFAULT_TAB = 'paper';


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

  const brandHomeLink = document.getElementById('brand-home-link');

  const homeWorkspaceButton =
    document.getElementById('home-workspace-btn');

  const workspaceHomeButton =
    document.getElementById('workspace-home-btn');

  const navigation =
    document.getElementById('studio-navigation');

  const burger =
    document.getElementById('nav-toggle');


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


  /* ================= HELPERS ================= */

  function getElement(id){
    return document.getElementById(id);
  }

  function isMobile(){
    return global.matchMedia('(max-width: 760px)').matches;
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

  function clearMessage(element){
    if(!element) return;

    element.textContent = '';
    element.classList.remove('success');
  }

  function showMessage(element, message, success){
    if(!element) return;

    element.textContent = message || '';
    element.classList.toggle('success', Boolean(success));
  }


  /* ================= PAGE NAVIGATION ================= */

  function showPage(pageName){
    Object.keys(pages).forEach(function(name){
      const page = pages[name];

      if(!page) return;

      const active = name === pageName;

      page.hidden = !active;
      page.classList.toggle('active', active);
    });

    global.scrollTo({
      top: 0,
      behavior: 'auto'
    });
  }


  /* ================= WORKSPACE NAVIGATION ================= */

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
      if(pinPanel) pinPanel.hidden = true;
      if(loginPanel) loginPanel.hidden = false;
    } else {
      if(pinPanel) pinPanel.hidden = false;
      if(loginPanel) loginPanel.hidden = true;
    }

    closeNavigation();
  }


  /* ================= EXIT / LOCK WORKSPACE ================= */

  async function exitWorkspace(){
    try{
      if(
        workspaceUnlocked &&
        global.PKSettings &&
        typeof global.PKSettings.lock === 'function'
      ){
        await global.PKSettings.lock();
      } else {
        setSettingsUnlocked(false);
      }
    }catch(error){
      console.error(
        '[PrepareKora] Workspace exit error:',
        error
      );

      setSettingsUnlocked(false);
    }

    pinVerified = false;

    resetPinEntry();

    openHome();
  }


  /* ================= RESET PIN ENTRY ================= */

  function resetPinEntry(){
    if(pinInput){
      pinInput.value = '';
    }

    clearMessage(pinMessage);
    clearMessage(pinLockoutMessage);

    pinSubmitting = false;

    if(pinSubmit){
      pinSubmit.disabled = false;
    }

    if(pinKeypad){
      pinKeypad.querySelectorAll('button').forEach(function(button){
        button.disabled = false;
      });
    }

    stopLockoutTimer();
  }


  /* ================= ADMIN AUTHENTICATION STATE ================= */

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
        silentHash: true,
        scroll: false
      });

    } else {

      if(navigation){
        navigation.hidden = true;
      }

      if(burger){
        burger.hidden = true;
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

    global.dispatchEvent(
      new CustomEvent('pk:settingslockchanged', {
        detail: {
          unlocked: workspaceUnlocked
        }
      })
    );
  }


  /* ================= SESSION LOCK ================= */

  async function lockSettings(){
    if(
      global.PKSettings &&
      typeof global.PKSettings.lock === 'function'
    ){
      await global.PKSettings.lock();
    } else {
      setSettingsUnlocked(false);
    }
  }


  /* ================= STUDIO TAB SWITCHING ================= */

  function normalizeTab(name){
    return TABS.includes(name) ? name : DEFAULT_TAB;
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
        section.classList.toggle('active', active);
      }
    });

    tabButtons.forEach(function(button){
      const active = button.dataset.tool === tab;

      button.classList.toggle('active', active);

      if(active){
        button.setAttribute('aria-current', 'page');
      } else {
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


  /* ================= MOBILE NAVIGATION ================= */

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
    } else {
      openNavigation();
    }
  }


  /* ================================================================
     WORKSPACE PIN KEYPAD
     ================================================================ */

  function appendPinDigit(digit){
    if(!pinInput || pinSubmitting || lockoutEndTime > Date.now()){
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
    if(!pinInput || pinSubmitting) return;

    pinInput.value = '';

    clearMessage(pinMessage);
  }


  function removePinDigit(){
    if(!pinInput || pinSubmitting) return;

    pinInput.value = pinInput.value.slice(0, -1);

    clearMessage(pinMessage);
  }


  /* ================= PIN LOCKOUT TIMER ================= */

  function stopLockoutTimer(){
    if(lockoutInterval){
      global.clearInterval(lockoutInterval);
      lockoutInterval = null;
    }

    lockoutEndTime = 0;
  }


  function formatRemainingTime(seconds){
    const safeSeconds = Math.max(0, seconds);

    const minutes = Math.floor(safeSeconds / 60);
    const remainingSeconds = safeSeconds % 60;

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

    lockoutEndTime = Date.now() + duration * 1000;

    if(pinSubmit){
      pinSubmit.disabled = true;
    }

    if(pinKeypad){
      pinKeypad.querySelectorAll('button').forEach(function(button){
        button.disabled = true;
      });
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
          pinKeypad.querySelectorAll('button').forEach(function(button){
            button.disabled = false;
          });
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
          formatRemainingTime(remaining) + '.';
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


  /* ================= PIN API REQUEST ================= */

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

      const data = await response.json().catch(function(){
        return {};
      });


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

        const emailInput = getElement('settings-admin-email');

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
        const retryAfter = Number(data.retryAfter) || 300;

        startLockout(retryAfter);

        return;
      }


      /* INCORRECT PIN */

      const attemptsRemaining = Number(
        data.attemptsRemaining
      );

      if(Number.isInteger(attemptsRemaining)){

        if(attemptsRemaining > 0){

          showMessage(
            pinMessage,
            'Incorrect PIN. ' +
            attemptsRemaining +
            (attemptsRemaining === 1
              ? ' attempt remaining.'
              : ' attempts remaining.'),
            false
          );

        } else {

          startLockout(300);
        }

      } else {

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

      if(pinSubmit && lockoutEndTime <= Date.now()){
        pinSubmit.disabled = false;
        pinSubmit.textContent = 'Continue';
      }
    }
  }


  /* ================= KEYPAD EVENTS ================= */

  if(pinKeypad){
    pinKeypad.addEventListener('click', function(event){

      const button = event.target.closest(
        'button[data-pin-key]'
      );

      if(!button || button.disabled){
        return;
      }

      appendPinDigit(button.dataset.pinKey);
    });
  }

  if(pinClear){
    pinClear.addEventListener('click', clearPin);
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


  /* ================= BLOCK NATIVE KEYBOARD ================= */

  if(pinInput){

    pinInput.addEventListener('keydown', function(event){
      event.preventDefault();
    });

    pinInput.addEventListener('beforeinput', function(event){
      event.preventDefault();
    });

    pinInput.addEventListener('paste', function(event){
      event.preventDefault();
    });

    pinInput.addEventListener('drop', function(event){
      event.preventDefault();
    });

    pinInput.addEventListener('contextmenu', function(event){
      event.preventDefault();
    });

  }


  /* ================= LOGIN FORM ================= */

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

        const emailInput = getElement('settings-admin-email');
        const passwordInput = getElement('settings-admin-password');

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

        if(!global.PKSettings ||
           typeof global.PKSettings.unlock !== 'function'){

          showMessage(
            authMessage,
            'Admin authentication service is not connected.',
            false
          );

          return;
        }

        const originalButtonText = loginButton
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
           * PKSettings.unlock also calls PKApp.setSettingsUnlocked()
           * in the current studio.js implementation.
           * This call ensures the dashboard opens after success.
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


  /* ================= HOME BUTTONS ================= */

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

        exitWorkspace();
      }
    );
  }


  /* ================= STUDIO NAVIGATION ================= */

  tabButtons.forEach(function(button){

    button.addEventListener('click', function(){

      setTab(button.dataset.tool);

    });

  });


  /* ================= HAMBURGER ================= */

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


  /* ================= KEYBOARD NAVIGATION ================= */

  document.addEventListener('keydown', function(event){

    if(event.key === 'Escape'){
      closeNavigation();
    }

  });


  /* ================= RESPONSIVE NAVIGATION ================= */

  global.addEventListener('resize', function(){

    if(!isMobile()){
      closeNavigation();
    }

  });


  /* ================= HEADER SCROLL EFFECT ================= */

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


  /* ================= PUBLIC API ================= */

  global.PKApp = {

    switchTool: function(name){
      return setTab(name);
    },

    currentTab: function(){
      return currentTab;
    },

    openHome: exitWorkspace,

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
    }

  };


  /* ================= INITIALIZATION ================= */

  showPage('home');

  if(navigation){
    navigation.hidden = true;
  }

  if(burger){
    burger.hidden = true;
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
