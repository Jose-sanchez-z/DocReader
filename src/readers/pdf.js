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
    async draw(i, host, width, zoom) {
      const page = await pdf.getPage(i + 1);
      const scale = (width / page.getViewport({ scale: 1 }).width) * zoom;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas"),
        layer = document.createElement("div");
      const ratio = Math.min(
        devicePixelRatio,
        2,
        Math.sqrt(12000000 / (viewport.width * viewport.height)),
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
      await new pdfjs.TextLayer({
        textContentSource: page.streamTextContent(),
        container: layer,
        viewport,
      }).render();
    },
  };
}
