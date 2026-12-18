import { marked } from "marked";
import hljs from "highlight.js/lib/common";
import katex from "katex";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import { article, sanitize } from "../common";
export async function open(text) {
  const box = document.createElement("template");
  box.innerHTML = sanitize(marked.parse(text, { gfm: true }));
  for (const code of box.content.querySelectorAll("pre code")) {
    const lang = code.className.match(/language-([\w+-]+)/)?.[1];
    if (lang === "mermaid" && code.textContent.length <= 30000) {
      try {
        const { default: m } = await import("mermaid");
        m.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          suppressErrorRendering: true,
        });
        const { svg } = await m.render(
          "diagram-" + crypto.randomUUID(),
          code.textContent,
        );
        const img = document.createElement("img");
        img.alt = "Diagrama Mermaid";
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        code.parentElement.replaceWith(img);
        continue;
      } catch {
        /* Keep source when an unsupported diagram cannot be rendered. */
      }
    }
    if (lang && hljs.getLanguage(lang))
      code.innerHTML = hljs.highlight(code.textContent, {
        language: lang,
      }).value;
    else if (code.textContent.length < 50000)
      code.innerHTML = hljs.highlightAuto(code.textContent).value;
    const button = document.createElement("button");
    button.className = "copy-block";
    button.setAttribute("aria-label", "Copiar bloque");
    code.parentElement.prepend(button);
  }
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
  return { ...article(box.innerHTML), kind: "markdown", source: text };
}
