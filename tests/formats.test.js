import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { detect, types, decode, mimes } from "../src/core/formats.js";
import { languages } from "@codemirror/language-data";
import { LanguageDescription } from "@codemirror/language";
const sample = new TextEncoder().encode("demo").buffer;
test("file registry covers all requested file names, including dotfiles", () => {
  const list =
    "pdf docx pptx xlsx xls csv tsv epub sql json xml yaml yml toml ini env md markdown java kt py js ts vue jsx tsx html css scss c cpp cs php go rs sh bat gradle properties log txt".split(
      " ",
    );
  assert.deepEqual(Object.keys(types).sort(), list.sort());
  for (const ext of list)
    assert.equal(
      detect(
        {
          name: ext === "env" ? ".env" : "project." + ext.toUpperCase(),
          type: "application/octet-stream",
        },
        sample,
      ),
      ext,
    );
});
test("MIME fallbacks for opaque provider paths", () => {
  for (const [ext, values] of Object.entries(mimes))
    for (const type of values.split(" "))
      assert.equal(detect({ name: "117", type }, sample), ext);
  assert.equal(
    detect(
      { name: "1", type: "text/plain" },
      new TextEncoder().encode("%PDF-1.7").buffer,
    ),
    "pdf",
  );
});
test("office signatures, unsupported binary and malformed archives", async () => {
  const zip = new JSZip();
  zip.file("word/document.xml", "<document/>");
  const bytes = await zip.generateAsync({ type: "arraybuffer" });
  assert.equal(
    detect({ name: "opaque", type: "application/octet-stream" }, bytes),
    "docx",
  );
  assert.throws(() => detect({ name: "broken.docx" }, bytes.slice(0, 14)));
  assert.throws(() =>
    detect({ name: "photo", type: "application/octet-stream" }, sample),
  );
  assert.throws(() =>
    detect({ name: "fake.txt" }, new Uint8Array([0, 2, 4, 7]).buffer),
  );
});
test("decode UTF-16 and legacy text", () => {
  assert.equal(decode(new Uint8Array([255, 254, 97, 0])), "a");
  assert.equal(decode(new Uint8Array([241])), "ñ");
});
test("load programming grammars from local packages", async () => {
  for (const ext of "java kt py js ts vue jsx tsx html css scss c cpp cs php go rs sh gradle yaml yml toml sql json xml md markdown".split(
    " ",
  )) {
    const descriptor = LanguageDescription.matchFilename(
      languages,
      "sample." + ext,
    );
    assert.ok(descriptor, ext);
    assert.ok(await descriptor.load(), ext);
  }
});
test("incremental text decoding keeps split CRLF and UTF-8 intact", async () => {
  const { open } = await import("../src/readers/code/CodeEngine.js");
  const source =
    "x".repeat(262143) +
    "\r\n" +
    "a".repeat(262142) +
    "ñ\n" +
    "Folio\n".repeat(700000);
  const model = await open(new TextEncoder().encode(source).buffer);
  assert.equal(model.document.lines, 700003);
  assert.ok(model.document.line(2).text.endsWith("ñ"));
});
