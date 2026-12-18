export const groups = {
  PDF: "pdf",
  Word: "docx",
  Excel: "xlsx xls csv tsv",
  PPT: "pptx",
  EPUB: "epub",
  Texto:
    "txt log md markdown sql json xml yaml yml toml ini env java kt py js ts vue jsx tsx html css scss c cpp cs php go rs sh bat gradle properties",
};
export const types = Object.fromEntries(
  Object.entries(groups).flatMap(([group, list]) =>
    list.split(" ").map((ext) => [ext, group]),
  ),
);
export const mimes = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  epub: "application/epub+zip",
  csv: "text/csv text/comma-separated-values application/csv",
  tsv: "text/tab-separated-values",
  txt: "text/plain",
  md: "text/markdown text/x-markdown",
  json: "application/json text/json",
  xml: "application/xml text/xml",
  sql: "application/sql application/x-sql text/x-sql",
  yaml: "application/yaml application/x-yaml text/yaml",
  toml: "application/toml",
  js: "application/javascript application/x-javascript text/javascript",
  ts: "application/typescript text/typescript",
  sh: "application/x-sh application/x-shellscript",
  bat: "application/x-bat",
  php: "application/x-php application/x-httpd-php",
  java: "text/x-java-source",
  kt: "text/x-kotlin",
  py: "text/x-python",
  html: "text/html",
  css: "text/css",
  cpp: "text/x-c++src",
  c: "text/x-csrc",
  cs: "text/x-csharp",
  go: "text/x-go",
  rs: "text/x-rust",
  log: "text/x-log",
  vue: "text/x-vue",
  jsx: "text/jsx",
  tsx: "text/tsx",
  scss: "text/x-scss",
  ini: "text/x-ini",
  properties: "text/x-java-properties",
  gradle: "text/x-gradle",
  env: "text/x-env",
};
export const mimeTypes = Object.values(mimes).flatMap((v) => v.split(" "));
const byMime = new Map(
  Object.entries(mimes).flatMap(([ext, list]) =>
    list.split(" ").map((m) => [m, ext]),
  ),
);
export function detect(file, buffer) {
  const ext = /^\.env(?:\.|$)/i.test(file.name)
    ? "env"
    : file.name.split(".").pop().toLowerCase();
  const bytes = new Uint8Array(buffer);
  if (!bytes.length && !Object.hasOwn(types, ext))
    throw Error("Archivo vacío.");
  const head = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (head.startsWith("%PDF-")) return "pdf";
  if (head.startsWith("PK\x03\x04")) {
    const names = zipDirectory(buffer);
    for (const [name, key] of [
      ["word/document.xml", "docx"],
      ["ppt/presentation.xml", "pptx"],
      ["xl/workbook.xml", "xlsx"],
      ["META-INF/container.xml", "epub"],
    ])
      if (names.has(name)) return key;
    throw Error("Este archivo comprimido no contiene un documento compatible.");
  }
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) return "xls";
  const mime = file.type?.toLowerCase().split(";")[0];
  const type = Object.hasOwn(types, ext)
    ? ext
    : byMime.get(mime) || (mime?.startsWith("text/") ? "txt" : null);
  if (!type || (head.includes("\0") && !(bytes[0] === 255 || bytes[0] === 254)))
    throw Error("Formato de archivo no compatible.");
  return type;
}
// Inspect the central directory before handing compressed data to any renderer.
function zipDirectory(buffer) {
  const d = new DataView(buffer),
    u16 = (i) => d.getUint16(i, true),
    u32 = (i) => d.getUint32(i, true);
  let i = buffer.byteLength - 22;
  while (i >= 0 && i >= buffer.byteLength - 65557 && u32(i) !== 0x06054b50) i--;
  if (i < 0 || u32(i) !== 0x06054b50) throw Error("ZIP incompleto.");
  const count = u16(i + 10),
    names = new Set();
  let at = u32(i + 16),
    total = 0;
  for (let n = 0; n < count; n++) {
    if (u32(at) !== 0x02014b50 || u16(at + 8) & 1)
      throw Error("Documento dañado o protegido.");
    total += u32(at + 24);
    if (
      count > 15000 ||
      total > 256 * 1024 ** 2 ||
      u32(at + 24) > 96 * 1024 ** 2
    )
      throw Error("El contenido descomprimido supera el límite de memoria.");
    const len = u16(at + 28);
    names.add(new TextDecoder().decode(new Uint8Array(buffer, at + 46, len)));
    at += 46 + len + u16(at + 30) + u16(at + 32);
  }
  return names;
}
export function decode(buffer) {
  const b = new Uint8Array(buffer);
  const encoding =
    b[0] === 255 && b[1] === 254
      ? "utf-16le"
      : b[0] === 254 && b[1] === 255
        ? "utf-16be"
        : "utf-8";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
}
