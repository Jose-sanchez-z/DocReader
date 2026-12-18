import { decode, types } from "./formats";
export async function loadReader(ext, buffer) {
  if (ext === "pdf")
    return (await import("../readers/pdf/PdfEngine")).open(buffer);
  if (ext === "pptx")
    return (await import("../readers/pptx/PptxEngine")).open(buffer);
  if (ext === "docx")
    return (await import("../readers/docx/DocxEngine")).open(buffer);
  if (ext === "epub")
    return (await import("../readers/epub/EpubEngine")).open(buffer);
  if (types[ext] === "Excel")
    return (await import("../readers/sheet/SheetEngine")).open(buffer, ext);
  if (["md", "markdown"].includes(ext))
    return (await import("../readers/markdown/MarkdownEngine")).open(
      decode(buffer).replace(/\r\n?/g, "\n"),
    );
  return (await import("../readers/code/CodeEngine")).open(buffer);
}
