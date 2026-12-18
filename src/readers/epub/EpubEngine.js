import EpubCFI from "epubjs/src/epubcfi";
import DOMPurify from "dompurify";
import { parse, walk, generate } from "css-tree";
import { parts, all, first, resolve } from "../parts";
const attr = (node, key) => node?.getAttribute(key);
export async function open(buffer) {
  const book = await parts(buffer);
  const root = attr(
    first(await book.xml("META-INF/container.xml"), "rootfile"),
    "full-path",
  );
  const opf = await book.xml(root),
    items = all(opf, "item");
  const href = (item) => resolve(root, attr(item, "href"));
  const byId = (id) => items.find((i) => attr(i, "id") === id);
  const paths = all(opf, "itemref")
    .map((s) => href(byId(attr(s, "idref"))))
    .filter(Boolean);
  if (!paths.length) throw Error("EPUB sin capítulos.");
  const nav = items.find((n) =>
    attr(n, "properties")?.split(/\s+/).includes("nav"),
  );
  const ncx = items.find(
    (n) => attr(n, "media-type") === "application/x-dtbncx+xml",
  );
  const outline = [];
  if (nav || ncx) {
    const path = href(nav || ncx),
      doc = await book.xml(path);
    const section =
      all(doc, "nav").find((n) => attr(n, "epub:type")?.includes("toc")) || doc;
    for (const node of all(section, nav ? "a" : "navPoint")) {
      const ref = nav
        ? attr(node, "href")
        : attr(first(node, "content"), "src");
      const page = paths.indexOf(resolve(path, ref));
      if (page >= 0)
        outline.push({
          page,
          label: (nav ? node : first(node, "navLabel"))?.textContent,
          anchor: decodeURIComponent(ref.split("#")[1] || ""),
        });
    }
  }
  if (!outline.length)
    paths.forEach((_, page) =>
      outline.push({ page, label: "Capítulo " + (page + 1) }),
    );
  const cover = href(
    items.find((n) => attr(n, "properties")?.includes("cover-image")) ||
      byId(
        attr(
          all(opf, "meta").find((n) => attr(n, "name") === "cover"),
          "content",
        ),
      ),
  );
  async function localCSS(css, path, context = "stylesheet", seen = new Set()) {
    const ast = parse(css, { context }),
      pending = [],
      imports = [];
    walk(ast, function (node, item, list) {
      if (node.type === "Atrule" && node.name.toLowerCase() === "import") {
        const file = resolve(path, node.prelude?.children.first?.value);
        list.remove(item);
        if (file && seen.size < 12 && !seen.has(file)) {
          seen.add(file);
          imports.push(
            book
              .read(file)
              .then((t) => localCSS(t, file, "stylesheet", seen))
              .catch(() => ""),
          );
        }
        return walk.skip;
      }
      if (node.type === "Url" && !node.value.startsWith("#"))
        pending.push(
          book
            .resource(resolve(path, node.value))
            .then((url) => (node.value = url)),
        );
    });
    await Promise.all(pending);
    return [...(await Promise.all(imports)), generate(ast)].join("\n");
  }
  async function chapter(i) {
    const doc = await book.xml(paths[i]);
    if (!first(doc, "body")) throw Error("Capítulo dañado.");
    return doc;
  }
  return {
    kind: "epub",
    count: paths.length,
    outline,
    dispose: book.dispose,
    cover: () => book.resource(cover),
    async text(i) {
      const body = first(await chapter(i), "body");
      for (const el of body.querySelectorAll(
        "style,script,form,button,audio,video",
      ))
        el.remove();
      return body.textContent;
    },
    cfi(i, range) {
      return new EpubCFI(range, "/6/" + (i + 1) * 2).toString();
    },
    locate(cfi, doc) {
      return new EpubCFI(cfi).toRange(doc);
    },
    async layout(i, doc) {
      const path = paths[i],
        xml = await chapter(i),
        body = first(xml, "body");
      const styles = [];
      for (const n of xml.querySelectorAll('style,link[rel="stylesheet"]')) {
        const ref = attr(n, "href"),
          file = ref ? resolve(path, ref) : path;
        if (file)
          try {
            styles.push(
              await localCSS(ref ? await book.read(file) : n.textContent, file),
            );
          } catch {
            /* optional stylesheet */
          }
        n.remove();
      }
      for (const n of all(body, "image")) {
        const img = xml.createElementNS("http://www.w3.org/1999/xhtml", "img");
        img.setAttribute("src", attr(n, "xlink:href") || attr(n, "href") || "");
        n.closest("svg")?.replaceWith(img);
      }
      for (const n of all(body, "img"))
        n.setAttribute(
          "src",
          await book.resource(resolve(path, attr(n, "src"))),
        );
      for (const n of all(body, "a")) {
        const ref = attr(n, "href") || "";
        const target = paths.indexOf(resolve(path, ref));
        n.setAttribute(
          "href",
          target < 0
            ? ""
            : "#folio-page-" + target + "~" + (ref.split("#")[1] || ""),
        );
      }
      for (const n of [body, ...body.querySelectorAll("[style]")]) {
        if (attr(n, "style"))
          n.setAttribute(
            "style",
            await localCSS(attr(n, "style"), path, "declarationList"),
          );
      }
      doc.body.className = attr(body, "class") || "";
      doc.body.id = attr(body, "id") || "";
      doc.body.style.cssText = attr(body, "style") || "";
      doc.body.innerHTML = DOMPurify.sanitize(body.innerHTML, {
        USE_PROFILES: { html: true },
        FORBID_TAGS: [
          "form",
          "style",
          "link",
          "input",
          "button",
          "audio",
          "video",
          "source",
        ],
        FORBID_ATTR: ["srcset", "target", "ping"],
        ALLOWED_URI_REGEXP: /^(?:#|blob:)/,
      });
      return (
        "body{margin:1.2em;line-height:1.55}img{max-width:100%;height:auto}" +
        styles.join("\n")
      );
    },
  };
}
