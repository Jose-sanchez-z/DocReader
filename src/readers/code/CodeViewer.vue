<script setup>
import { ref, onMounted, onBeforeUnmount, watch } from "vue";
import { EditorView, lineNumbers, highlightActiveLine } from "@codemirror/view";
import { Compartment, EditorState, Text } from "@codemirror/state";
import {
  LanguageDescription,
  StreamLanguage,
  foldGutter,
  syntaxHighlighting,
  defaultHighlightStyle,
} from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { oneDark } from "@codemirror/theme-one-dark";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { SearchCursor } from "@codemirror/search";
import "@fontsource/jetbrains-mono/latin-400.css";
const props = defineProps({
  source: String,
  document: Object,
  ext: String,
  wrap: Boolean,
  dark: Boolean,
  zoom: Number,
});
const emit = defineEmits(["move", "message"]);
const root = ref(),
  theme = new Compartment(),
  wrapping = new Compartment(),
  syntax = new Compartment();
let view;
const appearance = () =>
  props.dark ? oneDark : syntaxHighlighting(defaultHighlightStyle);
const wrap = () => (props.wrap ? EditorView.lineWrapping : []);
watch(
  () => props.wrap,
  () => view.dispatch({ effects: wrapping.reconfigure(wrap()) }),
);
watch(
  () => props.dark,
  () => view.dispatch({ effects: theme.reconfigure(appearance()) }),
);
watch(
  () => props.zoom,
  () => view.requestMeasure(),
);
async function grammar(ext) {
  if (["ini", "env", "properties"].includes(ext))
    return StreamLanguage.define(properties);
  if (ext === "bat" || ext === "log")
    return StreamLanguage.define({
      token(s) {
        if (s.match(/^(?:rem\b|::).*/i)) return "comment";
        if (
          s.match(
            /^(?:if|set|for|echo|goto|call|exit|else|not|error|warn|info|debug|fatal)\b/i,
          )
        )
          return "keyword";
        if (s.match(/^%[^%]+%/)) return "variableName";
        if (s.match(/^\d+/)) return "number";
        s.next();
        return null;
      },
    });
  const lang = LanguageDescription.matchFilename(languages, "file." + ext);
  return lang ? lang.load() : [];
}
onMounted(() => {
  view = new EditorView({
    parent: root.value,
    doc: props.document ?? Text.of(props.source.split("\n")),
    extensions: [
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      EditorView.contentAttributes.of({
        tabindex: "0",
        "aria-label": "Código fuente",
      }),
      lineNumbers(),
      highlightActiveLine(),
      foldGutter(),
      syntax.of([]),
      theme.of(appearance()),
      wrapping.of(wrap()),
      EditorView.domEventHandlers({
        scroll() {
          emit("move");
        },
      }),
    ],
  });
  if (view.state.doc.length <= 5_000_000)
    grammar(props.ext)
      .then((lang) => view?.dispatch({ effects: syntax.reconfigure(lang) }))
      .catch(() => emit("message", "No se pudo cargar el resaltado."));
});
onBeforeUnmount(() => {
  view?.destroy();
  view = null;
});
function position() {
  const el = view.scrollDOM,
    block = view.lineBlockAtHeight(el.scrollTop);
  return {
    top: el.scrollTop,
    left: el.scrollLeft,
    offset: block.from,
    gap: el.scrollTop - block.top,
  };
}
function restore(dest) {
  const doc = view.state.doc;
  const from = Math.min(
    doc.length,
    dest.line
      ? doc.line(Math.max(1, Math.min(dest.line, doc.lines))).from
      : (dest.start ?? dest.offset ?? 0),
  );
  const selection = {
    anchor: from,
    head: Math.min(doc.length, from + (dest.length || 0)),
  };
  view.dispatch({
    selection,
    effects: EditorView.scrollIntoView(from, {
      y: dest.start != null ? "center" : "start",
      yMargin: 0,
    }),
  });
  if (dest.start == null && !dest.line)
    requestAnimationFrame(() => {
      if (view)
        view.scrollDOM.scrollTo(
          dest.left || 0,
          view.lineBlockAt(from).top + (dest.gap || 0),
        );
    });
}
function find(q) {
  const doc = view.state.doc,
    cursor = new SearchCursor(doc, q, 0, doc.length, (x) =>
      x.toLocaleLowerCase(),
    ),
    results = [];
  while (results.length < 100 && !cursor.next().done) {
    const { from, to } = cursor.value,
      l = doc.lineAt(from);
    results.push({
      page: 0,
      start: from,
      length: to - from,
      label:
        "Línea " +
        l.number +
        " · " +
        l.text.slice(Math.max(0, from - l.from - 20), from - l.from + 50),
    });
  }
  return results;
}
function selection() {
  if (!view) return;
  const s = window.getSelection();
  if (
    s?.rangeCount &&
    !s.isCollapsed &&
    view.contentDOM.contains(s.anchorNode) &&
    view.contentDOM.contains(s.focusNode)
  ) {
    const range = s.getRangeAt(0);
    const start = view.posAtDOM(range.startContainer, range.startOffset),
      end = view.posAtDOM(range.endContainer, range.endOffset);
    return {
      code: true,
      start,
      length: end - start,
      quote: view.state.sliceDoc(start, end),
    };
  }
  const r = view.state.selection.main;
  if (!r.empty)
    return {
      code: true,
      start: r.from,
      length: r.to - r.from,
      quote: view.state.sliceDoc(r.from, r.to),
    };
}
defineExpose({
  position,
  restore,
  find,
  selection,
  extent: () => view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight,
});
</script>
<template>
  <article
    ref="root"
    class="code-panel"
    :class="{ dark }"
    :style="{ fontSize: 15 * zoom + 'px' }"
  ></article>
</template>
<style scoped>
.code-panel,
.code-panel :deep(.cm-editor) {
  height: 100%;
  background: white;
  color: #18202d;
}
.code-panel :deep(.cm-scroller) {
  font-family: "JetBrains Mono", monospace;
  line-height: 1.6;
}
.code-panel :deep(.cm-content) {
  padding: 14px 0 60px;
}
.code-panel :deep(.cm-line) {
  padding: 0 14px;
}
.code-panel :deep(.cm-editor.cm-focused) {
  outline: none;
}
.code-panel.dark :deep(.cm-editor) {
  background: #20242d;
  color: #d7dce6;
}
</style>
