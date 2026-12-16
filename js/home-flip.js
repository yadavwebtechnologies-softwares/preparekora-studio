/* ============================================================
   HOME FLIP CAROUSEL — 3D rotateY + swipe + dots + autoplay
   Pure additive, existing IDs untouched.
   Card 2 & 3 are direct <a> links — no click handler needed.
   ============================================================ */

(function () {
  'use strict';

  function init() {
    var stage = document.getElementById('home-flip-stage');
    if (!stage) return;

    var panels  = Array.prototype.slice.call(stage.querySelectorAll('.home-panel'));
    var dotsBox = document.getElementById('home-dots');
    var prevBtn = document.getElementById('home-prev');
    var nextBtn = document.getElementById('home-next');
    var total   = panels.length;
    if (!total) return;

    var active   = 0;
    var reduced  = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var AUTOPLAY = 5500;

    /* ---------- Build dots ---------- */

    if (dotsBox) {
      dotsBox.innerHTML = '';
      panels.forEach(function (_, i) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'carousel-dot';
        dot.setAttribute('role', 'tab');
        dot.setAttribute('aria-label', 'Show workspace ' + (i + 1));
        dot.addEventListener('click', function () { goTo(i); });
        dotsBox.appendChild(dot);
      });
    }

    /* ---------- Render ---------- */

    function apply() {
      panels.forEach(function (panel, i) {
        var d = (i - active + total) % total;

        var tf, op, pe, z;

        if (d === 0) {
          tf = 'translateZ(0) rotateY(0deg) scale(1)';
          op = 1; pe = 'auto'; z = 3;
        } else if (d === 1) {
          tf = 'translateZ(-120px) rotateY(-100deg) scale(0.82)';
          op = 0; pe = 'none'; z = 2;
        } else {
          tf = 'translateZ(-120px) rotateY(100deg) scale(0.82)';
          op = 0; pe = 'none'; z = 1;
        }

        panel.style.transform     = tf;
        panel.style.opacity       = String(op);
        panel.style.pointerEvents = pe;
        panel.style.zIndex        = String(z);
        panel.classList.toggle('is-active', d === 0);
        panel.setAttribute('aria-hidden', d === 0 ? 'false' : 'true');
      });

      if (dotsBox) {
        Array.prototype.forEach.call(dotsBox.children, function (dot, i) {
          var on = i === active;
          dot.classList.toggle('is-active', on);
          dot.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }
    }

    function goTo(i) {
      active = ((i % total) + total) % total;
      apply();
    }

    /* ---------- Arrows ---------- */

    if (prevBtn) prevBtn.addEventListener('click', function () { goTo(active - 1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { goTo(active + 1); });

    /* ---------- Keyboard ---------- */

    stage.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft')  { e.preventDefault(); goTo(active - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); goTo(active + 1); }
      if (e.key === 'Home')       { e.preventDefault(); goTo(0); }
      if (e.key === 'End')        { e.preventDefault(); goTo(total - 1); }
    });

    /* ---------- Touch swipe ---------- */

    var startX = null, startY = null, tracking = false;

    stage.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      tracking = true;
    }, { passive: true });

    stage.addEventListener('touchmove', function (e) {
      if (!tracking || e.touches.length !== 1) return;
      var dx = e.touches[0].clientX - startX;
      var dy = e.touches[0].clientY - startY;
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 20) {
        tracking = false;
      }
    }, { passive: true });

    stage.addEventListener('touchend', function (e) {
      if (!tracking) return;
      var t  = e.changedTouches[0];
      var dx = t.clientX - startX;
      var dy = t.clientY - startY;
      tracking = false;
      if (Math.abs(dx) < 45) return;
      if (Math.abs(dx) < Math.abs(dy)) return;
      if (dx < 0) goTo(active + 1);
      else        goTo(active - 1);
    }, { passive: true });

    stage.addEventListener('touchcancel', function () {
      tracking = false;
    }, { passive: true });

    /* ---------- Autoplay (pauses on hover / focus / hidden tab) ---------- */

    if (!reduced) {
      var paused = false;
      var timer = setInterval(function () {
        if (!paused && !document.hidden) goTo(active + 1);
      }, AUTOPLAY);

      stage.addEventListener('mouseenter', function () { paused = true; });
      stage.addEventListener('mouseleave', function () { paused = false; });
      stage.addEventListener('focusin',    function () { paused = true; });
      stage.addEventListener('focusout',   function () { paused = false; });

      window.addEventListener('beforeunload', function () {
        clearInterval(timer);
      });
    }

    /* ---------- Go ---------- */

    apply();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
