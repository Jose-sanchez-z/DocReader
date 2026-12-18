import * as XLSX from "xlsx";
self.onmessage = ({ data: { buffer, source, ext } }) => {
  try {
    const book = XLSX.read(source ?? buffer, {
      type: source != null ? "string" : "array",
      FS: ext === "tsv" ? "\t" : undefined,
      dense: true,
      cellHTML: false,
      cellStyles: true,
      cellNF: true,
      raw: source != null,
    });
    const sheets = book.SheetNames.map((name) => {
      const sheet = book.Sheets[name],
        end = XLSX.utils.decode_range(sheet["!ref"] || "A1").e;
      const cells = sheet["!data"] || [];
      for (const row of Object.values(cells))
        for (const c of Object.values(row)) {
          c.w = XLSX.utils.format_cell(c) || (c.f ? "=" + c.f : "");
          delete c.h;
          delete c.r;
        }
      return {
        name,
        cells,
        rows: end.r + 1,
        cols: end.c + 1,
        merges: sheet["!merges"] || [],
        widths: sheet["!cols"] || [],
        heights: sheet["!rows"] || [],
      };
    });
    self.postMessage({ sheets });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
