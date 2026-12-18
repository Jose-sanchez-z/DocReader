import DOMPurify from "dompurify";

export function sanitize(html) {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS:
      "article section div span p br hr h1 h2 h3 h4 h5 h6 pre code blockquote ol ul li strong em b i u s sup sub table thead tbody tr th td img a details summary dl dt dd figure figcaption".split(
        " ",
      ),
    ALLOWED_ATTR: [
      "id",
      "class",
      "href",
      "src",
      "alt",
      "title",
      "colspan",
      "rowspan",
      "start",
    ],
    ALLOW_DATA_ATTR: false,
    ALLOWED_URI_REGEXP:
      /^(?:#|blob:|data:image\/(?:png|jpeg|gif|webp);base64,)/i,
  });
  const t = document.createElement("template");
  t.innerHTML = clean;
  for (const el of t.content.querySelectorAll("[class]"))
    if (el.tagName !== "CODE" || !/^language-[\w+-]+$/.test(el.className))
      el.removeAttribute("class");
  return t.innerHTML;
}
export function article(html, outline = true) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const headings = [...template.content.querySelectorAll("h1,h2,h3")].map(
    (el, i) => {
      el.id ||= "heading-" + i;
      return { label: el.textContent, page: 0, anchor: el.id };
    },
  );
  return {
    count: 1,
    outline: outline ? headings : [],
    page: () => template.innerHTML,
    text: () => template.content.textContent,
  };
}
