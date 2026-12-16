/* ================================================================
   PREPAREKORA STUDIO
   Subject & Subtopic Manager + Workspace Settings
   Cloudflare Worker API Integration

   Features:
   - Admin email/password authentication
   - In-memory session token
   - Subject CRUD
   - Subtopic CRUD
   - Public catalog loading
   - Global QR destination URL management
   - Workspace PIN management
   - Automatic session expiration

   API ROUTES REQUIRED:

   GET    /api/catalog
   POST   /api/auth/login

   GET    /api/settings
   POST   /api/settings/qr-url
   POST   /api/settings/workspace-pin

   POST   /api/subjects
   PATCH  /api/subjects/:id
   DELETE /api/subjects/:id

   POST   /api/subjects/:id/subtopics
   PATCH  /api/subjects/:id/subtopics/:id
   DELETE /api/subjects/:id/subtopics/:id

   No Firebase credentials or PIN values are stored here.
   ================================================================ */

(function initStudio(global, document){
  'use strict';


  /* ================================================================
     CONFIGURATION
     ================================================================ */

  const API_BASE =
    'https://preparekora-studio-api.yadavsubba2003.workers.dev';


  /* ================================================================
     APPLICATION STATE
     ================================================================ */

  let sessionToken = null;
  let sessionTimer = null;

  const SESSION_STORAGE_KEY = 'pk.session.v1';

  function persistSession(expiresAt){
    if(!sessionToken) return;
    try{
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        token: sessionToken,
        expiresAt: Number(expiresAt) || (Date.now() + 3600000),
        lastActivity: Date.now()
      }));
    }catch(e){}
  }

  function readSession(){
    try{
      const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    }catch(e){ return null; }
  }

  function clearSession(){
    try{ sessionStorage.removeItem(SESSION_STORAGE_KEY); }catch(e){}
  }

  function touchSession(){
    const s = readSession();
    if(!s) return;
    s.lastActivity = Date.now();
    try{ sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(s)); }catch(e){}
  }

  function restoreSession(){
    const s = readSession();
    if(!s || !s.token) return false;
    if(s.expiresAt && s.expiresAt < Date.now()){
      clearSession();
      return false;
    }
    sessionToken = s.token;

    /* Reload catalog + settings so subject dropdown is populated on refresh */
    Promise.all([
      fetchCatalog().catch(function(e){
        console.warn('[PK] catalog restore failed:', e && e.message ? e.message : e);
      }),
      fetchSettings().catch(function(e){
        console.warn('[PK] settings restore failed:', e && e.message ? e.message : e);
      })
    ]);

    return true;
  }

  let catalog = { subjects: {} };

  let selectedSubjectId = null;

  let editingSubjectId = null;
  let editingSubtopicId = null;

  let savedQrUrl = '';

     const CATALOG_CACHE_KEY = 'pk.catalogCache.v1';


  /* ================================================================
     DOM REFERENCES
     ================================================================ */

  const el = {
    /* Authentication */

    loginForm: document.getElementById('settings-login-form'),
    email: document.getElementById('settings-admin-email'),
    password: document.getElementById('settings-admin-password'),
    authMessage: document.getElementById('settings-auth-message'),

    /* General settings */

    dataMessage: document.getElementById('settings-data-message'),

    /* PDF builder */

    subjectSelect: document.getElementById('paper-subject'),
    subtopicSelect: document.getElementById('paper-subtopic'),
    customWrap: document.getElementById('paper-custom-wrap'),
    customInput: document.getElementById('paper-custom-subject'),
    paperQrUrl: document.getElementById('paper-qr-url'),

    /* Subject manager */

    subjectForm: document.getElementById('subject-form'),
    subjectInput: document.getElementById('subject-name-input'),
    subjectSave: document.getElementById('subject-save-btn'),
    subjectCancel: document.getElementById('subject-cancel-edit'),
    subjectList: document.getElementById('subject-list'),
    subjectCount: document.getElementById('subject-count'),

    /* Selected subject */

    selectedSubjectName: document.getElementById(
      'selected-subject-name'
    ),

    /* Subtopic manager */

    subtopicForm: document.getElementById('subtopic-form'),
    subtopicInput: document.getElementById('subtopic-name-input'),
    subtopicSave: document.getElementById('subtopic-save-btn'),
    subtopicCancel: document.getElementById('subtopic-cancel-edit'),
    subtopicList: document.getElementById('subtopic-list'),
    subtopicCount: document.getElementById('subtopic-count'),

    /* Global QR URL settings */

    qrUrlForm: document.getElementById('qr-url-form'),
    qrUrlInput: document.getElementById('settings-qr-url-input'),
    qrUrlSave: document.getElementById('qr-url-save-btn'),
    qrUrlMessage: document.getElementById('qr-url-message'),

    /* Workspace PIN settings */

    workspacePinForm: document.getElementById('workspace-pin-form'),
    workspacePinNew: document.getElementById(
      'settings-workspace-pin-new'
    ),
    workspacePinConfirm: document.getElementById(
      'settings-workspace-pin-confirm'
    ),
    workspacePinSave: document.getElementById(
      'workspace-pin-save-btn'
    ),
    workspacePinMessage: document.getElementById(
      'workspace-pin-settings-message'
    )
  };


  /* ================================================================
     GENERAL HELPERS
     ================================================================ */

  function escapeId(id){
    return encodeURIComponent(String(id));
  }


  function showMessage(element, message, success){
    if(!element) return;

    element.textContent = message || '';
    element.classList.toggle('success', Boolean(success));
  }


  function clearMessage(element){
    showMessage(element, '', false);
  }


  function setFormLoading(button, loading, text){
    if(!button) return;

    if(loading){
      if(!button.dataset.originalText){
        button.dataset.originalText = button.textContent;
      }

      button.disabled = true;

      if(text){
        button.textContent = text;
      }

    }else{
      button.disabled = false;

      if(button.dataset.originalText){
        button.textContent = button.dataset.originalText;

        delete button.dataset.originalText;
      }
    }
  }


  function isValidUrl(value){
    try{
      const url = new URL(value);

      return (
        url.protocol === 'https:' ||
        url.protocol === 'http:'
      );
    }catch(error){
      return false;
    }
  }


  /* ================================================================
     SUBJECT DATA HELPERS
     ================================================================ */

  function subjectEntries(){
    return Object.entries(catalog.subjects || {})
      .filter(function(entry){
        return entry[1] && typeof entry[1] === 'object';
      })
      .map(function(entry){
        return {
          id: entry[0],
          name: String(entry[1].name || ''),
          subtopics: entry[1].subtopics || {}
        };
      })
      .sort(function(a, b){
        return a.name.localeCompare(b.name);
      });
  }


  function findSubject(id){
    return subjectEntries().find(function(subject){
      return subject.id === id;
    }) || null;
  }


  function findSubjectByName(name){
    const target = String(name || '').toLowerCase();

    return subjectEntries().find(function(subject){
      return subject.name.toLowerCase() === target;
    }) || null;
  }


  function subtopicEntries(subject){
    if(!subject) return [];

    return Object.entries(subject.subtopics || {})
      .filter(function(entry){
        return entry[1] && typeof entry[1] === 'object';
      })
      .map(function(entry){
        return {
          id: entry[0],
          name: String(entry[1].name || '')
        };
      })
      .sort(function(a, b){
        return a.name.localeCompare(b.name);
      });
  }


  /* ================================================================
     CLOUDFLARE WORKER REQUEST
     ================================================================ */

  async function apiRequest(path, options){
    options = options || {};

    const headers = new Headers(options.headers || {});

    headers.set('Accept', 'application/json');

    if(options.body !== undefined){
      headers.set('Content-Type', 'application/json');
    }

    if(sessionToken){
      headers.set('Authorization', 'Bearer ' + sessionToken);
    }

    const response = await fetch(
      API_BASE + path,
      {
        method: options.method || 'GET',
        headers: headers,
        body: options.body === undefined
          ? undefined
          : JSON.stringify(options.body),
        credentials: 'omit',
        cache: 'no-store'
      }
    );

    let result;

    try{
      result = await response.json();
    }catch(error){
      throw new Error('Server returned an invalid response.');
    }

    if(!response.ok || result.ok === false){
      if(response.status === 401 && sessionToken){
        lockSettings();
      }

      throw new Error(
        result.error ||
        result.message ||
        'Request failed. Please try again.'
      );
    }

    return result;
  }


  /* ================================================================
     CATALOG LOADING
     ================================================================ */

  async function fetchCatalog(){
    try{
      const result = await apiRequest('/api/catalog');

      catalog = {
        subjects: result.subjects || {}
      };

      try{
        localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(catalog));
      }catch(e){}

    }catch(error){
      let usedCache = false;

      try{
        const cached = localStorage.getItem(CATALOG_CACHE_KEY);
        if(cached){
          const parsed = JSON.parse(cached);
          if(parsed && parsed.subjects){
            catalog = parsed;
            usedCache = true;
          }
        }
      }catch(e){}

      console.warn(
        '[PK] Catalog fetch failed' +
        (usedCache ? ' — using cache' : ''),
        error && error.message ? error.message : error
      );
    }

    if(selectedSubjectId && !findSubject(selectedSubjectId)){
      selectedSubjectId = null;
    }

    populatePaperSubjects();
    renderSubjectList();
    renderSubtopicList();

    return catalog;
  }


  /* ================================================================
     PDF SUBJECT DROPDOWN
     ================================================================ */

  function populatePaperSubjects(){
    if(!el.subjectSelect) return;

    const previous = el.subjectSelect.value;

    el.subjectSelect.replaceChildren();

    function addOption(value, label){
      const option = document.createElement('option');

      option.value = value;
      option.textContent = label;

      el.subjectSelect.appendChild(option);
    }

    addOption('', '— Select subject —');

    subjectEntries().forEach(function(subject){
      addOption(subject.name, subject.name);
    });

    addOption('Custom', 'Custom');

    const stillAvailable = Array.from(
      el.subjectSelect.options
    ).some(function(option){
      return option.value === previous;
    });

    el.subjectSelect.value = stillAvailable ? previous : '';

    updatePaperSubtopics();
  }


  function updatePaperSubtopics(){
    if(!el.subjectSelect || !el.subtopicSelect){
      return;
    }

    const subjectName = el.subjectSelect.value;
    const previous = el.subtopicSelect.value;

    el.subtopicSelect.replaceChildren();

    const placeholder = document.createElement('option');

    placeholder.value = '';
    placeholder.textContent = '— Select subtopic —';

    el.subtopicSelect.appendChild(placeholder);

    const custom = subjectName === 'Custom';
    const subject = findSubjectByName(subjectName);
    const topics = subtopicEntries(subject);

    topics.forEach(function(topic){
      const option = document.createElement('option');

      option.value = topic.name;
      option.textContent = topic.name;

      el.subtopicSelect.appendChild(option);
    });

    el.subtopicSelect.disabled =
      custom || topics.length === 0;

    if(custom){
      el.subtopicSelect.options[0].textContent =
        '— Not available for custom subject —';
    }else if(!topics.length){
      el.subtopicSelect.options[0].textContent =
        '— No subtopics available —';
    }

    const previousAvailable = topics.some(function(topic){
      return topic.name === previous;
    });

    el.subtopicSelect.value = previousAvailable ? previous : '';
  }


  if(el.subjectSelect){
    el.subjectSelect.addEventListener(
      'change',
      updatePaperSubtopics
    );
  }


  /* ================================================================
     GLOBAL QR DESTINATION URL
     ================================================================ */

  function applyQrUrl(url){
    savedQrUrl = String(url || '').trim();

    /*
     * The PDF builder reads this existing field.
     * The URL is controlled from Settings only.
     */

    if(el.paperQrUrl){
      el.paperQrUrl.value = savedQrUrl;
    }
  }


  async function fetchSettings(){
    const result = await apiRequest('/api/settings');

    const settings = result.settings || result;

    const qrUrl = (
      settings.qrDestinationUrl ||
      settings.qrUrl ||
      ''
    );

    if(el.qrUrlInput){
      el.qrUrlInput.value = qrUrl;
    }

    applyQrUrl(qrUrl);

    return settings;
  }


  async function saveQrUrl(){
    if(!el.qrUrlInput) return;

    const url = el.qrUrlInput.value.trim();

    if(!url){
      showMessage(
        el.qrUrlMessage,
        'Enter the QR destination URL.',
        false
      );

      return;
    }

    if(!isValidUrl(url)){
      showMessage(
        el.qrUrlMessage,
        'Enter a valid HTTP or HTTPS URL.',
        false
      );

      return;
    }

    setFormLoading(el.qrUrlSave, true, 'Saving...');

    clearMessage(el.qrUrlMessage);

    try{
      const result = await apiRequest(
        '/api/settings/qr-url',
        {
          method: 'POST',
          body: { url: url }
        }
      );

      const savedUrl = (
        result.qrDestinationUrl ||
        result.url ||
        url
      );

      applyQrUrl(savedUrl);

      el.qrUrlInput.value = savedQrUrl;

      showMessage(
        el.qrUrlMessage,
        'QR destination URL saved successfully.',
        true
      );

    }catch(error){
      showMessage(el.qrUrlMessage, error.message, false);
    }finally{
      setFormLoading(el.qrUrlSave, false);
    }
  }


  if(el.qrUrlForm){
    el.qrUrlForm.addEventListener('submit', function(event){
      event.preventDefault();
      saveQrUrl();
    });
  }


  /* ================================================================
     WORKSPACE PIN MANAGEMENT
     ================================================================ */

  async function saveWorkspacePin(){
    if(!el.workspacePinNew || !el.workspacePinConfirm){
      return;
    }

    const pin = el.workspacePinNew.value;
    const confirmation = el.workspacePinConfirm.value;

    if(!/^[0-9]{4,12}$/.test(pin)){
      showMessage(
        el.workspacePinMessage,
        'PIN must contain 4 to 12 digits.',
        false
      );

      return;
    }

    if(pin !== confirmation){
      showMessage(
        el.workspacePinMessage,
        'The new PIN and confirmation do not match.',
        false
      );

      return;
    }

    setFormLoading(el.workspacePinSave, true, 'Updating...');

    clearMessage(el.workspacePinMessage);

    try{
      await apiRequest(
        '/api/settings/workspace-pin',
        {
          method: 'POST',
          body: { pin: pin }
        }
      );

      if(el.workspacePinForm){
        el.workspacePinForm.reset();
      }

      showMessage(
        el.workspacePinMessage,
        'Workspace PIN updated successfully.',
        true
      );

    }catch(error){
      showMessage(el.workspacePinMessage, error.message, false);
    }finally{
      setFormLoading(el.workspacePinSave, false);
    }
  }


  if(el.workspacePinForm){
    el.workspacePinForm.addEventListener('submit', function(event){
      event.preventDefault();
      saveWorkspacePin();
    });
  }


  /* ================================================================
     RENDER HELPERS
     ================================================================ */

  function makeEmpty(message){
    const p = document.createElement('p');

    p.className = 'empty-state';
    p.textContent = message;

    return p;
  }


  function makeActionButton(label, action, id, className){
    const button = document.createElement('button');

    button.type = 'button';
    button.textContent = label;
    button.dataset.action = action;
    button.dataset.id = id;

    if(className){
      button.className = className;
    }

    return button;
  }


  /* ================================================================
     SUBJECT MANAGER RENDER
     ================================================================ */

  function renderSubjectList(){
    if(!el.subjectList) return;

    const subjects = subjectEntries();

    el.subjectList.replaceChildren();

    if(el.subjectCount){
      el.subjectCount.textContent = String(subjects.length);
    }

    if(!subjects.length){
      el.subjectList.appendChild(
        makeEmpty('No subjects found. Add your first subject.')
      );

      return;
    }

    subjects.forEach(function(subject){
      const item = document.createElement('div');

      item.className =
        'manager-item' +
        (selectedSubjectId === subject.id ? ' selected' : '');

      const main = document.createElement('div');

      main.className = 'manager-item-main';

      const select = makeActionButton(
        subject.name,
        'select-subject',
        subject.id,
        'manager-item-select'
      );

      const actions = document.createElement('div');

      actions.className = 'manager-item-actions';

      actions.appendChild(
        makeActionButton('Edit', 'edit-subject', subject.id)
      );

      actions.appendChild(
        makeActionButton(
          'Delete',
          'delete-subject',
          subject.id,
          'delete-action'
        )
      );

      main.appendChild(select);
      main.appendChild(actions);

      item.appendChild(main);

      el.subjectList.appendChild(item);
    });
  }


  /* ================================================================
     SELECT SUBJECT FOR SUBTOPIC MANAGEMENT
     ================================================================ */

  function selectManagerSubject(id){
    const subject = findSubject(id);

    selectedSubjectId = subject ? id : null;

    if(el.selectedSubjectName){
      el.selectedSubjectName.textContent =
        subject ? subject.name : 'No subject selected';
    }

    const enabled = Boolean(subject);

    if(el.subtopicInput){
      el.subtopicInput.disabled = !enabled;
    }

    if(el.subtopicSave){
      el.subtopicSave.disabled = !enabled;
    }

    if(!enabled){
      cancelSubtopicEdit();
    }

    renderSubjectList();
    renderSubtopicList();
  }


  /* ================================================================
     SUBTOPIC MANAGER RENDER
     ================================================================ */

  function renderSubtopicList(){
    if(!el.subtopicList) return;

    const subject = findSubject(selectedSubjectId);
    const topics = subtopicEntries(subject);

    el.subtopicList.replaceChildren();

    if(el.subtopicCount){
      el.subtopicCount.textContent = String(topics.length);
    }

    if(!subject){
      el.subtopicList.appendChild(
        makeEmpty('Select a subject to view its subtopics.')
      );

      return;
    }

    if(!topics.length){
      el.subtopicList.appendChild(
        makeEmpty('No subtopics added for this subject.')
      );

      return;
    }

    topics.forEach(function(topic){
      const item = document.createElement('div');

      item.className = 'manager-item';

      const main = document.createElement('div');

      main.className = 'manager-item-main';

      const name = document.createElement('span');

      name.className = 'manager-item-name';
      name.textContent = topic.name;

      const actions = document.createElement('div');

      actions.className = 'manager-item-actions';

      actions.appendChild(
        makeActionButton('Edit', 'edit-subtopic', topic.id)
      );

      actions.appendChild(
        makeActionButton(
          'Delete',
          'delete-subtopic',
          topic.id,
          'delete-action'
        )
      );

      main.appendChild(name);
      main.appendChild(actions);

      item.appendChild(main);

      el.subtopicList.appendChild(item);
    });
  }


  /* ================================================================
     SUBJECT ACTION EVENTS
     ================================================================ */

  if(el.subjectList){
    el.subjectList.addEventListener('click', async function(event){
      const button = event.target.closest('button[data-action]');

      if(!button) return;

      const id = button.dataset.id;
      const action = button.dataset.action;


      /* SELECT SUBJECT */

      if(action === 'select-subject'){
        selectManagerSubject(id);

        clearMessage(el.dataMessage);

        return;
      }


      /* EDIT SUBJECT */

      if(action === 'edit-subject'){
        const subject = findSubject(id);

        if(!subject) return;

        editingSubjectId = id;

        el.subjectInput.value = subject.name;

        el.subjectSave.textContent = 'Save Changes';
        el.subjectCancel.hidden = false;

        el.subjectInput.focus();

        return;
      }


      /* DELETE SUBJECT */

      if(action === 'delete-subject'){
        const subject = findSubject(id);

        if(!subject) return;

        const confirmed = global.confirm(
          'Delete "' +
          subject.name +
          '" and all its subtopics? This cannot be undone.'
        );

        if(!confirmed) return;

        button.disabled = true;

        try{
          await apiRequest(
            '/api/subjects/' + escapeId(id),
            { method: 'DELETE' }
          );

          if(selectedSubjectId === id){
            selectedSubjectId = null;
          }

          cancelSubjectEdit();

          await fetchCatalog();

          selectManagerSubject(selectedSubjectId);

          showMessage(
            el.dataMessage,
            'Subject deleted successfully.',
            true
          );

        }catch(error){
          showMessage(el.dataMessage, error.message, false);

          button.disabled = false;
        }
      }
    });
  }


  /* ================================================================
     SUBJECT ADD / EDIT
     ================================================================ */

  if(el.subjectForm){
    el.subjectForm.addEventListener('submit', async function(event){
      event.preventDefault();

      const name = el.subjectInput.value.trim();

      if(!name){
        showMessage(el.dataMessage, 'Enter a subject name.', false);

        return;
      }

      setFormLoading(
        el.subjectSave,
        true,
        editingSubjectId ? 'Saving...' : 'Adding...'
      );

      try{
        if(editingSubjectId){
          const id = editingSubjectId;

          await apiRequest(
            '/api/subjects/' + escapeId(id),
            {
              method: 'PATCH',
              body: { name: name }
            }
          );

          cancelSubjectEdit();

          await fetchCatalog();

          selectManagerSubject(id);

          showMessage(
            el.dataMessage,
            'Subject updated successfully.',
            true
          );

        }else{
          await apiRequest(
            '/api/subjects',
            {
              method: 'POST',
              body: { name: name }
            }
          );

          el.subjectInput.value = '';

          await fetchCatalog();

          showMessage(
            el.dataMessage,
            'Subject added successfully.',
            true
          );
        }

      }catch(error){
        showMessage(el.dataMessage, error.message, false);
      }finally{
        setFormLoading(el.subjectSave, false);

        if(el.subjectSave){
          el.subjectSave.textContent =
            editingSubjectId ? 'Save Changes' : 'Add Subject';
        }
      }
    });
  }


  function cancelSubjectEdit(){
    editingSubjectId = null;

    if(el.subjectForm){
      el.subjectForm.reset();
    }

    if(el.subjectSave){
      el.subjectSave.textContent = 'Add Subject';
    }

    if(el.subjectCancel){
      el.subjectCancel.hidden = true;
    }
  }


  if(el.subjectCancel){
    el.subjectCancel.addEventListener('click', cancelSubjectEdit);
  }


  /* ================================================================
     SUBTOPIC ACTION EVENTS
     ================================================================ */

  if(el.subtopicList){
    el.subtopicList.addEventListener('click', async function(event){
      const button = event.target.closest('button[data-action]');

      if(!button) return;

      const id = button.dataset.id;
      const action = button.dataset.action;

      const subject = findSubject(selectedSubjectId);

      if(!subject) return;

      const topic = subtopicEntries(subject).find(function(item){
        return item.id === id;
      });

      if(!topic) return;


      /* EDIT SUBTOPIC */

      if(action === 'edit-subtopic'){
        editingSubtopicId = id;

        el.subtopicInput.value = topic.name;

        el.subtopicSave.textContent = 'Save Changes';
        el.subtopicCancel.hidden = false;

        el.subtopicInput.focus();

        return;
      }


      /* DELETE SUBTOPIC */

      if(action === 'delete-subtopic'){
        const confirmed = global.confirm(
          'Delete subtopic "' + topic.name + '"?'
        );

        if(!confirmed) return;

        button.disabled = true;

        const subjectId = selectedSubjectId;

        try{
          await apiRequest(
            '/api/subjects/' +
            escapeId(subjectId) +
            '/subtopics/' +
            escapeId(id),
            { method: 'DELETE' }
          );

          cancelSubtopicEdit();

          await fetchCatalog();

          selectManagerSubject(subjectId);

          showMessage(
            el.dataMessage,
            'Subtopic deleted successfully.',
            true
          );

        }catch(error){
          showMessage(el.dataMessage, error.message, false);

          button.disabled = false;
        }
      }
    });
  }


  /* ================================================================
     SUBTOPIC ADD / EDIT
     ================================================================ */

  if(el.subtopicForm){
    el.subtopicForm.addEventListener('submit', async function(event){
      event.preventDefault();

      if(!selectedSubjectId){
        showMessage(el.dataMessage, 'Select a subject first.', false);

        return;
      }

      const name = el.subtopicInput.value.trim();

      if(!name){
        showMessage(el.dataMessage, 'Enter a subtopic name.', false);

        return;
      }

      const subjectId = selectedSubjectId;

      setFormLoading(
        el.subtopicSave,
        true,
        editingSubtopicId ? 'Saving...' : 'Adding...'
      );

      try{
        if(editingSubtopicId){
          const id = editingSubtopicId;

          await apiRequest(
            '/api/subjects/' +
            escapeId(subjectId) +
            '/subtopics/' +
            escapeId(id),
            {
              method: 'PATCH',
              body: { name: name }
            }
          );

          cancelSubtopicEdit();

          await fetchCatalog();

          selectManagerSubject(subjectId);

          showMessage(
            el.dataMessage,
            'Subtopic updated successfully.',
            true
          );

        }else{
          await apiRequest(
            '/api/subjects/' +
            escapeId(subjectId) +
            '/subtopics',
            {
              method: 'POST',
              body: { name: name }
            }
          );

          el.subtopicInput.value = '';

          await fetchCatalog();

          selectManagerSubject(subjectId);

          showMessage(
            el.dataMessage,
            'Subtopic added successfully.',
            true
          );
        }

      }catch(error){
        showMessage(el.dataMessage, error.message, false);
      }finally{
        setFormLoading(el.subtopicSave, false);

        if(el.subtopicSave){
          el.subtopicSave.textContent =
            editingSubtopicId ? 'Save Changes' : 'Add Subtopic';
        }
      }
    });
  }


  function cancelSubtopicEdit(){
    editingSubtopicId = null;

    if(el.subtopicForm){
      el.subtopicForm.reset();
    }

    if(el.subtopicSave){
      el.subtopicSave.textContent = 'Add Subtopic';
    }

    if(el.subtopicCancel){
      el.subtopicCancel.hidden = true;
    }
  }


  if(el.subtopicCancel){
    el.subtopicCancel.addEventListener('click', cancelSubtopicEdit);
  }


  /* ================================================================
     ADMIN LOGIN
     ================================================================ */

  async function unlock(email, password){
    clearMessage(el.authMessage);

    if(!email || !password){
      throw new Error('Enter your admin email and password.');
    }

    const result = await apiRequest(
      '/api/auth/login',
      {
        method: 'POST',
        body: { email: email, password: password }
      }
    );

    if(!result.sessionToken){
      throw new Error('The server did not return a valid session.');
    }

    sessionToken = result.sessionToken;

    try{
      /*
       * Both catalog and settings must load
       * before the dashboard is opened.
       */

      await Promise.all([
        fetchCatalog(),
        fetchSettings()
      ]);

    }catch(error){
      sessionToken = null;

      applyQrUrl('');

      throw error;
    }


    /* SESSION EXPIRATION */

    if(sessionTimer){
      global.clearTimeout(sessionTimer);
      sessionTimer = null;
    }

    const expiresIn = Math.max(
      1,
      Math.min(Number(result.expiresIn || 3600), 3600)
    );

    persistSession(Date.now() + expiresIn * 1000);

    sessionTimer = global.setTimeout(function(){
      lockSettings();

      showMessage(
        el.authMessage,
        'Session expired. Please sign in again.',
        false
      );
    }, expiresIn * 1000);


    /* OPEN DASHBOARD */

    if(global.PKApp){
      global.PKApp.setSettingsUnlocked(true);
    }

    if(el.password){
      el.password.value = '';
    }

    showMessage(
      el.authMessage,
      'Admin login successful.',
      true
    );

    clearMessage(el.dataMessage);

    return true;
  }


  /* ================================================================
     ADMIN LOGOUT / WORKSPACE LOCK
     ================================================================ */

  function lockSettings(){
    sessionToken = null;
    clearSession();

    if(sessionTimer){
      global.clearTimeout(sessionTimer);
      sessionTimer = null;
    }

    editingSubjectId = null;
    editingSubtopicId = null;

    cancelSubjectEdit();
    cancelSubtopicEdit();

    if(el.password){
      el.password.value = '';
    }

    if(el.workspacePinNew){
      el.workspacePinNew.value = '';
    }

    if(el.workspacePinConfirm){
      el.workspacePinConfirm.value = '';
    }

    clearMessage(el.qrUrlMessage);
    clearMessage(el.workspacePinMessage);

    if(el.email){
      el.email.value = '';
    }

    applyQrUrl(savedQrUrl);

    if(global.PKApp){
      global.PKApp.setSettingsUnlocked(false);
    }

    clearMessage(el.authMessage);
  }


  /* ================================================================
     PUBLIC SETTINGS API
     ================================================================ */

  global.PKSettings = Object.freeze({
    unlock: unlock,

    lock: lockSettings,

    refresh: fetchCatalog,

    refreshSettings: fetchSettings,

    getQrUrl: function(){
      return savedQrUrl;
    },

    isUnlocked: function(){
      return Boolean(sessionToken);
    },

    touch: touchSession,

    getLastActivity: function(){
      const s = readSession();
      return s ? (s.lastActivity || 0) : 0;
    }
  });


  /* ================================================================
     INITIALIZATION
     ================================================================ */

  /*
   * Keep the QR field empty until an authenticated
   * settings request loads the saved destination URL.
   */

  applyQrUrl('');

  if(restoreSession()){
    setTimeout(function(){
      try{
        global.dispatchEvent(new CustomEvent('pk:sessionrestored'));
      }catch(e){}
    }, 0);
  }

  console.info(
    'PrepareKora Studio manager initialized.'
  );

})(window, document);
