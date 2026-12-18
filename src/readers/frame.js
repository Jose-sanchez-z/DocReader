// The sandbox allows access to text for search, but prohibits scripts, popups and top navigation.
export async function createFrame(host, kind) {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.title = kind === "docx" ? "Página de Word" : "Capítulo del libro";
  const loaded = new Promise((resolve) => (frame.onload = resolve));
  frame.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; img-src blob: data:; font-src 'self' data: blob:; script-src 'none'; base-uri 'none'; form-action 'none'"><link rel="stylesheet" href="/fonts/office.css"></head><body></body></html>`;
  host.replaceChildren(frame);
  await loaded;
  return frame;
}
export async function renderFrame(
  host,
  model,
  page,
  width,
  zoom,
  theme,
  paged,
  flow,
) {
  const frame = await createFrame(host, model.kind);
  const doc = frame.contentDocument;
  if (!doc) return;
  const style = doc.createElement("style");
  const word = model.kind === "docx";
  const css = await model.layout(page, doc, flow);
  if (!frame.isConnected) return;
  style.textContent =
    css +
    "\nhtml{overflow:hidden}::highlight(match){background:#f0ae56aa}::highlight(citations){background:#d2b75080}";
  if (!word) {
    style.textContent +=
      "html{font-size:" + 18 * zoom + "px;overflow-wrap:anywhere}";
    if (theme !== "Original") {
      const [bg, color] =
        theme === "Sepia"
          ? ["#f5e6cb", "#473422"]
          : theme === "Oscuro"
            ? ["#161c22", "#dedcd6"]
            : ["white", "#151515"];
      style.textContent +=
        "html,body,body *{background-color:" +
        bg +
        "!important;color:" +
        color +
        "!important}";
    }
  }
  doc.head.append(style);

  const natural = word
    ? Math.max(...Array.from(doc.body.children, (n) => n.offsetWidth))
    : width;
  const scale = word ? (width / natural) * zoom : 1;
  frame.style.width = natural + "px";
  frame.style.height = "1px";
  frame.style.zoom = scale;
  if (paged && !word) {
    const h = Math.max(180, host.parentElement.clientHeight - 56);
    doc.body.style.cssText +=
      ";box-sizing:border-box;height:" +
      h +
      "px;column-width:" +
      Math.max(80, width - 64) +
      "px;column-gap:48px;column-fill:auto;margin:24px";
    frame.style.height = h + 48 + "px";
  }
  await Promise.all([...doc.images].map((img) => img.decode().catch(() => {})));
  await doc.fonts.ready;
  if (!paged || word)
    frame.style.height = Math.ceil(doc.documentElement.scrollHeight + 1) + "px";
  return doc.body;
}
