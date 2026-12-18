import { parts, all, first } from "../parts";
import { renderSlide } from "./SlideRenderer";
const attr = (n, k) => n?.getAttribute(k);
export async function open(buffer) {
  const archive = await parts(buffer),
    root = "ppt/presentation.xml";
  const doc = await archive.xml(root),
    rels = await archive.relationships(root);
  const size = first(doc, "sldSz");
  const width = Number(attr(size, "cx")) || 9144000,
    height = Number(attr(size, "cy")) || 6858000;
  const paths = all(doc, "sldId")
    .map((n) => rels.find((r) => r.id === attr(n, "r:id"))?.path)
    .filter(Boolean);
  if (!paths.length) throw Error("Presentación sin diapositivas.");
  const outline = paths.map((_, page) => ({
    page,
    label: "Diapositiva " + (page + 1),
  }));
  const cache = new Map();
  async function part(path) {
    if (!path) return;
    if (!cache.has(path)) {
      if (cache.size >= 16) cache.delete(cache.keys().next().value);
      cache.set(
        path,
        Promise.all([archive.xml(path), archive.relationships(path)]).then(
          ([doc, rels]) => ({
            doc,
            rels,
            related: (type) => rels.find((r) => r.type === type)?.path,
          }),
        ),
      );
    }
    return cache.get(path);
  }
  async function slide(i) {
    const slide = await part(paths[i]),
      layout = await part(slide.related("slideLayout")),
      master = await part(layout?.related("slideMaster"));
    const theme = await part(
      master?.related("theme") || rels.find((r) => r.type === "theme")?.path,
    );
    const notes = await part(slide.related("notesSlide"));
    const note = all(notes?.doc, "sp")
      .filter(
        (n) =>
          !["sldImg", "sldNum", "dt", "ftr", "hdr"].includes(
            attr(first(n, "ph"), "type"),
          ),
      )
      .flatMap((n) => all(n, "p"))
      .map((n) => n.textContent)
      .join("\n")
      .trim();
    const svg = await renderSlide({
      slide,
      layout,
      master,
      theme: theme?.doc,
      width,
      height,
      archive,
    });
    return { svg, note };
  }
  return {
    kind: "pptx",
    count: paths.length,
    outline,
    ratio: width / height,
    slide,
    dispose: archive.dispose,
    async text(i) {
      return all((await part(paths[i])).doc, "t")
        .map((n) => n.textContent)
        .join("");
    },
  };
}
