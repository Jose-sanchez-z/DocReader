import { Text } from "@codemirror/state";
import { decode } from "../../core/formats.js";

// Build the immutable line tree incrementally. CodeMirror only creates DOM
// for the viewport, even when line numbers extend into the millions.
export async function open(buffer) {
  if (buffer.byteLength < 4 * 1024 ** 2) {
    const source = decode(buffer).replace(/\r\n?/g, "\n");
    return { kind: "code", source, count: 1, outline: [], text: () => source };
  }
  const bom = new Uint8Array(buffer, 0, 2);
  const encoding =
    bom[0] === 255 ? "utf-16le" : bom[0] === 254 ? "utf-16be" : "utf-8";
  async function build(encoding) {
    const decoder = new TextDecoder(encoding, { fatal: true });
    let doc = Text.empty,
      carry = "";
    const step = 256 * 1024;
    for (let i = 0; i < buffer.byteLength; i += step) {
      const more = i + step < buffer.byteLength;
      let chunk =
        carry +
        decoder.decode(
          new Uint8Array(buffer, i, Math.min(step, buffer.byteLength - i)),
          { stream: more },
        );
      carry = more && chunk.endsWith("\r") ? "\r" : "";
      if (carry) chunk = chunk.slice(0, -1);
      doc = doc.append(Text.of(chunk.split(/\r\n?|\n/)));
      if (i % (step * 4) === 0)
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return doc;
  }
  let document;
  try {
    document = await build(encoding);
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    document = await build("windows-1252");
  }
  return {
    kind: "code",
    document,
    count: 1,
    outline: [],
    text: () => document.toString(),
  };
}
