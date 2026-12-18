import JSZip from "jszip";
export const all = (n, key) =>
  Array.from(n?.getElementsByTagNameNS("*", key) ?? []);
export const first = (n, key) => all(n, key)[0];
export function resolve(base, ref) {
  if (!ref || /^(?:[a-z]+:|\/\/)/i.test(ref)) return "";
  const u = new URL(ref, new URL(base, "https://book.local/"));
  return u.origin === "https://book.local"
    ? decodeURIComponent(u.pathname.slice(1))
    : "";
}
export async function parts(buffer) {
  const zip = await JSZip.loadAsync(buffer),
    urls = new Map();
  let closed = false;
  async function read(path) {
    const f = zip.file(path);
    if (!f) throw Error("Falta una parte del documento: " + path);
    return f.async("string");
  }
  async function xml(path) {
    const doc = new DOMParser().parseFromString(
      await read(path),
      "application/xml",
    );
    if (doc.querySelector("parsererror")) throw Error("XML dañado: " + path);
    return doc;
  }
  async function relationships(path) {
    const file = path.replace(/([^/]+)$/, "_rels/$1.rels");
    if (!zip.file(file)) return [];
    return all(await xml(file), "Relationship")
      .filter((r) => r.getAttribute("TargetMode") !== "External")
      .map((r) => ({
        id: r.getAttribute("Id"),
        path: resolve(path, r.getAttribute("Target")),
        type: r.getAttribute("Type").split("/").pop(),
      }));
  }
  async function resource(path) {
    const ext = path?.split(".").pop().toLowerCase();
    const type = {
      png: "image/png",
      jpeg: "image/jpeg",
      jpg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      svg: "image/svg+xml",
      bmp: "image/bmp",
      woff: "font/woff",
      woff2: "font/woff2",
      ttf: "font/ttf",
      otf: "font/otf",
    }[ext];
    if (!type || !zip.file(path)) return "";
    if (!urls.has(path))
      urls.set(
        path,
        zip
          .file(path)
          .async("uint8array")
          .then((data) =>
            closed ? "" : URL.createObjectURL(new Blob([data], { type })),
          ),
      );
    return urls.get(path);
  }
  return {
    read,
    xml,
    relationships,
    resource,
    dispose() {
      closed = true;
      urls.forEach((p) =>
        p.then(
          (url) => URL.revokeObjectURL(url),
          () => {},
        ),
      );
      urls.clear();
    },
  };
}
