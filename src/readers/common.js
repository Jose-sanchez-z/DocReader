import DOMPurify from "dompurify";

export const escape = (text) =>
  String(text ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function sanitize(html) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS:
      "article section div span p br hr h1 h2 h3 h4 h5 h6 pre code blockquote ol ul li strong em b i u s sup sub table thead tbody tr th td img a details summary dl dt dd figure figcaption".split(
        " ",
      ),
    ALLOWED_ATTR: [
      "id",
      "href",
      "src",
      "alt",
      "title",
      "colspan",
      "rowspan",
      "start",
    ],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP:
      /^(?:#|blob:|data:image\/(?:png|jpeg|gif|webp);base64,)/i,
  });
}
export function article(html, outline = true) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const headings = [...template.content.querySelectorAll("h1,h2,h3")].map(
    (el, i) => {
      el.id ||= "heading-" + i;
      return { label: el.textContent, page: 0, anchor: el.id };
    },
  );
  return {
    count: 1,
    outline: outline ? headings : [],
    page: () => template.innerHTML,
    text: () => template.content.textContent,
  };
}
export const types = {
  pdf: "PDF",
  docx: "Word",
  xlsx: "Excel",
  xls: "Excel",
  csv: "Excel",
  pptx: "PPT",
  epub: "EPUB",
  md: "Texto",
  txt: "Texto",
  json: "Texto",
  sql: "Texto",
  xml: "Texto",
  log: "Texto",
};
export async function loadReader(ext, buffer) {
  if (ext === "pdf") return (await import("./pdf")).open(buffer);
  if (types[ext] === "Excel")
    return (await import("./sheet")).open(buffer, ext);
  if (ext === "pptx" || ext === "epub")
    return (await import("./archive")).open(buffer, ext);
  if (ext === "docx") {
    const mammoth = await import("mammoth/mammoth.browser");
    const output = await mammoth.default.convertToHtml({ arrayBuffer: buffer });
    return article(sanitize(output.value));
  }
  return (await import("./text")).open(buffer, ext);
}
