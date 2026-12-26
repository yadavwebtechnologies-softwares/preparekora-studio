WORKSPACE.JS PATCH — SUBJECT PERSISTENCE
========================================

1) Replace the existing saveSubjectEdit, removeSubject and addSubject functions
   with the complete versions below.

2) In renderSettings(), the existing click listeners can remain as they are:
      b.addEventListener('click', () => saveSubjectEdit(b.dataset.code))
      b.addEventListener('click', () => removeSubject(b.dataset.code))
   The replacement functions handle their own errors. For clarity, they may also
   be written as `() => { void saveSubjectEdit(...); }` and similarly for remove.

3) In init(), REMOVE the unconditional line:
      try { PKStore.saveCfg(cfg); } catch (e) { console.warn('saveCfg failed', e); }
   Do not save defaults automatically during startup. This prevents a fallback
   configuration from overwriting the saved database config.

4) In init(), the sequence-initialization block can also be removed. Missing
   subject sequences already fall back to idSettings.startSet/startQ in
   PKStore.getSubjectSeq(). A sequence is saved when an ID is reserved.

REPLACEMENT FUNCTIONS
---------------------

async function saveSubjectEdit(oldCode) {
  const row = Array.from(document.querySelectorAll('.subject-row')).find(item => {
    const input = item.querySelector('.subj-name-edit');
    return input && input.dataset.code === oldCode;
  });
  if (!row) {
    msg('subjMsg', 'Could not find the subject row. Please refresh and try again.', false);
    return;
  }

  const nameInput = row.querySelector('.subj-name-edit');
  const codeInput = row.querySelector('.subj-code-edit');
  const newName = nameInput.value.trim();
  const newCode = codeInput.value.trim().toUpperCase();

  if (!newName) {
    msg('subjMsg', 'Subject name is required.', false);
    nameInput.focus();
    return;
  }
  if (!/^[A-Z0-9]{1,8}$/.test(newCode)) {
    msg('subjMsg', 'Code must contain 1–8 letters or numbers.', false);
    codeInput.focus();
    return;
  }

  const cfg = PKStore.loadCfg();
  if (newCode !== oldCode && cfg.subjects.some(s => s.code === newCode)) {
    msg('subjMsg', 'This subject code is already in use.', false);
    codeInput.focus();
    return;
  }

  const subject = cfg.subjects.find(s => s.code === oldCode);
  if (!subject) {
    msg('subjMsg', 'Subject not found. Refresh the page and try again.', false);
    return;
  }

  const saveButton = row.querySelector('.subj-save');
  if (saveButton) saveButton.disabled = true;
  if (saveButton) saveButton.textContent = 'Saving…';

  const oldSeq = PKStore.loadSeq();
  let sequenceWasMigrated = false;

  try {
    // If the code changes, migrate its sequence first so generated IDs do not
    // restart from the beginning under the new code.
    if (newCode !== oldCode) {
      const migratedSeq = Object.assign({}, oldSeq);
      migratedSeq[newCode] = migratedSeq[oldCode] || {
        set: cfg.idSettings.startSet,
        q: cfg.idSettings.startQ
      };
      delete migratedSeq[oldCode];

      const seqResult = await PKStore.saveSeq(migratedSeq);
      if (!seqResult || !seqResult.ok) {
        throw new Error((seqResult && seqResult.error) || 'Could not save the updated subject sequence.');
      }
      sequenceWasMigrated = true;
    }

    subject.name = newName;
    subject.code = newCode;

    const cfgResult = await PKStore.saveCfg(cfg);
    if (!cfgResult || !cfgResult.ok) {
      if (sequenceWasMigrated) {
        const rollback = await PKStore.saveSeq(oldSeq);
        if (!rollback || !rollback.ok) {
          console.error('Sequence rollback failed after config save failure.');
        }
      }
      throw new Error((cfgResult && cfgResult.error) || 'The database did not confirm the subject update.');
    }

    renderSettings();
    loadSubjectDropdown();
    msg('subjMsg', 'Subject updated and saved to the database.', true);
  } catch (error) {
    console.error('[Workspace] Subject update failed:', error);
    msg('subjMsg', 'Subject was not updated: ' + (error.message || error), false);
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.textContent = 'Save';
    }
  }
}

async function removeSubject(code) {
  const cfg = PKStore.loadCfg();
  if (cfg.subjects.length <= 1) {
    msg('subjMsg', 'At least one subject must remain.', false);
    return;
  }
  if (!confirm('Remove subject "' + code + '"? This will not delete previously generated ID history.')) return;

  const oldSeq = PKStore.loadSeq();
  const nextSeq = Object.assign({}, oldSeq);
  delete nextSeq[code];

  const nextCfg = Object.assign({}, cfg, {
    subjects: cfg.subjects.filter(s => s.code !== code)
  });

  try {
    // Save sequence cleanup first. If config save fails, restore the old sequence.
    const seqResult = await PKStore.saveSeq(nextSeq);
    if (!seqResult || !seqResult.ok) {
      throw new Error((seqResult && seqResult.error) || 'Could not update the subject sequence.');
    }

    const cfgResult = await PKStore.saveCfg(nextCfg);
    if (!cfgResult || !cfgResult.ok) {
      const rollback = await PKStore.saveSeq(oldSeq);
      if (!rollback || !rollback.ok) {
        console.error('Sequence rollback failed after subject removal was rejected.');
      }
      throw new Error((cfgResult && cfgResult.error) || 'The database did not confirm subject removal.');
    }

    renderSettings();
    loadSubjectDropdown();
    msg('subjMsg', 'Subject removed and database updated. Existing ID history was preserved.', true);
  } catch (error) {
    console.error('[Workspace] Subject removal failed:', error);
    msg('subjMsg', 'Subject was not removed: ' + (error.message || error), false);
  }
}

async function addSubject() {
  const nameInput = $('newSubjectName');
  const codeInput = $('newSubjectCode');
  const button = $('addSubjectBtn');
  const name = nameInput.value.trim();
  const code = codeInput.value.trim().toUpperCase();

  if (!name) {
    msg('subjMsg', 'Enter a subject name.', false);
    nameInput.focus();
    return;
  }
  if (!/^[A-Z0-9]{1,8}$/.test(code)) {
    msg('subjMsg', 'Code must contain 1–8 letters or numbers.', false);
    codeInput.focus();
    return;
  }

  const cfg = PKStore.loadCfg();
  if (cfg.subjects.some(s => s.code === code)) {
    msg('subjMsg', 'This subject code already exists.', false);
    codeInput.focus();
    return;
  }
  if (cfg.subjects.some(s => String(s.name).trim().toLowerCase() === name.toLowerCase())) {
    msg('subjMsg', 'A subject with this name already exists.', false);
    nameInput.focus();
    return;
  }

  cfg.subjects.push({ name, code });
  if (button) {
    button.disabled = true;
    button.textContent = 'Saving…';
  }
  msg('subjMsg', 'Saving subject to the database…', true);

  try {
    // Do not clear inputs or show success until the Worker confirms the config save.
    const cfgResult = await PKStore.saveCfg(cfg);
    if (!cfgResult || !cfgResult.ok) {
      throw new Error((cfgResult && cfgResult.error) || 'The database did not confirm the subject save.');
    }

    // A missing sequence naturally uses the configured starting values. Save an
    // explicit entry as well, but do not report the subject itself as unsaved if
    // this secondary sequence write fails after the config has been saved.
    let sequenceWarning = '';
    const seq = PKStore.loadSeq();
    if (!seq[code]) {
      seq[code] = { set: cfg.idSettings.startSet, q: cfg.idSettings.startQ };
      const seqResult = await PKStore.saveSeq(seq);
      if (!seqResult || !seqResult.ok) {
        sequenceWarning = ' The subject is saved, but its ID sequence could not be synced yet.';
      }
    }

    nameInput.value = '';
    codeInput.value = '';
    loadSubjectDropdown();
    renderSettings();
    msg('subjMsg', 'Subject added and saved to the database.' + sequenceWarning, !sequenceWarning);
  } catch (error) {
    console.error('[Workspace] Subject add failed:', error);
    // Keep the user's input intact so they can retry without retyping.
    msg('subjMsg', 'Subject was not saved: ' + (error.message || error), false);
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Add subject';
    }
  }
}

OPTIONAL SAFETY IMPROVEMENT FOR msg()
-------------------------------------

Replace the existing msg() function with this null-safe version:

function msg(id, text, ok) {
  const el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = 'field-msg' + (ok ? ' success' : '');
}

IMPORTANT
---------
Use this patch together with the updated store.js. Also update app2.js so it
DOES NOT call showWorkspace() when PKStore.bootstrap() fails. Otherwise the
workspace may initialize with fallback defaults even though the database could
not be read.

5) IMPORTANT COMPATIBILITY CHANGE: the updated store.js makes custom-font saves
   asynchronous and reports whether the Worker confirmed the write. Replace the
   existing saveStoredCustomFonts() helper with this async version:

async function saveStoredCustomFonts(list) {
  if (global.PKStore && typeof global.PKStore.setCustomFonts === 'function') {
    try {
      const result = await global.PKStore.setCustomFonts(list);
      return Boolean(result && result.ok);
    } catch (error) {
      console.warn('Failed to save custom fonts:', error);
      return false;
    }
  }
  // Keep the legacy local fallback only for environments where PKStore is absent.
  try {
    localStorage.setItem(CUSTOM_FONTS_KEY, JSON.stringify(list));
    return true;
  } catch (error) {
    console.warn('Failed to save custom fonts:', error);
    return false;
  }
}

In the font import change handler, change:
  const saved = saveStoredCustomFonts(list);
to:
  const saved = await saveStoredCustomFonts(list);

This prevents the new asynchronous store API from reporting a custom font as saved
before the Worker confirms persistence.

6) GENERATED-ID SAFETY — IMPORTANT
----------------------------------
The updated store makes reserveId() asynchronous so ID sequence and history must
be confirmed by the Worker before an image is generated. In handleDownload(),
replace:

  const entry = PKStore.reserveId(cfg, seq, d.subjectCode, d.subjectName);

with:

  const entry = await PKStore.reserveId(cfg, seq, d.subjectCode, d.subjectName);

If the sequence or history write fails, the download flow will stop and show the
existing Download failed alert rather than creating an image with an ID that was
not durably recorded.

7) RESET-SEQUENCE SAFETY
------------------------
Replace the existing resetAllSeq click listener in wireSettings() with:

  $('resetAllSeq').addEventListener('click', async () => {
    if (!confirm('Reset all subject sequences to the starting set/question?')) return;
    const button = $('resetAllSeq');
    const c = PKStore.loadCfg();
    if (button) button.disabled = true;
    try {
      await PKStore.resetAllSeq(c);
      renderSettings();
      renderPreview();
      msg('subjMsg', 'All subject sequences were reset and saved to the database.', true);
    } catch (error) {
      console.error('[Workspace] Sequence reset failed:', error);
      msg('subjMsg', 'Sequences were not reset: ' + (error.message || error), false);
    } finally {
      if (button) button.disabled = false;
    }
  });

This is required because resetAllSeq() now waits for the database result.

8) STARTUP — DO NOT WRITE DEFAULTS OVER SAVED DATA
-------------------------------------------------
Inside init(), keep the settings normalization needed for rendering, but remove
these two startup write behaviours:

  try { PKStore.saveCfg(cfg); } catch (e) { ... }

and the block that creates missing seq entries and calls PKStore.saveSeq(seq).

Do not replace missing subjects with a different default and then save that
fallback. The store returns DEFAULT_CFG merged with the server config for display;
only explicit user actions should write settings to the database.

9) CUSTOM FONT SAVE MUST WAIT FOR THE WORKER
--------------------------------------------
Use the async saveStoredCustomFonts() helper and await it in the file-import
handler as described in section 5 above. Do not show "saved" until the Worker
confirms the fonts endpoint write.
