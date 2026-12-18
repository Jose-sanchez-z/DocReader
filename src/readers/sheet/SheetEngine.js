import { decode } from "../../core/formats";
import { parts, all, first } from "../parts";
export function label(i) {
  let out = "";
  for (i++; i; i = Math.floor((i - 1) / 26))
    out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
  return out;
}
function parse(buffer, source, ext) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./sheet.worker.js", import.meta.url), {
      type: "module",
    });
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    const timer = setTimeout(() => {
      finish();
      reject(Error("La hoja supera el tiempo de lectura."));
    }, 60000);
    worker.onerror = (e) => {
      finish();
      reject(Error(e.message));
    };
    worker.onmessage = ({ data }) => {
      finish();
      if (data.error) reject(Error(data.error));
      else resolve(data.sheets);
    };
    worker.postMessage({ buffer, source, ext }, [buffer]);
  });
}
const attr = (n, k) => n?.getAttribute(k);
async function styles(buffer, sheets) {
  const book = await parts(buffer);
  try {
    const xml = await book.xml("xl/styles.xml"),
      fonts = all(xml, "font"),
      fills = all(xml, "fill"),
      borders = all(xml, "border");
    const color = (n) => {
      const rgb = attr(n, "rgb");
      return /^[0-9a-f]{6,8}$/i.test(rgb) ? "#" + rgb.slice(-6) : undefined;
    };
    const styles = all(first(xml, "cellXfs"), "xf").map((n) => {
      const a = first(n, "alignment"),
        f = fonts[+attr(n, "fontId")],
        bg = fills[+attr(n, "fillId")],
        border = borders[+attr(n, "borderId")];
      const style = {
        backgroundColor: color(first(bg, "fgColor")),
        color: color(first(f, "color")),
        fontWeight: first(f, "b") ? "bold" : undefined,
        fontStyle: first(f, "i") ? "italic" : undefined,
        textAlign: attr(a, "horizontal") || undefined,
        whiteSpace: attr(a, "wrapText") === "1" ? "normal" : undefined,
      };
      for (const side of ["Left", "Right", "Top", "Bottom"]) {
        const edge = first(border, side.toLowerCase());
        if (attr(edge, "style"))
          style["border" + side] =
            "1px solid " + (color(first(edge, "color")) || "#222");
      }
      return style;
    });
    const rel = await book.relationships("xl/workbook.xml");
    const files = all(await book.xml("xl/workbook.xml"), "sheet");
    for (const [i, sheet] of sheets.entries()) {
      const path = rel.find((r) => r.id === attr(files[i], "r:id"))?.path;
      if (!path) continue;
      const text = await book.read(path);
      for (const match of text.matchAll(/<c\s[^>]*>/g)) {
        const index = match[0].match(/\bs="(\d+)"/)?.[1];
        const [, letters, r] = match[0].match(/\br="([A-Z]+)(\d+)"/) || [];
        if (!index || !letters) continue;
        const col =
          [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
        const cell = sheet.cells[r - 1]?.[col];
        if (cell) cell.style = styles[index];
      }
    }
  } finally {
    book.dispose();
  }
}
export async function open(buffer, ext) {
  const source = ["csv", "tsv"].includes(ext)
    ? decode(buffer).replace(/\r\n?/g, "\n")
    : undefined;
  const styled = ext === "xlsx" ? buffer.slice(0) : null;
  const sheets = await parse(buffer, source, ext);
  if (!sheets.length) throw Error("Libro sin hojas.");
  if (styled) await styles(styled, sheets).catch(() => {});
  return {
    kind: "sheet",
    source,
    count: sheets.length,
    sheets,
    outline: sheets.map((s, page) => ({ page, label: s.name })),
    text: (i) =>
      sheets[i].cells.map((row) => row.map((c) => c?.w).join("\t")).join("\n"),
    find(q) {
      const found = [];
      for (const [page, s] of sheets.entries())
        for (const row of Object.keys(s.cells))
          for (const col of Object.keys(s.cells[row])) {
            const value = s.cells[row][col].w;
            if (value.toLocaleLowerCase().includes(q))
              found.push({
                page,
                row: +row,
                col: +col,
                label:
                  s.name +
                  " · " +
                  label(+col) +
                  (+row + 1) +
                  " · " +
                  value.slice(0, 50),
              });
            if (found.length >= 100) return found;
          }
      return found;
    },
  };
}
