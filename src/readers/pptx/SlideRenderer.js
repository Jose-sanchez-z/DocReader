import { all, first } from "../parts";
const children = (n, key) =>
  Array.from(n?.children || []).filter((x) => !key || x.localName === key);
const child = (n, key) => children(n, key)[0];
const attr = (n, k) => n?.getAttribute(k);
const num = (n, k, def = 0) => Number(attr(n, k) ?? def);
const px = (v) => v / 9525;
function add(parent, tag, props = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, val] of Object.entries(props)) el.setAttribute(key, val);
  parent?.append(el);
  return el;
}
function html(parent, tag, style = {}) {
  const el = document.createElement(tag);
  Object.assign(el.style, style);
  parent.append(el);
  return el;
}
function placeholder(n) {
  return first(
    child(n, "nvSpPr") || child(n, "nvPicPr") || child(n, "nvGraphicFramePr"),
    "ph",
  );
}
function inherit(shape, part, byType) {
  const ph = placeholder(shape);
  if (!ph) return;
  const type = attr(ph, "type") || "body";
  const options = all(part?.doc, "sp").filter(placeholder);
  return (
    options.find((n) =>
      byType
        ? (attr(placeholder(n), "type") || "body") === type
        : num(placeholder(n), "idx") === num(ph, "idx"),
    ) ||
    options.find(
      (n) =>
        attr(placeholder(n), "type") ===
        (/title/i.test(type) ? "title" : "body"),
    )
  );
}
function transform(n) {
  return (
    child(n, "xfrm") || child(child(n, "spPr") || child(n, "grpSpPr"), "xfrm")
  );
}
export async function renderSlide({
  slide,
  layout,
  master,
  theme,
  width,
  height,
  archive,
}) {
  const w = px(width),
    h = px(height);
  const svg = add(null, "svg", {
    viewBox: "0 0 " + w + " " + h,
    width: w,
    height: h,
    role: "img",
    "aria-label": "Diapositiva",
  });
  const defs = add(svg, "defs"),
    prefix = "slide-" + crypto.randomUUID();
  const parts = [slide, layout, master].filter(Boolean);
  const scheme = first(theme, "clrScheme"),
    map =
      first(slide.doc, "overrideClrMapping") || first(master?.doc, "clrMap");
  const colors = { tx1: "dk1", tx2: "dk2", bg1: "lt1", bg2: "lt2" };
  function color(n, fallback = "transparent") {
    if (!n) return fallback;
    const el = children(n).find((x) => /Clr$/.test(x.localName));
    if (!el) return fallback;
    let key = attr(el, "val");
    if (el.localName === "prstClr")
      return /^[a-z]+$/i.test(key) ? key : fallback;
    if (el.localName === "schemeClr") {
      key = attr(map, key) || colors[key] || key;
      const base = child(scheme, key)?.firstElementChild;
      key =
        attr(base, "lastClr") ||
        attr(base, "val") ||
        { dk1: "000000", lt1: "ffffff" }[key];
    }
    if (!/^[\da-f]{6}$/i.test(key)) return fallback;
    const rgb = key.match(/../g).map((x) => parseInt(x, 16));
    const factor =
      ((num(child(el, "lumMod"), "val", 100000) / 1e5) *
        num(child(el, "shade"), "val", 100000)) /
      1e5;
    const offset = num(child(el, "lumOff"), "val") / 1e5,
      tint = num(child(el, "tint"), "val", 100000) / 1e5;
    return (
      "rgba(" +
      rgb
        .map((v) =>
          Math.round((v * factor + 255 * offset) * tint + 255 * (1 - tint)),
        )
        .join(",") +
      "," +
      num(child(el, "alpha"), "val", 100000) / 1e5 +
      ")"
    );
  }
  function fill(props, fallback) {
    if (child(props, "noFill")) return "none";
    const grad = child(props, "gradFill");
    if (grad) {
      const id = prefix + "-" + defs.childElementCount;
      const g = add(defs, "linearGradient", {
        id,
        gradientTransform:
          "rotate(" + num(first(grad, "lin"), "ang") / 60000 + " .5 .5)",
      });
      for (const stop of all(grad, "gs"))
        add(g, "stop", {
          offset: num(stop, "pos") / 100000,
          "stop-color": color(stop),
        });
      return "url(#" + id + ")";
    }
    return color(child(props, "solidFill"), fallback);
  }
  async function image(parent, fill, part, cx, cy) {
    const b = first(fill, "blip"),
      id = attr(b, "r:embed");
    if (!id) return;
    const url = await archive.resource(
      part.rels.find((r) => r.id === id)?.path,
    );
    if (!url) return;
    const crop = child(fill, "srcRect"),
      l = num(crop, "l") / 1e5,
      t = num(crop, "t") / 1e5;
    const iw = cx / Math.max(0.001, 1 - l - num(crop, "r") / 1e5),
      ih = cy / Math.max(0.001, 1 - t - num(crop, "b") / 1e5);
    const box = add(parent, "svg", {
      width: cx,
      height: cy,
      overflow: "hidden",
    });
    add(box, "image", {
      href: url,
      x: -iw * l,
      y: -ih * t,
      width: iw,
      height: ih,
      preserveAspectRatio: "none",
    });
  }
  const bgPart = parts.find((p) => first(p.doc, "bg"));
  const bg = first(bgPart?.doc, "bg");
  add(svg, "rect", {
    width: w,
    height: h,
    fill: fill(child(bg, "bgPr"), color(child(bg, "bgRef"), "white")),
  });
  if (bg) await image(svg, bg, bgPart, w, h);
  function text(container, body, parents, type, defaultInk = "black") {
    const pr = child(body, "bodyPr"),
      title = /title/i.test(type);
    const anchor =
      attr(pr, "anchor") ||
      parents.map((n) => attr(first(n, "bodyPr"), "anchor")).find(Boolean);
    const box = html(container, "div", {
      display: "flex",
      flexDirection: "column",
      height: "100%",
      justifyContent: { ctr: "center", b: "flex-end" }[anchor] || "flex-start",
      padding: ["tIns", "rIns", "bIns", "lIns"]
        .map((k, i) => px(num(pr, k, i % 2 ? 91440 : 45720)) + "px")
        .join(" "),
      whiteSpace: attr(pr, "wrap") === "none" ? "pre" : "pre-wrap",
      overflowWrap: "anywhere",
    });
    for (const p of children(body, "p")) {
      const pp = child(p, "pPr"),
        level = num(pp, "lvl"),
        key = "lvl" + (level + 1) + "pPr";
      const styles = [
        pp,
        child(child(body, "lstStyle"), key),
        ...parents.flatMap((n) => [first(n, key), first(n, "pPr")]),
        child(
          first(
            master?.doc,
            title ? "titleStyle" : type ? "bodyStyle" : "otherStyle",
          ),
          key,
        ),
      ].filter(Boolean);
      const defaults = styles.map((n) => child(n, "defRPr")).filter(Boolean);
      const a = styles.map((n) => attr(n, "algn")).find(Boolean);
      const line = html(box, "div", {
        lineHeight: String(
          (num(first(child(pp, "lnSpc"), "spcPct"), "val", 100000) / 1e5) *
            1.15,
        ),
        textAlign: { ctr: "center", r: "right", just: "justify" }[a] || "left",
        marginLeft: px(num(pp, "marL")) + "px",
        marginTop: num(first(child(pp, "spcBef"), "spcPts"), "val") / 75 + "px",
      });
      if (child(pp, "buChar"))
        line.textContent = attr(child(pp, "buChar"), "char") + " ";
      for (const r of children(p)) {
        if (r.localName === "br") {
          html(line, "br");
          continue;
        }
        const val = child(r, "t");
        if (!val) continue;
        const run = [child(r, "rPr"), ...defaults].filter(Boolean);
        const prop = (k) => run.map((n) => attr(n, k)).find((v) => v != null);
        let family =
          run.map((n) => attr(child(n, "latin"), "typeface")).find(Boolean) ||
          (title ? "+mj-lt" : "+mn-lt");
        if (family.startsWith("+"))
          family =
            attr(
              first(
                first(
                  theme,
                  family.startsWith("+mj") ? "majorFont" : "minorFont",
                ),
                "latin",
              ),
              "typeface",
            ) || "Calibri";
        const ink = run.map((n) => child(n, "solidFill")).find(Boolean);
        html(line, "span", {
          fontFamily:
            '"' + family.replace(/["\\]/g, "") + '",Calibri,sans-serif',
          fontSize: (Number(prop("sz")) || (title ? 3200 : 1800)) / 75 + "px",
          color: color(
            ink,
            color(first(body.parentNode, "fontRef"), defaultInk),
          ),
          fontWeight: prop("b") === "1" ? "bold" : "normal",
          fontStyle: prop("i") === "1" ? "italic" : "normal",
          textDecoration:
            prop("u") && prop("u") !== "none" ? "underline" : "none",
        }).textContent = val.textContent;
      }
    }
  }
  function table(parent, tbl, cx, cy) {
    const t = html(parent, "table", {
      width: "100%",
      height: "100%",
      tableLayout: "fixed",
      borderCollapse: "collapse",
    });
    const cols = html(t, "colgroup");
    for (const c of all(tbl, "gridCol"))
      html(cols, "col", { width: px(num(c, "w")) + "px" });
    const props = child(tbl, "tblPr");
    const preset = first(props, "tableStyleId")?.textContent;
    const accent = attr(first(child(scheme, "accent1"), "srgbClr"), "val");
    const primary = /^[a-f\d]{6}$/i.test(accent) ? "#" + accent : "#4472c4";
    for (const [rowIndex, row] of children(tbl, "tr").entries()) {
      const header = preset && rowIndex === 0 && num(props, "firstRow");
      const stripe = preset && num(props, "bandRow") && rowIndex % 2;
      const fallback = header
        ? primary
        : stripe
          ? primary + "33"
          : preset
            ? "white"
            : "transparent";
      const tr = html(t, "tr", { height: px(num(row, "h")) + "px" });
      for (const cell of children(row, "tc")) {
        if (num(cell, "hMerge") || num(cell, "vMerge")) continue;
        const pr = child(cell, "tcPr"),
          td = html(tr, "td", {
            border: "1px solid #aaa",
            backgroundColor: child(pr, "noFill")
              ? "transparent"
              : color(child(pr, "solidFill"), fallback),
            padding: "0",
          });
        td.colSpan = num(cell, "gridSpan", 1);
        td.rowSpan = num(cell, "rowSpan", 1);
        for (const [edge, side] of Object.entries({
          lnL: "Left",
          lnR: "Right",
          lnT: "Top",
          lnB: "Bottom",
        })) {
          const border = child(pr, edge);
          if (border)
            td.style["border" + side] = child(border, "noFill")
              ? "none"
              : px(num(border, "w", 12700)) +
                "px solid " +
                color(child(border, "solidFill"), "#aaa");
        }
        text(td, child(cell, "txBody"), [], "", header ? "white" : "black");
      }
    }
  }
  async function draw(tree, parent, part) {
    for (const shape of children(tree)) {
      if (
        !["sp", "pic", "grpSp", "graphicFrame", "cxnSp"].includes(
          shape.localName,
        )
      )
        continue;
      const ph = placeholder(shape);
      if (ph && part !== slide) continue;
      const base = inherit(shape, layout),
        top = inherit(base || shape, master, true);
      const parents = [base, top].filter(Boolean);
      const xfrm = transform(shape) || parents.map(transform).find(Boolean);
      if (!xfrm) continue;
      const off = child(xfrm, "off"),
        ext = child(xfrm, "ext");
      const x = px(num(off, "x")),
        y = px(num(off, "y")),
        cx = px(num(ext, "cx")),
        cy = px(num(ext, "cy"));
      const g = add(parent, "g", {
        transform:
          "translate(" +
          x +
          " " +
          y +
          ") rotate(" +
          num(xfrm, "rot") / 60000 +
          " " +
          cx / 2 +
          " " +
          cy / 2 +
          ")",
      });
      if (shape.localName === "grpSp") {
        const o = child(xfrm, "chOff"),
          e = child(xfrm, "chExt");
        await draw(
          shape,
          add(g, "g", {
            transform:
              "scale(" +
              (cx / px(num(e, "cx")) || 1) +
              " " +
              (cy / px(num(e, "cy")) || 1) +
              ") translate(" +
              -px(num(o, "x")) +
              " " +
              -px(num(o, "y")) +
              ")",
          }),
          part,
        );
        continue;
      }
      const props = child(shape, "spPr"),
        preset = attr(child(props, "prstGeom"), "prst");
      const ln = child(props, "ln"),
        line = preset === "line" || shape.localName === "cxnSp";
      const paint = {
        fill: fill(props, color(first(shape, "fillRef"), "none")),
        stroke: fill(ln, color(first(shape, "lnRef"), line ? "black" : "none")),
        "stroke-width": px(num(ln, "w", 12700)),
      };
      const geo = add(g, "g", {
        transform:
          "translate(" +
          (num(xfrm, "flipH") ? cx : 0) +
          " " +
          (num(xfrm, "flipV") ? cy : 0) +
          ") scale(" +
          (num(xfrm, "flipH") ? -1 : 1) +
          " " +
          (num(xfrm, "flipV") ? -1 : 1) +
          ")",
      });
      const custom = first(props, "pathLst");
      if (custom) {
        for (const path of children(custom, "path")) {
          const sx = cx / (num(path, "w") || num(ext, "cx")),
            sy = cy / (num(path, "h") || num(ext, "cy"));
          const commands = children(path).map((op) => {
            const cmd = {
              moveTo: "M",
              lnTo: "L",
              cubicBezTo: "C",
              quadBezTo: "Q",
              close: "Z",
            }[op.localName];
            return cmd
              ? cmd +
                  children(op, "pt")
                    .map((pt) => num(pt, "x") * sx + " " + num(pt, "y") * sy)
                    .join(" ")
              : "";
          });
          add(geo, "path", { ...paint, d: commands.join(" ") });
        }
      } else if (line) add(geo, "line", { x2: cx, y2: cy, ...paint });
      else if (preset === "ellipse")
        add(geo, "ellipse", {
          cx: cx / 2,
          cy: cy / 2,
          rx: cx / 2,
          ry: cy / 2,
          ...paint,
        });
      else if (["triangle", "diamond"].includes(preset))
        add(geo, "polygon", {
          points:
            preset === "triangle"
              ? `${cx / 2},0 ${cx},${cy} 0,${cy}`
              : `${cx / 2},0 ${cx},${cy / 2} ${cx / 2},${cy} 0,${cy / 2}`,
          ...paint,
        });
      else
        add(geo, "rect", {
          width: cx,
          height: cy,
          rx: preset === "roundRect" ? Math.min(cx, cy) / 6 : 0,
          ...paint,
        });
      await image(geo, shape, part, cx, cy);
      const body = child(shape, "txBody"),
        tbl = first(shape, "tbl");
      if ((body || tbl) && cx && cy) {
        const surface = add(g, "foreignObject", { width: cx, height: cy });
        if (tbl) table(surface, tbl, cx, cy);
        else
          text(
            surface,
            body,
            parents,
            attr(ph, "type") || attr(placeholder(base), "type"),
          );
      }
    }
  }
  for (const part of parts.reverse()) {
    if (
      part === master &&
      [slide, layout].some(
        (p) => attr(p?.doc.documentElement, "showMasterSp") === "0",
      )
    )
      continue;
    await draw(first(part.doc, "spTree"), svg, part);
  }
  return svg;
}
