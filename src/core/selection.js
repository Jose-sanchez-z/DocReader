export function createSelection({
  target,
  highlightsForPage,
  rec,
  page,
  code,
}) {
  function nodeList() {
    const walker = target().ownerDocument.createTreeWalker(
        target(),
        NodeFilter.SHOW_TEXT,
      ),
      nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    return nodes;
  }
  function rangeAt(start, length) {
    if (!target() || start == null || !length) return;
    const range = target().ownerDocument.createRange();
    let cursor = 0,
      begun = false;
    for (const node of nodeList()) {
      const end = cursor + node.length;
      if (!begun && start < end) {
        range.setStart(node, Math.max(0, start - cursor));
        begun = true;
      }
      if (begun && start + length <= end) {
        range.setEnd(node, start + length - cursor);
        return range;
      }
      cursor = end;
    }
  }
  function highlights() {
    if (!highlightsForPage()) return;
    const ranges = rec.value.marks
      .filter((m) => m.page === page.value && m.length)
      .map((m) => rangeAt(m.start, m.length))
      .filter(Boolean);
    highlightsForPage().set("citations", new Highlight(...ranges));
  }
  function selection() {
    if (code.value) return code.value.selection();
    const s = target()?.ownerDocument.getSelection();
    if (
      !s?.rangeCount ||
      s.isCollapsed ||
      !target()?.contains(s.anchorNode) ||
      !target().contains(s.focusNode)
    )
      return;
    const r = s.getRangeAt(0),
      prefix = r.cloneRange();
    prefix.selectNodeContents(target());
    prefix.setEnd(r.startContainer, r.startOffset);
    return {
      quote: s.toString(),
      start: prefix.toString().length,
      length: r.toString().length,
      code: !!r.startContainer.parentElement?.closest("pre,code"),
    };
  }
  function clean(s) {
    return s.code
      ? s.quote
      : s.quote.replace(/([^\n])\n(?!\s*\n)(?=\S)/g, "$1 ").trim();
  }
  function copyEvent(e) {
    const s = selection();
    if (s) {
      e.preventDefault();
      e.clipboardData.setData("text/plain", clean(s));
    }
  }
  return { rangeAt, highlights, selection, clean, copyEvent };
}
