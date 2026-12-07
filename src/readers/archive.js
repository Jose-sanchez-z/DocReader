import JSZip from "jszip";
import { escape, sanitize } from "./common";
const elements = (node, name) => [...node.getElementsByTagNameNS("*", name)];
const rid = (node) => node.getAttribute("r:id") || node.getAttribute("id");
function resolve(base, ref) {
  const url = new URL(ref, new URL(base, "https://book.local/"));
  if (url.origin !== "https://book.local") return null;
  return decodeURIComponent(url.pathname.slice(1));
}
export async function open(buffer, ext) {
  const archive = await JSZip.loadAsync(buffer),
    urls = new Map();
  const xml = async (path) => {
    const file = archive.file(path);
    if (!file) throw new Error("Falta una parte del documento.");
    const doc = new DOMParser().parseFromString(
      await file.async("string"),
      "application/xml",
    );
    if (doc.querySelector("parsererror"))
      throw new Error("Documento XML dañado.");
    return doc;
  };
  async function image(path) {
    const type = {
      png: "png",
      jpg: "jpeg",
      jpeg: "jpeg",
      webp: "webp",
      gif: "gif",
    }[path?.split(".").pop().toLowerCase()];
    if (!type || !archive.file(path)) return "";
    if (!urls.has(path))
      urls.set(
        path,
        URL.createObjectURL(
          new Blob([await archive.file(path).async("uint8array")], {
            type: "image/" + type,
          }),
        ),
      );
    return urls.get(path);
  }
  async function relationships(path) {
    const rel = path.replace(/([^/]+)$/, "_rels/$1.rels");
    if (!archive.file(rel)) return [];
    return elements(await xml(rel), "Relationship")
      .filter((n) => n.getAttribute("TargetMode") !== "External")
      .map((n) => ({
        id: n.getAttribute("Id"),
        path: resolve(path, n.getAttribute("Target")),
        type: n.getAttribute("Type"),
      }));
  }
  let paths,
    render,
    outline = [];
  if (ext === "pptx") {
    const root = "ppt/presentation.xml",
      rels = await relationships(root);
    paths = elements(await xml(root), "sldId")
      .map((n) => rels.find((r) => r.id === rid(n))?.path)
      .filter(Boolean);
    outline = paths.map((_, page) => ({
      page,
      label: "Diapositiva " + (page + 1),
    }));
    render = async (path) => {
      const doc = await xml(path),
        rels = await relationships(path),
        blocks = [];
      for (const el of doc.getElementsByTagName("*")) {
        if (el.localName === "p" && el.prefix === "a")
          blocks.push(
            "<p>" +
              elements(el, "t")
                .map((t) => escape(t.textContent))
                .join("") +
              "</p>",
          );
        if (el.localName === "blip") {
          const url = await image(
            rels.find((r) => r.id === el.getAttribute("r:embed"))?.path,
          );
          if (url)
            blocks.push(
              '<img alt="Imagen de la diapositiva" src="' + url + '">',
            );
        }
      }
      const notes = rels.find((r) => r.type.endsWith("/notesSlide"));
      if (notes) {
        const parts = elements(await xml(notes.path), "sp").filter(
          (n) =>
            !["sldImg", "sldNum", "dt", "ftr", "hdr"].includes(
              elements(n, "ph")[0]?.getAttribute("type"),
            ),
        );
        const text = parts
          .flatMap((n) => elements(n, "t"))
          .map((n) => escape(n.textContent))
          .join(" ");
        if (text.trim())
          blocks.push(
            "<details><summary>Notas del orador</summary><p>" +
              text +
              "</p></details>",
          );
      }
      return blocks.join("");
    };
  } else {
    const root = elements(
      await xml("META-INF/container.xml"),
      "rootfile",
    )[0]?.getAttribute("full-path");
    const opf = await xml(root),
      items = elements(opf, "item");
    const byId = (id) =>
      items.find((n) => n.id === id || n.getAttribute("id") === id);
    paths = elements(opf, "itemref").map((n) =>
      resolve(root, byId(n.getAttribute("idref")).getAttribute("href")),
    );
    const nav = items.find((n) =>
      n.getAttribute("properties")?.split(/\s/).includes("nav"),
    );
    const ncx = items.find(
      (n) => n.getAttribute("media-type") === "application/x-dtbncx+xml",
    );
    if (nav || ncx) {
      const toc = resolve(root, (nav || ncx).getAttribute("href")),
        doc = await xml(toc);
      const section =
        elements(doc, "nav").find((n) =>
          n.getAttribute("epub:type")?.includes("toc"),
        ) || doc;
      const links = nav ? elements(section, "a") : elements(doc, "navPoint");
      for (const n of links) {
        const href = nav
          ? n.getAttribute("href")
          : elements(n, "content")[0]?.getAttribute("src");
        if (!href) continue;
        const page = paths.indexOf(resolve(toc, href));
        if (page >= 0)
          outline.push({
            page,
            label: nav
              ? n.textContent
              : elements(n, "navLabel")[0]?.textContent,
            anchor: decodeURIComponent(href.split("#")[1] || ""),
          });
      }
    }
    render = async (path) => {
      const body = elements(await xml(path), "body")[0];
      for (const img of elements(body, "img"))
        img.setAttribute(
          "src",
          await image(resolve(path, img.getAttribute("src"))),
        );
      for (const a of elements(body, "a")) {
        const href = a.getAttribute("href");
        if (!href) continue;
        const page = paths.indexOf(resolve(path, href));
        a.setAttribute(
          "href",
          page < 0
            ? ""
            : "#folio-page-" + page + "~" + (href.split("#")[1] || ""),
        );
      }
      return sanitize(body.innerHTML);
    };
  }
  if (!paths.length) throw new Error("El documento está vacío.");
  if (!outline.length)
    outline = paths.map((_, page) => ({
      page,
      label: "Capítulo " + (page + 1),
    }));
  return {
    count: paths.length,
    outline,
    page: (i) => render(paths[i]),
    async text(i) {
      const el = document.createElement("template");
      el.innerHTML = await render(paths[i]);
      return el.content.textContent;
    },
    dispose() {
      urls.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}
