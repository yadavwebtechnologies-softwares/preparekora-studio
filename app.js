/* ================================================================
   app.js — PrepareKora Studio shell

   Responsibilities:
     • Create File and Settings navigation
     • Hamburger menu on small screens only
     • Desktop horizontal navigation
     • URL hash synchronization
     • Mobile navigation auto-close
   ================================================================ */

(function initApp(global, document){
  'use strict';

  const TABS = ['paper', 'settings'];
  const DEFAULT_TAB = 'paper';

  const tabButtons = Array.prototype.slice.call(
    document.querySelectorAll('.tool-tabs button[data-tool]')
  );

  const sections = {
    paper: document.getElementById('tool-paper'),
    settings: document.getElementById('tool-settings')
  };

  const navToggle = document.getElementById('nav-toggle');
  const navigation = document.getElementById('studio-navigation');

  if(!tabButtons.length || !sections.paper || !sections.settings) return;

  let currentTab = null;


  /* ================= TAB HELPERS ================= */

  function normalizeTab(name){
    return TABS.indexOf(name) >= 0 ? name : DEFAULT_TAB;
  }

  function readHash(){
    const raw = String(global.location.hash || '').replace(/^#\/?/, '');
    return normalizeTab(raw || DEFAULT_TAB);
  }


  /* ================= MOBILE NAVIGATION ================= */

  function isMobile(){
    return global.matchMedia('(max-width: 600px)').matches;
  }

  function openNavigation(){
    if(!navigation || !navToggle || !isMobile()) return;

    navigation.classList.add('open');
    navToggle.setAttribute('aria-expanded', 'true');
    navToggle.setAttribute('aria-label', 'Close navigation');
  }

  function closeNavigation(){
    if(!navigation || !navToggle) return;

    navigation.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
    navToggle.setAttribute('aria-label', 'Open navigation');
  }

  function toggleNavigation(){
    if(!navigation || !navToggle || !isMobile()) return;

    if(navigation.classList.contains('open')){
      closeNavigation();
    } else {
      openNavigation();
    }
  }


  /* ================= TAB SWITCHING ================= */

  function setTab(name, options){
    options = options || {};

    const tab = normalizeTab(name);

    if(tab === currentTab && !options.force){
      closeNavigation();
      return;
    }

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
      const newHash = '#' + tab;

      if(global.location.hash !== newHash){
        try{
          global.history.replaceState(null, '', newHash);
        }catch(e){
          global.location.hash = newHash;
        }
      }
    }

    if(options.scroll !== false){
      global.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  }


  /* ================= PUBLIC API ================= */

  global.PKApp = {
    switchTool: function(name){
      setTab(name);
    },

    currentTab: function(){
      return currentTab;
    },

    openNavigation: openNavigation,

    closeNavigation: closeNavigation
  };


  /* ================= HAMBURGER BUTTON ================= */

  if(navToggle){
    navToggle.addEventListener('click', toggleNavigation);
  }


  /* ================= NAVIGATION BUTTONS ================= */

  tabButtons.forEach(function(button){
    button.addEventListener('click', function(){
      setTab(button.dataset.tool);
    });
  });


  /* ================= OUTSIDE CLICK ================= */

  document.addEventListener('click', function(event){
    if(!navigation || !navToggle || !navigation.classList.contains('open')){
      return;
    }

    if(
      !navigation.contains(event.target) &&
      !navToggle.contains(event.target)
    ){
      closeNavigation();
    }
  });


  /* ================= KEYBOARD SUPPORT ================= */

  document.addEventListener('keydown', function(event){
    if(event.key === 'Escape'){
      closeNavigation();
    }
  });


  /* ================= RESPONSIVE RESIZE ================= */

  global.addEventListener('resize', function(){
    if(!isMobile()){
      closeNavigation();
    }
  });


  /* ================= HASH ROUTING ================= */

  global.addEventListener('hashchange', function(){
    setTab(readHash(), {
      silentHash: true
    });
  });


  /* ================= INITIALIZATION ================= */

  setTab(readHash(), {
    force: true,
    silentHash: true,
    scroll: false
  });

})(window, document);
