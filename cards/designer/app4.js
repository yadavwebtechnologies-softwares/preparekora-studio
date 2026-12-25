/* =====================================================
   THUMBNAIL DESIGNER.DEV
   Rebuild v2 — PNG only, Assamese auto, base64 font
===================================================== */

"use strict";

(() => {

    const W = "https://preparekora-studio.yadavsubba2003.workers.dev";
    const SESSION = "pk_studio_session";
    let saveTimer = null;

    function getToken(){ return sessionStorage.getItem(SESSION); }

    function scheduleSave(){
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        const token = getToken();
        if (!token) return;
        try {
          await fetch(W + "/api/post/data", {
            method: "PUT",
            headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
            body: JSON.stringify({
              designCode: codeInput ? codeInput.value : "",
              aspectRatio: aspectRatio ? aspectRatio.value : "1:1",
              exportFormat: exportFormat ? exportFormat.value : "png"
            })
          });
        } catch (e) {}
      }, 700);
    }

    async function bootstrap(){
      const token = getToken();
      if (!token) return;
      try {
        const r = await fetch(W + "/api/post/data", { headers: { "Authorization": "Bearer " + token } });
        if (!r.ok) return;
        const d = await r.json();
        if (d.value && typeof d.value === "object") {
          if (d.value.designCode && codeInput) codeInput.value = d.value.designCode;
          if (d.value.aspectRatio && aspectRatio) aspectRatio.value = d.value.aspectRatio;
          if (d.value.exportFormat && exportFormat) exportFormat.value = d.value.exportFormat;
          updateDimensions();
        }
      } catch (e) {}
    }

    /* ================================================
       ELEMENTS
    ================================================ */

    const codeInput       = document.getElementById("designCode");
    const codeFile        = document.getElementById("codeFile");
    const runButton       = document.getElementById("runDesign");
    const clearButton     = document.getElementById("clearCode");
    const exportButton    = document.getElementById("exportDesign");
    const aspectRatio     = document.getElementById("aspectRatio");
    const exportFormat    = document.getElementById("exportFormat");
    const iframe          = document.getElementById("designPreview");
    const canvasWrapper   = document.getElementById("canvasWrapper");
    const previewWorkspace = document.querySelector(".preview-workspace");
    const codeStatus      = document.getElementById("codeStatus");
    const previewStatus   = document.getElementById("previewStatus");
    const previewRatio    = document.getElementById("previewRatio");
    const previewResolution = document.getElementById("previewResolution");
    const headerStatus    = document.getElementById("headerStatus");
    const fontStatus      = document.getElementById("fontStatus");


    /* ================================================
       RATIOS — base = display, width×height = export
    ================================================ */

    const RATIOS = {
        "1:1":  { width: 2160, height: 2160, baseWidth: 1080, baseHeight: 1080 },
        "16:9": { width: 2160, height: 1215, baseWidth: 1080, baseHeight: 607.5 },
        "9:16": { width: 1215, height: 2160, baseWidth: 607.5, baseHeight: 1080 },
        "4:3":  { width: 2160, height: 1620, baseWidth: 1080, baseHeight: 810 },
        "4:5":  { width: 1728, height: 2160, baseWidth: 864,   baseHeight: 1080 }
    };


    /* ================================================
       STATE
    ================================================ */

    let lastRenderedCode = "";
    let isRendering = false;
    let isExporting = false;
    let resizeObserver = null;
    let FONT_DATA_URI = null;

    const FONT_URL = new URL("../workspace/fonts/Jyotirupa.ttf", window.location.href).href;
    const ASSAMESE_RE = /[\u0980-\u09FF]/;


    /* ================================================
       HELPERS
    ================================================ */

    function hasAssamese(text) {
        return ASSAMESE_RE.test(text || "");
    }

    function setCodeStatus(m) { codeStatus.textContent = m; }
    function setPreviewStatus(m) { previewStatus.textContent = m; }
    function setHeaderStatus(m) { headerStatus.textContent = m; }

    function setButtonState(btn, disabled, text) {
        btn.disabled = disabled;
        if (text !== undefined) btn.textContent = text;
        btn.style.opacity = disabled ? "0.65" : "1";
        btn.style.cursor = disabled ? "not-allowed" : "pointer";
    }

    function getRatioConfig() {
        return RATIOS[aspectRatio.value] || RATIOS["1:1"];
    }

    /* Smooth fade helper */
    function fade(el, from, to, duration) {
        return new Promise(resolve => {
            el.style.transition = `opacity ${duration}ms ease`;
            el.style.opacity = from;
            requestAnimationFrame(() => {
                el.style.opacity = to;
                setTimeout(() => { el.style.transition = ""; resolve(); }, duration);
            });
        });
    }


    /* ================================================
       FONT PRELOAD — fetch once as Base64 for exports
    ================================================ */

    async function preloadFontData() {
        try {
            const res = await fetch(FONT_URL);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const blob = await res.blob();
            if (blob.size < 1024) throw new Error(`File too small (${blob.size} B) — corrupt?`);

            FONT_DATA_URI = await new Promise((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(r.result);
                r.onerror = () => reject(new Error("FileReader failed"));
                r.readAsDataURL(blob);
            });

            if (fontStatus) fontStatus.textContent = `Font: Jyotirupa (${(blob.size/1024).toFixed(0)} KB)`;
            console.log(`[font] preloaded OK — ${blob.size} bytes`);
        } catch (err) {
            console.error("[font] preload failed:", err);
            FONT_DATA_URI = null;
            if (fontStatus) fontStatus.textContent = "Font: ⚠ NOT LOADED";
            alert(
                "Jyotirupa font could not be loaded.\n\n" +
                "Expected at: " + FONT_URL + "\n" +
                "Reason: " + err.message + "\n\n" +
                "Fix the font file, then refresh."
            );
        }
    }


    /* ================================================
       DIMENSIONS + GEOMETRY
    ================================================ */

    function updateDimensions() {
        const config = getRatioConfig();
        const dim = `${config.width} × ${config.height}`;
        previewRatio.textContent = aspectRatio.value;
        previewResolution.textContent = dim;
        canvasWrapper.style.aspectRatio = `${config.width} / ${config.height}`;
        updatePreviewGeometry();
    }

    function updatePreviewGeometry() {
        const config = getRatioConfig();
        const availW = Math.max(100, previewWorkspace.clientWidth - 30);
        const availH = Math.max(180, Math.min(window.innerHeight * 0.72, 780));
        const scale = Math.min(availW / config.baseWidth, availH / config.baseHeight);

        canvasWrapper.style.width  = `${config.baseWidth  * scale}px`;
        canvasWrapper.style.height = `${config.baseHeight * scale}px`;

        iframe.style.position = "absolute";
        iframe.style.top = "0";
        iframe.style.left = "0";
        iframe.style.width  = `${config.baseWidth}px`;
        iframe.style.height = `${config.baseHeight}px`;
        iframe.style.transformOrigin = "top left";
        iframe.style.transform = `scale(${scale})`;
    }


    /* ================================================
       LIB LOADER (html2canvas only)
    ================================================ */

    function loadHtmlToImage() {
        return new Promise((resolve, reject) => {
            if (window.htmlToImage) return resolve(window.htmlToImage);

            const existing = document.querySelector('script[data-library="html-to-image"]');
            if (existing) {
                existing.addEventListener("load", () => {
                    window.htmlToImage ? resolve(window.htmlToImage)
                                       : reject(new Error("html-to-image init failed"));
                }, { once: true });
                existing.addEventListener("error", () => reject(new Error("html-to-image load failed")), { once: true });
                return;
            }

            const s = document.createElement("script");
            s.src = "https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js";
            s.async = true;
            s.crossOrigin = "anonymous";
            s.dataset.library = "html-to-image";
            s.onload = () => window.htmlToImage
                ? resolve(window.htmlToImage)
                : reject(new Error("html-to-image init failed"));
            s.onerror = () => reject(new Error("Unable to load html-to-image."));
            document.head.appendChild(s);
        });
    }


    /* ================================================
       PREPARE HTML — font injected, weight 600 forced
    ================================================ */

    function prepareHTML(source) {
        let html = source.trim();
        if (!html) throw new Error("Please enter or import HTML design code.");

        if (!/<html[\s>]/i.test(html)) {
            html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"></head><body>${html}</body></html>`;
        }

        const assamese = hasAssamese(source);
        const fontSrc = FONT_DATA_URI || FONT_URL;

        const fontStyle = `
            <style id="thumbnail-designer-font">
                @font-face {
                    font-family: "Jyotirupa";
                    src: url("${fontSrc}") format("truetype");
                    font-display: block;
                }
                ${assamese ? `
                body, body *, body *, body *::before, body *::after {
                    font-family: "Jyotirupa", "Noto Sans Assamese", sans-serif !important;
                }
                ` : ""}
                body, body * {
                    font-weight: 600 !important;
                }
                html, body {
                    width: 100% !important;
                    height: 100% !important;
                    min-width: 0 !important;
                    min-height: 0 !important;
                    margin: 0 !important;
                    overflow: hidden !important;
                }
            </style>
        `;

        const baseTag = `<base href="${new URL("./", window.location.href).href}">`;
        const viewportTag = `<meta name="viewport" content="width=device-width, initial-scale=1.0">`;

        if (!/<head[\s>]/i.test(html)) {
            html = html.replace(/<html([^>]*)>/i, `<html$1><head>${viewportTag}</head>`);
        }
        if (!/<base[\s>]/i.test(html)) {
            html = html.replace(/<head([^>]*)>/i, `<head$1>${baseTag}`);
        }
        if (!/<meta[^>]+name=["']viewport["']/i.test(html)) {
            html = html.replace(/<head([^>]*)>/i, `<head$1>${viewportTag}`);
        }
        html = html.replace(/<\/head>/i, `${fontStyle}</head>`);

        return html;
    }


    /* ================================================
       WAITERS
    ================================================ */

    function waitForIframe() {
        return new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error("Preview load timed out.")), 20000);
            iframe.onload = () => { clearTimeout(t); resolve(); };
            iframe.onerror = () => { clearTimeout(t); reject(new Error("Preview failed to load.")); };
        });
    }

    async function waitForImages(doc) {
        const images = Array.from(doc.images);
        await Promise.all(images.map(async img => {
            if (!img.complete) {
                await new Promise(res => {
                    const t = setTimeout(res, 12000);
                    img.addEventListener("load",  () => { clearTimeout(t); res(); }, { once: true });
                    img.addEventListener("error", () => { clearTimeout(t); res(); }, { once: true });
                });
            }
            if (img.complete && img.naturalWidth > 0 && img.decode) {
                try { await img.decode(); } catch (_) {}
            }
        }));
    }

    async function waitForFonts(doc, needsJyotirupa) {
        if (!doc.fonts) return;
        try {
            if (needsJyotirupa) {
                await doc.fonts.load('16px "Jyotirupa"');
            }
            await doc.fonts.ready;
            if (needsJyotirupa && !doc.fonts.check('16px "Jyotirupa"')) {
                throw new Error("Jyotirupa unavailable in render context.");
            }
        } catch (e) {
            console.warn("Font wait warning:", e);
            if (needsJyotirupa) throw e;
        }
    }

    async function waitForPaint() {
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    }


    /* ================================================
       RENDER
    ================================================ */

    async function renderDesign() {
        if (isRendering) return;

        const source = codeInput.value.trim();
        if (!source) {
            alert("Please enter or import your design code first.");
            return;
        }

        isRendering = true;
        setButtonState(runButton, true, "Rendering...");
        setPreviewStatus("Rendering");
        setHeaderStatus("Rendering…");
        setCodeStatus("Processing…");

        canvasWrapper.style.opacity = "0.4";

        try {
            const preparedHTML = prepareHTML(source);
            const loaded = waitForIframe();
            iframe.srcdoc = preparedHTML;
            await loaded;

            const doc = iframe.contentDocument;
            if (!doc) throw new Error("Unable to access preview.");

            const assamese = hasAssamese(source);
            await Promise.all([waitForFonts(doc, assamese), waitForImages(doc)]);
            await waitForPaint();

            lastRenderedCode = source;

            setPreviewStatus("Ready");
            setHeaderStatus("Ready");
            setCodeStatus(assamese ? "Design loaded — Jyotirupa applied" : "Design loaded");

            await fade(canvasWrapper, 0.4, 1, 220);

        } catch (err) {
            console.error("Render error:", err);
            setPreviewStatus("Error");
            setHeaderStatus("Error");
            setCodeStatus("Rendering failed");
            alert(err.message || "Unable to render design.");
            await fade(canvasWrapper, 0.4, 1, 220);
        } finally {
            isRendering = false;
            setButtonState(runButton, false, "Run Design");
            updatePreviewGeometry();
        }
    }

    async function ensureRendered() {
        if (!codeInput.value.trim()) throw new Error("Please enter your design code first.");
        if (lastRenderedCode !== codeInput.value.trim() || !iframe.contentDocument) {
            await renderDesign();
        }
        if (!iframe.contentDocument || lastRenderedCode !== codeInput.value.trim()) {
            throw new Error("Preview is not ready. Run the design again.");
        }
    }


    /* ================================================
       CANVAS CAPTURE — no `source` bug, letterRendering ON
    ================================================ */

    async function generateCanvas() {
        await ensureRendered();

        const config = getRatioConfig();
        const doc = iframe.contentDocument;
        const sourceText = codeInput.value.trim();
        const assamese = hasAssamese(sourceText);

        await waitForFonts(doc, assamese);
        await waitForImages(doc);
        await waitForPaint();

        const htmlToImage = await loadHtmlToImage();

        // html-to-image captures via SVG <foreignObject> → uses browser's
        // native text rendering pipeline → Jyotirupa applies correctly
        // for Assamese conjuncts (which canvas 2D cannot handle reliably).
        const originalCanvas = await htmlToImage.toCanvas(doc.documentElement, {
            width: config.baseWidth,
            height: config.baseHeight,
            pixelRatio: config.width / config.baseWidth,
            backgroundColor: null,
            cacheBust: false,
            skipFonts: false,
            fontEmbedCSS: "",
            preferredFontFormat: "truetype"
        });

        const finalCanvas = document.createElement("canvas");
        finalCanvas.width  = config.width;
        finalCanvas.height = config.height;

        const ctx = finalCanvas.getContext("2d", { alpha: true });
        if (!ctx) throw new Error("Unable to create export canvas.");

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(originalCanvas, 0, 0, config.width, config.height);

        originalCanvas.width = 1;
        originalCanvas.height = 1;

        return finalCanvas;
    }


    /* ================================================
       FILE HELPERS
    ================================================ */

    function getFileName(ext) {
        let title = "thumbnail";
        try { title = iframe.contentDocument?.title?.trim() || "thumbnail"; } catch (_) {}
        title = title.replace(/[<>:"/\\|?*\x00-\x1F]/g, "").replace(/\s+/g, "-").slice(0, 70) || "thumbnail";
        return `${title}_${aspectRatio.value.replace(":", "x")}.${ext}`;
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
    }

    function canvasToBlob(canvas, mime, quality) {
        return new Promise((resolve, reject) => {
            canvas.toBlob(b => b ? resolve(b) : reject(new Error("Image encode failed.")), mime, quality);
        });
    }


    /* ================================================
       IMAGE EXPORT — highest quality
    ================================================ */

    async function exportImage(canvas, format) {
        let mime, ext, quality;

        switch (format) {
            case "jpg":  mime = "image/jpeg"; ext = "jpg"; quality = 1.0;  break;
            case "webp": mime = "image/webp"; ext = "webp"; quality = 1.0; break;
            default:     mime = "image/png";  ext = "png"; quality = undefined;
        }

        if (format === "jpg") {
            const wc = document.createElement("canvas");
            wc.width = canvas.width;
            wc.height = canvas.height;
            const c = wc.getContext("2d");
            c.fillStyle = "#ffffff";
            c.fillRect(0, 0, wc.width, wc.height);
            c.drawImage(canvas, 0, 0);
            canvas = wc;
        }

        const blob = await canvasToBlob(canvas, mime, quality);

        const realExt =
            (format === "webp" && blob.type !== "image/webp") ? "png" : ext;

        downloadBlob(blob, getFileName(realExt));
    }

    async function exportDesign() {
        if (isExporting || isRendering) return;

        isExporting = true;
        setButtonState(exportButton, true, "Preparing…");
        setPreviewStatus("Exporting");
        setHeaderStatus("Exporting…");

        let canvas = null;

        try {
      canvas = await generateCanvas();
      await exportImage(canvas, exportFormat.value);
      setPreviewStatus("Saved");
      setHeaderStatus("Saved");
      if(window.PKHistory){
        var cfg = getRatioConfig();
        window.PKHistory.save({
          app: 'post',
          type: 'post',
          nativeId: null,
          metadata: {
            title: (function(){ try { return iframe.contentDocument && iframe.contentDocument.title; } catch(_){ return ''; } })() || '',
            aspectRatio: aspectRatio.value,
            exportFormat: exportFormat.value,
            exportWidth: cfg.width,
            exportHeight: cfg.height
          }
        });
      }
        } catch (err) {
            console.error("Export error:", err);
            setPreviewStatus("Export failed");
            setHeaderStatus("Export failed");
            alert(err.message || "Unable to export design.");
        } finally {
            if (canvas) { canvas.width = 1; canvas.height = 1; }
            isExporting = false;
            setButtonState(exportButton, false, "Save Image");
        }
    }


    /* ================================================
       EVENTS
    ================================================ */

    codeFile.addEventListener("change", async event => {
        const file = event.target.files?.[0];
        if (!file) return;

        const ext = file.name.split(".").pop().toLowerCase();
        if (!["html", "htm", "txt"].includes(ext)) {
            alert("Select a valid HTML or TXT file.");
            codeFile.value = "";
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
            alert("Maximum file size is 2 MB.");
            codeFile.value = "";
            return;
        }

        try {
            const src = await file.text();
            codeInput.value = src;
            lastRenderedCode = "";
            setCodeStatus(`Imported: ${file.name}`);
            setPreviewStatus("Ready to run");
        } catch (_) {
            alert("Unable to read selected file.");
        }
        codeFile.value = "";
    });

    clearButton.addEventListener("click", () => {
        if (!confirm("Clear the current design code?")) return;
        codeInput.value = "";
        lastRenderedCode = "";
        iframe.srcdoc = "";
        setCodeStatus("Empty");
        setPreviewStatus("Waiting");
        setHeaderStatus("Ready");
    });

    runButton.addEventListener("click", renderDesign);
    exportButton.addEventListener("click", exportDesign);

    aspectRatio.addEventListener("change", async () => {
        updateDimensions();
        scheduleSave();
        if (codeInput.value.trim()) await renderDesign();
    });

    exportFormat.addEventListener("change", () => scheduleSave());
    codeInput.addEventListener("input", () => {
        if (lastRenderedCode && codeInput.value.trim() !== lastRenderedCode) {
            setCodeStatus("Unsaved changes");
        } else if (!codeInput.value.trim()) {
            setCodeStatus("Empty");
        }
        scheduleSave();
    });

    codeInput.addEventListener("input", () => {
        if (lastRenderedCode && codeInput.value.trim() !== lastRenderedCode) {
            setCodeStatus("Unsaved changes");
        } else if (!codeInput.value.trim()) {
            setCodeStatus("Empty");
        }
        scheduleSave();
    });

    exportFormat.addEventListener("change", () => scheduleSave());

    if ("ResizeObserver" in window) {
        resizeObserver = new ResizeObserver(updatePreviewGeometry);
        resizeObserver.observe(previewWorkspace);
    } else {
        window.addEventListener("resize", updatePreviewGeometry);
    }


    /* ================================================
       INIT
    ================================================ */

    async function initialize() {
        setPreviewStatus("Loading font…");
        setHeaderStatus("Loading font…");
        setCodeStatus("Loading font…");

        await bootstrap();
        await preloadFontData();

        updateDimensions();

        setPreviewStatus(FONT_DATA_URI ? "Ready" : "Font missing");
        setHeaderStatus(FONT_DATA_URI ? "Ready" : "Font missing");
        setCodeStatus(FONT_DATA_URI ? "Empty" : "⚠ Font not loaded");

        updatePreviewGeometry();
    }

    initialize();

})();
