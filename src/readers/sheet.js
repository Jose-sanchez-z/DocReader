import * as XLSX from "xlsx";
export function open(buffer, ext) {
  const csv = ext === "csv";
  const workbook = XLSX.read(csv ? new TextDecoder().decode(buffer) : buffer, {
    type: csv ? "string" : "array",
    dense: true,
    cellHTML: false,
  });
  const sheets = workbook.SheetNames.map((name) => {
    const cells = workbook.Sheets[name];
    const end = XLSX.utils.decode_range(cells["!ref"] || "A1").e;
    return {
      name,
      rows: end.r + 1,
      cols: end.c + 1,
      cell: (r, c) => XLSX.utils.format_cell(cells[r]?.[c]),
    };
  });
  return {
    kind: "sheet",
    count: sheets.length,
    sheets,
    outline: sheets.map((s, page) => ({ label: s.name, page })),
    text(i) {
      return XLSX.utils.sheet_to_csv(workbook.Sheets[sheets[i].name], {
        FS: "\t",
      });
    },
    find(query) {
      const results = [];
      for (const [page, s] of sheets.entries()) {
        const data = workbook.Sheets[s.name];
        for (const r of Object.keys(data).filter((k) => /^\d+$/.test(k))) {
          for (const c of Object.keys(data[r]))
            if (s.cell(+r, +c).toLocaleLowerCase().includes(query)) {
              results.push({
                page,
                row: +r,
                col: +c,
                label:
                  s.name + " · " + XLSX.utils.encode_cell({ r: +r, c: +c }),
              });
              if (results.length === 100) return results;
            }
        }
      }
      return results;
    },
  };
}
