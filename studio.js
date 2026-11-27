
/* ================================================================
   PREPAREKORA STUDIO — SUBJECT & SUBTOPIC MANAGER
   Cloudflare Worker API integration

   - Email/password authentication
   - In-memory session token
   - Subject CRUD
   - Subtopic CRUD
   - Public subject loading for PDF Builder
   - No Firebase credentials in frontend
   ================================================================ */

(function initStudio(global, document){
  'use strict';

  const API_BASE =
    'https://preparekora-studio-api.yadavsubba2003.workers.dev';

  let sessionToken = null;
  let sessionTimer = null;

  let catalog = { subjects: {} };
  let selectedSubjectId = null;

  let editingSubjectId = null;
  let editingSubtopicId = null;


  /* ================= DOM REFERENCES ================= */

  const el = {
    loginForm: document.getElementById('settings-login-form'),
    email: document.getElementById('settings-admin-email'),
    password: document.getElementById('settings-admin-password'),
    authMessage: document.getElementById('settings-auth-message'),
    dataMessage: document.getElementById('settings-data-message'),

    subjectSelect: document.getElementById('paper-subject'),
    subtopicSelect: document.getElementById('paper-subtopic'),
    customWrap: document.getElementById('paper-custom-wrap'),
    customInput: document.getElementById('paper-custom-subject'),

    subjectForm: document.getElementById('subject-form'),
    subjectInput: document.getElementById('subject-name-input'),
    subjectSave: document.getElementById('subject-save-btn'),
    subjectCancel: document.getElementById('subject-cancel-edit'),
    subjectList: document.getElementById('subject-list'),
    subjectCount: document.getElementById('subject-count'),

    selectedSubjectName: document.getElementById('selected-subject-name'),

    subtopicForm: document.getElementById('subtopic-form'),
    subtopicInput: document.getElementById('subtopic-name-input'),
    subtopicSave: document.getElementById('subtopic-save-btn'),
    subtopicCancel: document.getElementById('subtopic-cancel-edit'),
    subtopicList: document.getElementById('subtopic-list'),
    subtopicCount: document.getElementById('subtopic-count')
  };


  /* ================= GENERAL HELPERS ================= */

  function escapeId(id){
    return encodeURIComponent(String(id));
  }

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
    return subjectEntries().find(function(subject){
      return subject.name.toLowerCase() ===
        String(name).toLowerCase();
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

  function showMessage(element, message, success){
    if(!element) return;

    element.textContent = message || '';
    element.classList.toggle('success', Boolean(success));
  }

  function setFormLoading(button, loading, text){
    if(!button) return;

    if(loading){
      button.dataset.originalText = button.textContent;
      button.disabled = true;
      button.textContent = text || 'Please wait...';
    } else {
      button.disabled = false;

      if(button.dataset.originalText){
        button.textContent = button.dataset.originalText;
        delete button.dataset.originalText;
      }
    }
  }


  /* ================= WORKER REQUEST ================= */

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

    const response = await fetch(API_BASE + path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body === undefined
        ? undefined
        : JSON.stringify(options.body),
      credentials: 'omit',
      cache: 'no-store'
    });

    let result;

    try{
      result = await response.json();
    }catch(e){
      throw new Error('Server returned an invalid response.');
    }

    if(!response.ok || result.ok === false){
      if(response.status === 401 && sessionToken){
        lockSettings();
      }

      throw new Error(
        result.error || 'Request failed. Please try again.'
      );
    }

    return result;
  }


  /* ================= CATALOG LOADING ================= */

  async function fetchCatalog(){
    const result = await apiRequest('/api/catalog');

    catalog = {
      subjects: result.subjects || {}
    };

    populatePaperSubjects();
    renderSubjectList();
    renderSubtopicList();

    return catalog;
  }


  /* ================= PDF SUBJECT DROPDOWN ================= */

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

    const stillAvailable =
      Array.from(el.subjectSelect.options).some(function(option){
        return option.value === previous;
      });

    if(stillAvailable){
      el.subjectSelect.value = previous;
    } else {
      el.subjectSelect.value = '';
    }

    updatePaperSubtopics();
  }

  function updatePaperSubtopics(){
    if(!el.subjectSelect || !el.subtopicSelect) return;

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

    el.subtopicSelect.disabled = custom || topics.length === 0;

    if(custom){
      el.subtopicSelect.options[0].textContent =
        '— Not available for custom subject —';
    } else if(!topics.length){
      el.subtopicSelect.options[0].textContent =
        '— No subtopics available —';
    }

    if(topics.some(function(topic){
      return topic.name === previous;
    })){
      el.subtopicSelect.value = previous;
    }
  }

  if(el.subjectSelect){
    el.subjectSelect.addEventListener(
      'change',
      updatePaperSubtopics
    );
  }


  /* ================= SUBJECT MANAGER RENDER ================= */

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

  function renderSubjectList(){
    if(!el.subjectList) return;

    const subjects = subjectEntries();

    el.subjectList.replaceChildren();
    el.subjectCount.textContent = String(subjects.length);

    if(!subjects.length){
      el.subjectList.appendChild(
        makeEmpty('No subjects found. Add your first subject.')
      );
      return;
    }

    subjects.forEach(function(subject){
      const item = document.createElement('div');

      item.className = 'manager-item' +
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


  /* ================= SELECT MANAGER SUBJECT ================= */

  function selectManagerSubject(id){
    const subject = findSubject(id);

    selectedSubjectId = subject ? id : null;

    el.selectedSubjectName.textContent =
      subject ? subject.name : 'No subject selected';

    const enabled = Boolean(subject);

    el.subtopicInput.disabled = !enabled;
    el.subtopicSave.disabled = !enabled;

    if(!enabled){
      cancelSubtopicEdit();
    }

    renderSubjectList();
    renderSubtopicList();
  }


  /* ================= SUBTOPIC RENDER ================= */

  function renderSubtopicList(){
    if(!el.subtopicList) return;

    const subject = findSubject(selectedSubjectId);

    const topics = subtopicEntries(subject);

    el.subtopicList.replaceChildren();

    el.subtopicCount.textContent = String(topics.length);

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


  /* ================= SUBJECT ACTION EVENTS ================= */

  el.subjectList.addEventListener('click', async function(event){
    const button = event.target.closest('button[data-action]');
    if(!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    if(action === 'select-subject'){
      selectManagerSubject(id);
      return;
    }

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

    if(action === 'delete-subject'){
      const subject = findSubject(id);
      if(!subject) return;

      const confirmed = global.confirm(
        'Delete "' + subject.name +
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
      }
    }
  });


  /* ================= SUBJECT ADD / EDIT ================= */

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

      } else {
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
      el.subjectSave.textContent =
        editingSubjectId ? 'Save Changes' : 'Add Subject';
    }
  });

  function cancelSubjectEdit(){
    editingSubjectId = null;

    el.subjectForm.reset();

    el.subjectSave.textContent = 'Add Subject';
    el.subjectCancel.hidden = true;
  }

  el.subjectCancel.addEventListener(
    'click',
    cancelSubjectEdit
  );


  /* ================= SUBTOPIC ACTION EVENTS ================= */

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

    if(action === 'edit-subtopic'){
      editingSubtopicId = id;

      el.subtopicInput.value = topic.name;
      el.subtopicSave.textContent = 'Save Changes';
      el.subtopicCancel.hidden = false;

      el.subtopicInput.focus();
      return;
    }

    if(action === 'delete-subtopic'){
      if(!global.confirm(
        'Delete subtopic "' + topic.name + '"?'
      )){
        return;
      }

      button.disabled = true;

      try{
        await apiRequest(
          '/api/subjects/' + escapeId(selectedSubjectId) +
          '/subtopics/' + escapeId(id),
          { method: 'DELETE' }
        );

        cancelSubtopicEdit();

        await fetchCatalog();

        showMessage(
          el.dataMessage,
          'Subtopic deleted successfully.',
          true
        );

      }catch(error){
        showMessage(el.dataMessage, error.message, false);
      }
    }
  });


  /* ================= SUBTOPIC ADD / EDIT ================= */

  el.subtopicForm.addEventListener('submit', async function(event){
    event.preventDefault();

    if(!selectedSubjectId){
      showMessage(
        el.dataMessage,
        'Select a subject first.',
        false
      );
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
          '/api/subjects/' + escapeId(subjectId) +
          '/subtopics/' + escapeId(id),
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

      } else {
        await apiRequest(
          '/api/subjects/' + escapeId(subjectId) + '/subtopics',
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
      el.subtopicSave.textContent =
        editingSubtopicId ? 'Save Changes' : 'Add Subtopic';
    }
  });

  function cancelSubtopicEdit(){
    editingSubtopicId = null;

    el.subtopicForm.reset();

    el.subtopicSave.textContent = 'Add Subtopic';
    el.subtopicCancel.hidden = true;
  }

  el.subtopicCancel.addEventListener(
    'click',
    cancelSubtopicEdit
  );


  /* ================= LOGIN / UNLOCK ================= */

  async function unlock(email, password){
    showMessage(el.authMessage, '', false);

    if(!email || !password){
      throw new Error('Enter your admin email and password.');
    }

    const result = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: {
        email: email,
        password: password
      }
    });

    if(!result.sessionToken){
      throw new Error('The server did not return a valid session.');
    }

    sessionToken = result.sessionToken;

    try{
      await fetchCatalog();

    }catch(error){
      sessionToken = null;
      throw error;
    }

    if(sessionTimer){
      clearTimeout(sessionTimer);
    }

    const expiresIn = Math.max(
      1,
      Number(result.expiresIn || 3600)
    );

    sessionTimer = setTimeout(function(){
      lockSettings();

      showMessage(
        el.authMessage,
        'Session expired. Please sign in again.',
        false
      );
    }, expiresIn * 1000);

    if(global.PKApp){
      global.PKApp.setSettingsUnlocked(true);
    }

    el.password.value = '';

    showMessage(
      el.authMessage,
      'Settings unlocked successfully.',
      true
    );

    showMessage(el.dataMessage, '', true);

    return true;
  }


  /* ================= LOCK ================= */

  function lockSettings(){
    sessionToken = null;

    if(sessionTimer){
      clearTimeout(sessionTimer);
      sessionTimer = null;
    }

    editingSubjectId = null;
    editingSubtopicId = null;

    if(el.password){
      el.password.value = '';
    }

    cancelSubjectEdit();
    cancelSubtopicEdit();

    if(global.PKApp){
      global.PKApp.setSettingsUnlocked(false);
    }

    showMessage(el.authMessage, '', false);
  }


  /* ================= PUBLIC SETTINGS API ================= */

  global.PKSettings = Object.freeze({
    unlock: unlock,
    lock: lockSettings,
    refresh: fetchCatalog,

    isUnlocked: function(){
      return Boolean(sessionToken);
    }
  });


  /* ================= INITIAL CATALOG ================= */

  fetchCatalog().catch(function(error){
    console.error('[PrepareKora] Catalog loading failed:', error);

    showMessage(
      el.dataMessage,
      'Could not load subjects: ' + error.message,
      false
    );
  });

})(window, document);
