import { createFrame } from "../frame";
import { renderAsync } from "docx-preview";
export async function open(buffer) {
  const body = document.createElement("div"),
    styles = document.createElement("div");
  await renderAsync(buffer, body, styles, {
    renderAltChunks: false,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
    ignoreLastRenderedPageBreak: false,
    breakPages: true,
    useBase64URL: true,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
  });
  const pages = await paginate(body, styles);
  if (!pages.length) throw Error("No se encontraron páginas de Word.");
  const outline = [];
  pages.forEach((p, page) => {
    const heads = p.querySelectorAll(
      'h1,h2,h3,p[class*="heading"],p[class*="titulo"]',
    );
    for (const el of heads) {
      el.id ||= "word-" + outline.length;
      outline.push({ page, anchor: el.id, label: el.textContent });
    }
  });
  if (!outline.length)
    pages.forEach((_, page) =>
      outline.push({ page, label: "Página " + (page + 1) }),
    );
  return {
    kind: "docx",
    count: pages.length,
    outline,
    text: (i) => pages[i].textContent,
    async layout(i, doc, flow) {
      for (const style of styles.children)
        doc.head.append(style.cloneNode(true));
      doc.body.className = "docx-wrapper";
      for (const page of flow ? pages : [pages[i]])
        doc.body.append(page.cloneNode(true));
      if (flow) doc.body.style.background = "#14181d";
      return "body.docx-wrapper{margin:0;padding:0;background:transparent;display:block}body.docx-wrapper>section.docx{margin:0 auto;box-shadow:none}body.docx-wrapper>section.docx+section.docx{margin-top:24px}";
    },
  };
}

// Word can omit cached page breaks. Measure complete blocks with the actual
// fonts and margins. Never split a table or discard an oversized paragraph.
async function paginate(body, styles) {
  const host = document.createElement("div");
  host.style.cssText =
    "position:fixed;left:-10000px;visibility:hidden;pointer-events:none";
  document.body.append(host);
  try {
    const frame = await createFrame(host, "docx");
    const doc = frame.contentDocument;
    for (const style of styles.children) doc.head.append(style.cloneNode(true));
    doc.body.className = "docx-wrapper";
    const sections = [...body.querySelectorAll("section.docx")];
    for (const section of sections) {
      section.style.width ||= "210mm";
      doc.body.append(section);
    }
    await Promise.all(
      [...doc.images].map((img) => img.decode().catch(() => {})),
    );
    doc.body.offsetHeight;
    await doc.fonts.ready;
    const pages = [];
    for (const section of sections) {
      const style = frame.contentWindow.getComputedStyle(section);
      const max = parseFloat(style.minHeight);
      const article = section.querySelector("article");
      if (
        !max ||
        !article ||
        section.offsetHeight <= max + 1 ||
        section.querySelectorAll("article").length > 1 ||
        section.querySelector("ol") ||
        article.style.columnCount > 1
      ) {
        pages.push(section);
        continue;
      }
      const available =
        max -
        parseFloat(style.paddingTop) -
        parseFloat(style.paddingBottom) -
        (section.querySelector("header")?.offsetHeight || 0) -
        (section.querySelector("footer")?.offsetHeight || 0);
      const blocks = [...article.children].map((el) => ({
        el,
        top: el.offsetTop,
        bottom: el.offsetTop + el.offsetHeight,
      }));
      const shell = section.cloneNode(false);
      const template = article.cloneNode(false);
      for (const node of section.children)
        shell.append(node === article ? template : node.cloneNode(true));
      let page = section,
        start = blocks[0]?.top;
      for (const { el, top, bottom } of blocks) {
        if (bottom - start > available && top > start) {
          pages.push(page);
          page = shell.cloneNode(true);
          start = top;
        }
        if (page !== section) page.querySelector("article").append(el);
      }
      pages.push(page);
    }
    return pages.map((page) => document.adoptNode(page));
  } finally {
    host.remove();
  }
}
