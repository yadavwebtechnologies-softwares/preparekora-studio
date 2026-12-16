(() => {
  "use strict";

  function nextPaint() {
    return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }

  async function exportPNG(element, options = {}) {
    if (typeof window.html2canvas !== "function") {
      throw new Error("PNG export library did not load. Check your internet connection and reload the page.");
    }
    if (!element) throw new Error("The thumbnail canvas could not be found.");

    const width = Math.max(1080, Number(options.width) || 2160);
    const height = Math.round(width * 16 / 9);

    await document.fonts.ready;
    await nextPaint();

    const elementWidth = element.getBoundingClientRect().width;
    if (!elementWidth) throw new Error("The thumbnail preview is not visible.");

    const canvas = await window.html2canvas(element, {
      scale: width / elementWidth,
      width: elementWidth,
      height: elementWidth * 16 / 9,
      backgroundColor: getComputedStyle(element).backgroundColor || "#f8f7f3",
      useCORS: true,
      allowTaint: false,
      logging: false,
      imageTimeout: 15000,
      scrollX: 0,
      scrollY: 0,
      windowWidth: Math.max(document.documentElement.clientWidth, elementWidth),
      onclone: async (clonedDocument) => {
        await clonedDocument.fonts.ready;
      }
    });

    if (canvas.width !== width || canvas.height !== height) {
      const corrected = document.createElement("canvas");
      corrected.width = width;
      corrected.height = height;
      const context = corrected.getContext("2d", { alpha: false });
      if (!context) throw new Error("Could not create the export canvas.");
      context.fillStyle = getComputedStyle(element).backgroundColor || "#f8f7f3";
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(canvas, 0, 0, width, height);
      await downloadCanvas(corrected, options.filename || "PrepareKora-Thumbnail.png");
      return;
    }

    await downloadCanvas(canvas, options.filename || "PrepareKora-Thumbnail.png");
  }

  function downloadCanvas(canvas, filename) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("PNG creation failed. Try exporting at a lower resolution."));
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 2000);
        resolve();
      }, "image/png");
    });
  }

  window.ThumbnailExporter = { exportPNG };
})();
