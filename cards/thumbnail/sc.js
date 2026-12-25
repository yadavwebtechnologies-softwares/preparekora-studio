(() => {
  "use strict";

  /* ============ CONFIGURATION ============ */
  const W = "https://preparekora-studio.yadavsubba2003.workers.dev";
  const SESSION = "pk_studio_session";

  /* ============ DOM HELPERS ============ */
  const $ = (id) => document.getElementById(id);

  /* ============ ELEMENTS ============ */
  const poster = $("poster");
  const toast = $("toast");

  /* ============ STATE ============ */
  let saveTimer = null;
  let toastTimer = null;
  let importedFontFace = null;
  let importedFontName = "";
  let importedFontUrl = "";

  /* ============ DEFAULTS ============ */
  const defaults = {
    headingOne: "Missing",
    headingTwo: "Number",
    fontSize: 156,
    fontWeight: "800",
    letterSpacing: "-0.45",
    backgroundColor: "#f8f7f3",
    textColor: "#262321",
    highlightColor: "#a94e27",
    highlightTextColor: "#ffffff",
    accentColor: "#a94e27",
    outerBorderColor: "#202020",
    innerBorderColor: "#c9c1b5",
    circleColor: "#e6dfd3",
    dotColor: "#a94e27",
    safeGap: 48,
    outerBorderWidth: 4,
    outerRadius: 18,
    innerGap: 32,
    innerBorderWidth: 2,
    innerRadius: 12,
    contentSide: 108,
    contentVertical: 348,
    circleSize: 778,
    showCircle: true,
    showDots: true
  };

  const rangeOutputs = {
    fontSize: "fontSizeValue",
    safeGap: "safeGapValue",
    outerBorderWidth: "outerBorderWidthValue",
    outerRadius: "outerRadiusValue",
    innerGap: "innerGapValue",
    contentSide: "contentSideValue",
    contentVertical: "contentVerticalValue",
    circleSize: "circleSizeValue"
  };

  const pxToCqw = (value) => `${(Number(value) / 1080) * 100}cqw`;

  /* ============ AUTH ============ */
  function getToken() {
    return sessionStorage.getItem(SESSION);
  }

  /* ============ PERSISTENCE ============ */
  function collectState() {
    const state = {};
    Object.keys(defaults).forEach((id) => {
      const el = $(id);
      if (!el) return;
      state[id] = el.type === "checkbox" ? el.checked : el.value;
    });
    return state;
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const token = getToken();
      if (!token) return;
      try {
        await fetch(W + "/api/reel/data", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify(collectState())
        });
      } catch (e) {}
    }, 700);
  }

  async function bootstrap() {
    const token = getToken();
    if (!token) return;

    try {
      const r = await fetch(W + "/api/reel/data", {
        headers: { "Authorization": "Bearer " + token }
      });
      if (r.ok) {
        const d = await r.json();
        if (d.value && typeof d.value === "object") {
          Object.entries(d.value).forEach(([id, val]) => {
            const el = $(id);
            if (!el) return;
            if (el.type === "checkbox") el.checked = !!val;
            else el.value = val;
          });
        }
      }

      const fr = await fetch(W + "/api/reel/font", {
        headers: { "Authorization": "Bearer " + token }
      });
      if (fr.ok) {
        const fd = await fr.json();
        if (fd.value && fd.value.dataUrl && fd.value.family) {
          try {
            const style = document.createElement("style");
            style.dataset.importedFont = "true";
            style.textContent = `@font-face { font-family: "${fd.value.family}"; src: url("${fd.value.dataUrl}"); font-display: block; }`;
            document.head.appendChild(style);

            const face = new FontFace(fd.value.family, `url("${fd.value.dataUrl}")`);
            await face.load();
            document.fonts.add(face);

            importedFontFace = face;
            importedFontName = fd.value.family;
            importedFontUrl = fd.value.dataUrl;

            setVar("--font-family", `"${fd.value.family}", "Nunito", sans-serif`);
            if ($("fontStatus")) $("fontStatus").textContent = fd.value.name || "Imported font";
            if ($("resetFontBtn")) $("resetFontBtn").hidden = false;
          } catch (e) {}
        }
      }
    } catch (e) {}
  }

  /* ============ UI HELPERS ============ */
  function showToast(message, duration = 2600) {
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), duration);
  }

  function setVar(name, value) {
    poster.style.setProperty(name, value);
  }

  /* ============ RENDERING ============ */
  function fitTopicWords() {
    const box = poster.querySelector(".topic-box");
    if (!box) return;
    const available = box.clientWidth;
    if (!available) return;

    const canvas = fitTopicWords.canvas || (fitTopicWords.canvas = document.createElement("canvas"));
    const context = canvas.getContext("2d");

    [$("previewHeadingOne"), $("previewHeadingTwo")].forEach((line) => {
      line.style.fontSize = "";
      const content = line.textContent.trim();
      if (!content) return;

      const style = getComputedStyle(line);
      const baseSize = parseFloat(style.fontSize);
      const weight = style.fontWeight;
      const family = style.fontFamily;
      const letterSpacing = parseFloat(style.letterSpacing) || 0;
      const padding = parseFloat(style.paddingLeft || 0) + parseFloat(style.paddingRight || 0);
      const words = content.split(/\s+/).filter(Boolean);

      context.font = `${weight} ${baseSize}px ${family}`;
      const widestWord = Math.max(...words.map((word) => {
        return context.measureText(word).width + Math.max(0, word.length - 1) * letterSpacing;
      }));
      const maximumWordWidth = Math.max(24, available - padding - 8);

      if (widestWord > maximumWordWidth) {
        const fittedSize = baseSize * (maximumWordWidth / widestWord) * 0.98;
        line.style.fontSize = `${Math.max(12, fittedSize)}px`;
      }
    });
  }

  function updateText() {
    const first = $("headingOne").value.trim();
    const second = $("headingTwo").value.trim();
    $("previewHeadingOne").textContent = first;
    $("previewHeadingTwo").textContent = second;
    $("previewHeadingOne").hidden = !first;
    $("previewHeadingTwo").hidden = !second;
    requestAnimationFrame(fitTopicWords);
  }

  function updateFont() {
    setVar("--heading-size", pxToCqw($("fontSize").value));
    setVar("--font-weight", $("fontWeight").value);
    setVar("--letter-spacing", pxToCqw($("letterSpacing").value));
    $("fontSizeValue").textContent = `${$("fontSize").value} px`;
    requestAnimationFrame(fitTopicWords);
  }

  function updateColours() {
    const mappings = {
      backgroundColor: "--poster-background",
      textColor: "--text-color",
      highlightColor: "--highlight-color",
      highlightTextColor: "--highlight-text",
      accentColor: "--accent-color",
      outerBorderColor: "--outer-color",
      innerBorderColor: "--inner-color",
      circleColor: "--circle-color",
      dotColor: "--dot-color"
    };

    Object.entries(mappings).forEach(([id, variable]) => {
      const value = $(id).value;
      setVar(variable, value);
      const code = $(id).parentElement.querySelector("code");
      if (code) code.textContent = value.toUpperCase();
    });

    poster.style.backgroundColor = $("backgroundColor").value;
  }

  function updateFrame() {
    const safeGap = Number($("safeGap").value);
    const innerGap = Number($("innerGap").value);

    setVar("--safe-gap", pxToCqw(safeGap));
    setVar("--outer-width", pxToCqw($("outerBorderWidth").value));
    setVar("--outer-radius", pxToCqw($("outerRadius").value));
    setVar("--inner-gap", pxToCqw(innerGap));
    setVar("--inner-width", pxToCqw($("innerBorderWidth").value));
    setVar("--inner-radius", pxToCqw($("innerRadius").value));

    ["safeGap", "outerBorderWidth", "outerRadius", "innerGap"].forEach((id) => {
      const output = $(rangeOutputs[id]);
      if (output) output.textContent = `${$(id).value} px`;
    });
  }

  function updateSpacing() {
    setVar("--content-x", pxToCqw($("contentSide").value));
    setVar("--content-y", pxToCqw($("contentVertical").value));
    $("contentSideValue").textContent = `${$("contentSide").value} px`;
    $("contentVerticalValue").textContent = `${$("contentVertical").value} px`;
  }

  function updateDecorations() {
    const size = Number($("circleSize").value);
    setVar("--circle-size", pxToCqw(size));
    setVar("--circle-line", pxToCqw(1));
    setVar("--dot-size", pxToCqw(24));
    setVar("--top-line-height", pxToCqw(16));
    setVar("--detail-line", pxToCqw(1));
    setVar("--detail-dot", pxToCqw(20));
    setVar("--circle-display", $("showCircle").checked ? "block" : "none");
    setVar("--dot-display", $("showDots").checked ? "block" : "none");
    $("circleSizeValue").textContent = `${size} px`;
  }

  function updateAll() {
    updateText();
    updateFont();
    updateColours();
    updateFrame();
    updateSpacing();
    updateDecorations();
  }

  function setPreviewMode(mode) {
    const gridMode = mode === "grid";
    const wrap = $("previewWrap");
    wrap.classList.toggle("grid-mode", gridMode);
    wrap.style.aspectRatio = gridMode ? "3 / 4" : "9 / 16";

    const wrapWidth = wrap.getBoundingClientRect().width;
    if (wrapWidth) wrap.style.height = `${wrapWidth * (gridMode ? 4 / 3 : 16 / 9)}px`;

    $("reelModeBtn").classList.toggle("active", !gridMode);
    $("gridModeBtn").classList.toggle("active", gridMode);
    $("reelModeBtn").setAttribute("aria-pressed", String(!gridMode));
    $("gridModeBtn").setAttribute("aria-pressed", String(gridMode));

    $("previewCaption").textContent = gridMode
      ? "Profile grid crop · centred 3:4 preview"
      : "Full 9:16 Reel cover · 1080 × 1920";
  }

  /* ============ FONT IMPORT ============ */
  async function importFont(file) {
    if (!file) return;

    if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) {
      showToast("Choose a TTF, OTF, WOFF or WOFF2 font file.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast("Please choose a font file smaller than 15 MB.");
      return;
    }

    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read the font file."));
        reader.readAsDataURL(file);
      });

      const nextName = `ImportedFont_${Date.now()}`;
      const format = /\.woff2$/i.test(file.name)
        ? "woff2"
        : /\.woff$/i.test(file.name)
          ? "woff"
          : /\.otf$/i.test(file.name)
            ? "opentype"
            : "truetype";

      if (importedFontFace) document.fonts.delete(importedFontFace);
      document.querySelectorAll("style[data-imported-font]").forEach((node) => node.remove());

      const style = document.createElement("style");
      style.dataset.importedFont = "true";
      style.textContent = `@font-face { font-family: "${nextName}"; src: url("${dataUrl}") format("${format}"); font-style: normal; font-weight: 100 900; font-display: block; }`;
      document.head.appendChild(style);

      const face = new FontFace(nextName, `url("${dataUrl}")`);
      await face.load();
      document.fonts.add(face);

      importedFontFace = face;
      importedFontName = nextName;
      importedFontUrl = dataUrl;

      setVar("--font-family", `"${nextName}", "Nunito", sans-serif`);
      $("fontStatus").textContent = file.name;
      $("resetFontBtn").hidden = false;

      await document.fonts.ready;
      requestAnimationFrame(fitTopicWords);
      showToast("Custom font loaded into the thumbnail.");

      const token = getToken();
      if (token) {
        fetch(W + "/api/reel/font", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token
          },
          body: JSON.stringify({
            family: nextName,
            name: file.name,
            dataUrl: dataUrl
          })
        }).catch(() => {});
      }
    } catch (error) {
      console.error(error);
      showToast("This font could not be loaded. Try another font file.", 3400);
    }
  }

  function resetFont() {
    if (importedFontFace) document.fonts.delete(importedFontFace);
    document.querySelectorAll("style[data-imported-font]").forEach((node) => node.remove());
    importedFontFace = null;
    importedFontName = "";
    importedFontUrl = "";

    setVar("--font-family", '"Nunito", sans-serif');
    $("fontStatus").textContent = "TTF, OTF, WOFF or WOFF2";
    $("fontFile").value = "";
    $("resetFontBtn").hidden = true;
    showToast("Nunito font restored.");

    const token = getToken();
    if (token) {
      fetch(W + "/api/reel/font", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify(null)
      }).catch(() => {});
    }
  }

  /* ============ DESIGN RESET ============ */
  function resetDesign() {
    Object.entries(defaults).forEach(([id, value]) => {
      const element = $(id);
      if (!element) return;
      if (element.type === "checkbox") element.checked = value;
      else element.value = value;
    });
    resetFont();
    updateAll();
    showToast("Default thumbnail design restored.");
  }

  /* ============ EXPORT ============ */
  function slugify(value) {
    return String(value || "topic")
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase() || "topic";
  }

  async function runExport() {
    const exportButton = $("exportBtn");
    const topButton = $("topExportBtn");
    const originalLabel = exportButton.innerHTML;

    exportButton.disabled = true;
    topButton.disabled = true;
    exportButton.textContent = "Preparing PNG…";
    topButton.textContent = "Preparing…";

    try {
      if (!window.ThumbnailExporter) throw new Error("PNG export module did not load.");

      const width = Number($("exportSize").value);
      const filename = `PrepareKora-${slugify($("headingOne").value)}-${slugify($("headingTwo").value)}.png`;

      await document.fonts.ready;
      await window.ThumbnailExporter.exportPNG(poster, { width, filename });

      if (window.PKHistory) {
        window.PKHistory.save({
          app: "reel",
          type: "reel",
          nativeId: null,
          metadata: {
            headingOne: $("headingOne").value.trim(),
            headingTwo: $("headingTwo").value.trim(),
            exportWidth: width,
            exportHeight: Math.round(width * 16 / 9),
            fontSize: Number($("fontSize").value) || 0
          }
        });
      }

      showToast(`PNG exported at ${width} × ${Math.round(width * 16 / 9)} px.`);
    } catch (error) {
      console.error(error);
      showToast(error.message || "PNG export failed. Please try again.", 3800);
    } finally {
      exportButton.disabled = false;
      topButton.disabled = false;
      exportButton.innerHTML = originalLabel;
      topButton.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.8v9.1m0 0 3.6-3.6M10 11.9 6.4 8.3M3.5 13.2v3.1h13v-3.1"/></svg>Export PNG';
    }
  }

  /* ============ INIT ============ */
  function bindControls() {
    ["headingOne", "headingTwo"].forEach((id) => $(id).addEventListener("input", updateText));
    ["fontSize", "fontWeight", "letterSpacing"].forEach((id) => $(id).addEventListener("input", updateFont));
    ["backgroundColor", "textColor", "highlightColor", "highlightTextColor", "accentColor", "outerBorderColor", "innerBorderColor", "circleColor", "dotColor"].forEach((id) => $(id).addEventListener("input", updateColours));
    ["safeGap", "outerBorderWidth", "outerRadius", "innerGap", "innerBorderWidth", "innerRadius"].forEach((id) => $(id).addEventListener("input", updateFrame));
    ["contentSide", "contentVertical"].forEach((id) => $(id).addEventListener("input", updateSpacing));
    ["circleSize", "showCircle", "showDots"].forEach((id) => $(id).addEventListener("input", updateDecorations));

    $("fontFile").addEventListener("change", (event) => importFont(event.target.files?.[0]));
    $("resetFontBtn").addEventListener("click", resetFont);
    $("resetAllBtn").addEventListener("click", resetDesign);
    $("exportBtn").addEventListener("click", runExport);
    $("topExportBtn").addEventListener("click", runExport);
    $("reelModeBtn").addEventListener("click", () => setPreviewMode("reel"));
    $("gridModeBtn").addEventListener("click", () => setPreviewMode("grid"));

    // Auto-save any state change
    const watched = Object.keys(defaults).map(id => $(id)).filter(Boolean);
    watched.forEach(el => {
      el.addEventListener("input", scheduleSave);
      el.addEventListener("change", scheduleSave);
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    await bootstrap();
    bindControls();
    updateAll();
    setPreviewMode("reel");

    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(() => {
        fitTopicWords();
        const wrap = $("previewWrap");
        const isGrid = wrap.classList.contains("grid-mode");
        const wrapWidth = wrap.getBoundingClientRect().width;
        if (wrapWidth) wrap.style.height = `${wrapWidth * (isGrid ? 4 / 3 : 16 / 9)}px`;
      });
      observer.observe(poster);
      observer.observe($("previewWrap"));
    }
  });
})();
