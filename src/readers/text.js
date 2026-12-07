import { marked } from "marked";
import hljs from "highlight.js/lib/core";
import json from "highlight.js/lib/languages/json";
import sql from "highlight.js/lib/languages/sql";
import xml from "highlight.js/lib/languages/xml";
import javascript from "highlight.js/lib/languages/javascript";
import katex from "katex";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import { article, escape, sanitize } from "./common";
Object.entries({ json, sql, xml, javascript }).forEach(([name, language]) =>
  hljs.registerLanguage(name, language),
);
export function open(buffer, ext) {
  const text = new TextDecoder().decode(buffer);
  if (ext !== "md") {
    const value = hljs.getLanguage(ext)
      ? hljs.highlight(text, { language: ext }).value
      : escape(text);
    return article("<pre><code>" + value + "</code></pre>");
  }
  const box = document.createElement("template");
  box.innerHTML = sanitize(marked.parse(text));
  for (const code of box.content.querySelectorAll("pre code"))
    code.innerHTML = hljs.highlightAuto(code.textContent).value;
  const walker = document.createTreeWalker(box.content, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement?.closest("code,pre")) continue;
    const parts = node.data.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
    if (parts.length === 1) continue;
    node.replaceWith(
      ...parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const displayMode = part.startsWith("$$"),
          n = displayMode ? 2 : 1;
        const span = document.createElement("span");
        katex.render(part.slice(n, -n), span, {
          displayMode,
          throwOnError: false,
          trust: false,
        });
        return span;
      }),
    );
  }
  return article(box.innerHTML);
}
