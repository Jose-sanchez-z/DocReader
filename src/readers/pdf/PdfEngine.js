import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
pdfjs.GlobalWorkerOptions.workerSrc = worker;
export async function open(buffer) {
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    cMapUrl: import.meta.env.DEV
      ? "/node_modules/pdfjs-dist/cmaps/"
      : "/pdf/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: import.meta.env.DEV
      ? "/node_modules/pdfjs-dist/standard_fonts/"
      : "/pdf/standard_fonts/",
    isEvalSupported: false,
  }).promise;
  const outline = [];
  async function visit(items) {
    for (const item of items || []) {
      const dest =
        typeof item.dest === "string"
          ? await pdf.getDestination(item.dest)
          : item.dest;
      if (dest)
        outline.push({
          label: item.title,
          page: Number.isInteger(dest[0])
            ? dest[0]
            : await pdf.getPageIndex(dest[0]),
        });
      await visit(item.items);
    }
  }
  await visit(await pdf.getOutline());
  return {
    kind: "pdf",
    count: pdf.numPages,
    outline,
    dispose: () => pdf.destroy(),
    async text(i) {
      const page = await pdf.getPage(i + 1);
      return (await page.getTextContent()).items.map((x) => x.str).join("");
    },
    async draw(i, host, width, zoom, crop = false, thumbnail = false) {
      const page = await pdf.getPage(i + 1);
      const full = page.getViewport({ scale: 1 });
      const rect = crop
        ? await bounds(page, full)
        : [0, 0, full.width, full.height];
      const scale = (width / rect[2]) * zoom;
      const viewport = page.getViewport({
        scale,
        offsetX: -rect[0] * scale,
        offsetY: -rect[1] * scale,
      });
      viewport.width = rect[2] * scale;
      viewport.height = rect[3] * scale;
      const canvas = document.createElement("canvas"),
        layer = document.createElement("div");
      const ratio = Math.min(
        devicePixelRatio,
        thumbnail ? 1 : 2,
        Math.sqrt(8000000 / (viewport.width * viewport.height)),
        8192 / Math.max(viewport.width, viewport.height),
      );
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      Object.assign(host.style, {
        width: viewport.width + "px",
        height: viewport.height + "px",
      });
      host.style.setProperty("--scale-factor", String(scale));
      layer.className = "textLayer";
      host.replaceChildren(canvas, layer);
      await page.render({
        canvasContext: canvas.getContext("2d"),
        viewport,
        transform: [ratio, 0, 0, ratio, 0, 0],
      }).promise;
      if (thumbnail) return;
      await new pdfjs.TextLayer({
        textContentSource: page.streamTextContent(),
        container: layer,
        viewport,
      }).render();
    },
  };
}

const cropCache = new WeakMap();
async function bounds(page, full) {
  if (cropCache.has(page)) return cropCache.get(page);
  const scale = 360 / Math.max(full.width, full.height),
    viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  const w = (canvas.width = Math.ceil(viewport.width)),
    h = (canvas.height = Math.ceil(viewport.height));
  const ctx = canvas.getContext("2d");
  await page.render({ canvasContext: ctx, viewport }).promise;
  const pixels = ctx.getImageData(0, 0, w, h).data;
  let l = w,
    t = h,
    r = 0,
    b = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) < 238) {
        l = Math.min(x, l);
        t = Math.min(y, t);
        r = Math.max(x, r);
        b = Math.max(y, b);
      }
    }
  l = Math.max(0, l - 5);
  t = Math.max(0, t - 5);
  const box =
    r - l < 10 || b - t < 10
      ? [0, 0, full.width, full.height]
      : [l, t, Math.min(w, r + 6) - l, Math.min(h, b + 6) - t].map(
          (n) => n / scale,
        );
  cropCache.set(page, box);
  return box;
}
