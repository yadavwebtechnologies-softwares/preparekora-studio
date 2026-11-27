/* ================================================================
   PREPAREKORA STUDIO
   Main application controller
   ================================================================ */

(function initApp(global, document){
  'use strict';

  const TABS = ['paper', 'settings'];
  const DEFAULT_TAB = 'paper';

  const sections = {
    paper: document.getElementById('tool-paper'),
    settings: document.getElementById('tool-settings')
  };

  const tabButtons = Array.prototype.slice.call(
    document.querySelectorAll('.tool-tabs button[data-tool]')
  );

  const navigation = document.getElementById('studio-navigation');
  const burger = document.getElementById('nav-toggle');
  const header = document.getElementById('header');

  const loginPanel = document.getElementById('settings-login-panel');
  const managerPanel = document.getElementById('settings-manager-panel');
  const lockState = document.getElementById('nav-lock-state');
  const lockButton = document.getElementById('nav-lock-btn');

  const loginForm = document.getElementById('settings-login-form');
  const authMessage = document.getElementById('settings-auth-message');

  let currentTab = null;
  let settingsUnlocked = false;


  /* ================= HELPERS ================= */

  function getElement(id){
    return document.getElementById(id);
  }

  function isMobile(){
    return global.matchMedia('(max-width: 760px)').matches;
  }

  function normalizeTab(name){
    return TABS.indexOf(name) >= 0 ? name : DEFAULT_TAB;
  }

  function readHash(){
    const hash = String(global.location.hash || '').replace(/^#\/?/, '');
    return normalizeTab(hash);
  }


  /* ================= MOBILE NAVIGATION ================= */

  function openNavigation(){
    if(!navigation || !burger || !isMobile()) return;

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


  /* ================= SETTINGS LOCK STATE ================= */

  function setSettingsUnlocked(unlocked){
    settingsUnlocked = Boolean(unlocked);

    if(loginPanel){
      loginPanel.hidden = settingsUnlocked;
    }

    if(managerPanel){
      managerPanel.hidden = !settingsUnlocked;
    }

    if(lockState){
      lockState.textContent = settingsUnlocked ? 'Unlocked' : 'Locked';
    }

    if(lockButton){
      lockButton.disabled = !settingsUnlocked;
    }

    global.dispatchEvent(new CustomEvent(
      'pk:settingslockchanged',
      {
        detail: {
          unlocked: settingsUnlocked
        }
      }
    ));
  }

  async function lockSettings(){
    if(!settingsUnlocked) return;

    try{
      if(
        global.PKSettings &&
        typeof global.PKSettings.lock === 'function'
      ){
        await global.PKSettings.lock();
      } else {
        setSettingsUnlocked(false);
      }

      global.dispatchEvent(
        new CustomEvent('pk:settings-lockrequested')
      );

    }catch(error){
      console.error('[PrepareKora] Settings lock error:', error);
    }
  }


  /* ================= TAB SWITCHING ================= */

  function setTab(name, options){
    options = options || {};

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

    if(!options.silentHash){
      const hash = '#' + tab;

      if(global.location.hash !== hash){
        try{
          global.history.replaceState(null, '', hash);
        }catch(error){
          global.location.hash = hash;
        }
      }
    }

    if(options.scroll !== false){
      global.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }

    return true;
  }


  /* ================= CREATE AND SETTINGS BUTTONS ================= */

  function openCreate(){
    setTab('paper');

    const workspace = getElement('pdf-workspace');

    if(workspace){
      workspace.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
      });
    }
  }

  function openSettings(){
    setTab('settings');
  }

  const heroCreate = getElement('hero-create-btn');
  const heroSettings = getElement('hero-settings-btn');

  if(heroCreate){
    heroCreate.addEventListener('click', openCreate);
  }

  if(heroSettings){
    heroSettings.addEventListener('click', openSettings);
  }


  /* ================= LOGIN FORM ================= */

  if(loginForm){
    loginForm.addEventListener('submit', async function(event){
      event.preventDefault();

      if(authMessage){
        authMessage.textContent = '';
        authMessage.classList.remove('success');
      }

      try{
        if(
          !global.PKSettings ||
          typeof global.PKSettings.unlock !== 'function'
        ){
          throw new Error(
            'Firebase Authentication is not connected yet.'
          );
        }

        const email = getElement('settings-admin-email').value.trim();
        const password = getElement('settings-admin-password').value;

        await global.PKSettings.unlock(email, password);

      }catch(error){
        console.error('[PrepareKora] Authentication:', error);

        if(authMessage){
          authMessage.textContent =
            error.message || 'Unable to unlock Settings.';
        }
      }
    });
  }


  /* ================= LOCK BUTTON ================= */

  if(lockButton){
    lockButton.addEventListener('click', lockSettings);
  }

  const settingsLockButton = getElement('settings-lock-btn');

  if(settingsLockButton){
    settingsLockButton.addEventListener('click', lockSettings);
  }


  /* ================= HAMBURGER ================= */

  if(burger){
    burger.addEventListener('click', function(event){
      event.stopPropagation();
      toggleNavigation();
    });
  }

  tabButtons.forEach(function(button){
    button.addEventListener('click', function(){
      setTab(button.dataset.tool);
    });
  });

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


  /* ================= HEADER SCROLL EFFECT ================= */

  function updateHeader(){
    if(!header) return;

    header.classList.toggle(
      'scrolled',
      global.scrollY > 8
    );
  }

  global.addEventListener('scroll', updateHeader, {
    passive: true
  });

  updateHeader();


  /* ================= REVEAL ANIMATIONS ================= */

  const revealItems = document.querySelectorAll('.reveal');

  if('IntersectionObserver' in global){
    const observer = new IntersectionObserver(
      function(entries){
        entries.forEach(function(entry){
          if(entry.isIntersecting){
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -35px 0px'
      }
    );

    revealItems.forEach(function(element){
      observer.observe(element);
    });

  } else {
    revealItems.forEach(function(element){
      element.classList.add('in');
    });
  }


  /* ================= HASH ROUTING ================= */

  global.addEventListener('hashchange', function(){
    setTab(readHash(), {
      silentHash: true,
      scroll: false
    });
  });


  /* ================= PUBLIC API ================= */

  global.PKApp = {
    switchTool: function(name){
      setTab(name);
    },

    currentTab: function(){
      return currentTab;
    },

    openCreate: openCreate,

    openSettings: openSettings,

    closeNavigation: closeNavigation,

    setSettingsUnlocked: setSettingsUnlocked,

    isSettingsUnlocked: function(){
      return settingsUnlocked;
    },

    lockSettings: lockSettings
  };


  /* ================= INITIALIZATION ================= */

  setSettingsUnlocked(false);

  setTab(readHash(), {
    force: true,
    silentHash: true,
    scroll: false
  });

  console.info('PrepareKora Studio frontend initialized.');

})(window, document);
