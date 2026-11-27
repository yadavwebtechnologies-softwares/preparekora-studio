/* ================================================================
   PREPAREKORA STUDIO — FIREBASE INITIALIZATION
   Firebase Authentication + Realtime Database
   ================================================================ */

import { initializeApp, getApps, getApp }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getDatabase,
  ref,
  get,
  onValue,
  set,
  update,
  remove
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";


(function initPrepareKoraFirebase(){

  'use strict';


  /* ================= FIREBASE CONFIG ================= */

  const firebaseConfig = {

    apiKey: "AIzaSyD8hhYqEMOYX6Gwq7xqSrPfLPA1T8SjlI4",

    authDomain: "preparekora-dev.firebaseapp.com",

    databaseURL: "https://preparekora-dev-default-rtdb.firebaseio.com",

    projectId: "preparekora-dev",

    storageBucket: "preparekora-dev.firebasestorage.app",

    messagingSenderId: "600332125480",

    appId: "1:600332125480:web:d50231f5cd592a8b5ebc1d"

  };


  /* ================= ADMIN UID ================= */

  const ADMIN_UID = "1e7R64Lmn0ROLSOdaYANgjzWGW83";


  /* ================= INITIALIZE APP ================= */

  const app = getApps().length
    ? getApp()
    : initializeApp(firebaseConfig);


  /* ================= AUTHENTICATION ================= */

  const auth = getAuth(app);


  /* ================= REALTIME DATABASE ================= */

  const database = getDatabase(app);


  /* ================= SESSION PERSISTENCE ================= */

  const ready = setPersistence(
    auth,
    browserLocalPersistence
  );


  /* ================= PUBLIC APPLICATION CONNECTION ================= */

  window.PKFirebase = Object.freeze({

    app: app,

    auth: auth,

    database: database,

    adminUid: ADMIN_UID,

    ready: ready,

    signInWithEmailAndPassword: signInWithEmailAndPassword,

    signOut: signOut,

    onAuthStateChanged: onAuthStateChanged,

    ref: ref,

    get: get,

    onValue: onValue,

    set: set,

    update: update,

    remove: remove

  });


  /* ================= INITIALIZATION EVENT ================= */

  ready.then(function(){

    window.dispatchEvent(
      new CustomEvent('pk:firebase-ready')
    );

    console.info(
      '[PrepareKora] Firebase initialized successfully.'
    );

  }).catch(function(error){

    console.error(
      '[PrepareKora] Firebase initialization failed:',
      error
    );

    window.dispatchEvent(
      new CustomEvent('pk:firebase-error', {
        detail: error
      })
    );

  });

})();
