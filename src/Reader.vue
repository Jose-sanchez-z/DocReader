<script setup>
import {
  ref,
  computed,
  watch,
  onMounted,
  defineAsyncComponent,
  shallowRef,
  onBeforeUnmount,
  nextTick,
} from "vue";
import {
  ArrowLeft,
  Search,
  List,
  Bookmark,
  Star,
  MoreHorizontal,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Moon,
  Copy,
} from "lucide-vue-next";
import ReaderPanel from "./components/ReaderPanel.vue";
import Sheet from "./readers/sheet/Sheet.vue";
import ThumbnailStrip from "./readers/ThumbnailStrip.vue";
import { renderFrame } from "./readers/frame";
import { createSelection } from "./core/selection";
import { createGestures } from "./core/gestures";
import { continuous } from "./readers/pdf/Continuous";

import { share, awake } from "./native";
const CodeViewer = defineAsyncComponent(
  () => import("./readers/code/CodeViewer.vue"),
);
const props = defineProps({
  model: Object,
  record: Object,
  privateMode: Boolean,
});
const emit = defineEmits(["back", "save", "private", "message"]);
const rec = computed(() => props.record),
  model = props.model;
const scroll = ref(),
  body = ref(),
  sheet = ref(),
  panel = ref(""),
  bars = ref(true),
  page = ref(0),
  zoom = ref(1),
  night = ref(false);
const html = ref(""),
  selected = ref(null);
let serial = 0,
  ready = false;
const label = computed(() =>
  model.kind === "sheet"
    ? model.sheets[page.value].name
    : page.value + 1 + " / " + model.count,
);
const initial = rec.value.position;
const isSource = ref(
  model.kind === "code" || (!!initial.source && model.source != null),
);
const wrap = ref(initial.wrap ?? ["txt", "log"].includes(rec.value.ext));
const dark = ref(initial.dark ?? true),
  notes = ref(""),
  cover = ref("");
const crop = ref(!!initial.crop),
  flow = ref(!!initial.flow),
  theme = ref(initial.theme || "Original");
const paged = ref(!!initial.paged),
  columns = ref(1),
  column = ref(0),
  thumbnails = ref(false);
const code = shallowRef(),
  rendering = ref(false);
let embedded, stream;
const wordFlow = () => embedded && flow.value && model.kind === "docx";
const target = () =>
  wordFlow()
    ? embedded.children[page.value]
    : embedded || stream?.pages[page.value] || body.value;
const frameZoom = () =>
  Number(embedded?.ownerDocument.defaultView.frameElement.style.zoom) || 1;
const pageOffset = () =>
  wordFlow()
    ? target().offsetTop * frameZoom()
    : stream?.pages[page.value]?.offsetTop || 0;
const highlightsForPage = () =>
  target()?.ownerDocument?.defaultView?.CSS?.highlights;
const { rangeAt, highlights, selection, clean, copyEvent } = createSelection({
  target,
  highlightsForPage,
  rec,
  page,
  code,
});
function textAnchor() {
  if (!target() || stream || !document.caretRangeFromPoint) return {};
  if (embedded) {
    const range = embedded.ownerDocument.caretRangeFromPoint(
      32,
      scroll.value.scrollTop + 32,
    );
    if (model.cfi && range)
      try {
        return {
          cfi: model.cfi(page.value, range),
          width: scroll.value.clientWidth,
        };
      } catch {}
    return {};
  }
  const bounds = scroll.value.getBoundingClientRect();
  const caret = document.caretRangeFromPoint(
    bounds.left + Math.min(48, bounds.width / 3),
    bounds.top + 12,
  );
  if (
    !caret ||
    caret.startContainer.nodeType !== Node.TEXT_NODE ||
    !target().contains(caret.startContainer)
  )
    return {};
  const path = [];
  for (
    let node = caret.startContainer;
    node !== body.value;
    node = node.parentNode
  ) {
    path.unshift(
      Array.prototype.indexOf.call(node.parentNode.childNodes, node),
    );
  }
  return {
    path,
    offset: caret.startOffset,
    gap: caret.getBoundingClientRect().top - bounds.top,
    width: bounds.width,
  };
}
function alignText(dest) {
  if (
    !dest.path ||
    !body.value ||
    embedded ||
    stream ||
    (dest.width === scroll.value.clientWidth && dest.zoom === zoom.value)
  )
    return;
  let node = body.value;
  for (const index of dest.path) node = node?.childNodes[index];
  if (node?.nodeType !== Node.TEXT_NODE) return;
  const range = target().ownerDocument.createRange();
  range.setStart(node, Math.min(node.length, dest.offset));
  range.collapse(true);
  scroll.value.scrollTop +=
    range.getBoundingClientRect().top -
    scroll.value.getBoundingClientRect().top -
    dest.gap;
}
function savePosition() {
  if (!ready) return;
  const el = scroll.value;
  if (stream) {
    const index = stream.current();
    if (index !== page.value) {
      page.value = index;
      highlights();
    }
  }
  if (wordFlow()) {
    const y = (el.scrollTop + 32) / frameZoom();
    let index = page.value;
    while (index > 0 && embedded.children[index].offsetTop > y) index--;
    while (
      index + 1 < model.count &&
      embedded.children[index + 1].offsetTop <= y
    )
      index++;
    if (index !== page.value) {
      page.value = index;
      highlights();
    }
  }
  const sheetOrCode = code.value || sheet.value;
  const slot = stream?.pages[page.value];
  const pos = sheetOrCode?.position() || {
    top: Math.max(0, el.scrollTop - pageOffset()),
    left: el.scrollLeft,
    ...textAnchor(),
  };
  rec.value.position = {
    page: page.value,
    ...pos,
    zoom: zoom.value,
    night: night.value,
    wrap: wrap.value,
    dark: dark.value,
    source: isSource.value,
    flow: flow.value,
    crop: crop.value,
    paged: paged.value,
    column: column.value,
    theme: theme.value,
  };
  const extent =
    sheetOrCode?.extent() ??
    (slot?.offsetHeight || el.scrollHeight) - el.clientHeight;
  rec.value.progress = Math.min(
    100,
    Math.round(
      ((page.value +
        (paged.value
          ? (column.value + 1) / columns.value
          : extent > 0
            ? Math.min(1, pos.top / extent)
            : 1)) /
        model.count) *
        100,
    ),
  );
  emit("save");
}
function setColumn(index) {
  const doc = embedded?.ownerDocument;
  if (!doc) return;
  const width = doc.documentElement.clientWidth;
  columns.value = Math.max(
    1,
    Math.round(doc.documentElement.scrollWidth / width),
  );
  column.value = Math.max(0, Math.min(columns.value - 1, index));
  doc.documentElement.scrollLeft = column.value * width;
  savePosition();
}
function step(dir) {
  if (
    !isSource.value &&
    paged.value &&
    model.kind === "epub" &&
    column.value + dir >= 0 &&
    column.value + dir < columns.value
  )
    setColumn(column.value + dir);
  else go({ page: page.value + dir, column: dir < 0 ? Infinity : 0 });
}
function clear() {
  stream?.dispose();
  stream = undefined;
  embedded = null;
  globalThis.CSS?.highlights?.delete("match");
}
async function go(dest = {}) {
  const id = ++serial;
  clear();
  ready = false;
  rendering.value = true;
  selected.value = null;
  if (dest.id && dest.zoom) zoom.value = dest.zoom;
  if (dest.source != null && model.source != null)
    isSource.value = dest.source || model.kind === "code";
  page.value = Math.max(0, Math.min(model.count - 1, dest.page ?? 0));
  panel.value = "";
  try {
    if (model.page && !isSource.value)
      html.value = await model.page(page.value);
    await nextTick();
    if (id !== serial) return;
    const el = scroll.value,
      width = el.clientWidth;
    if (isSource.value) {
      if (!code.value) {
        pendingCode = dest;
        return;
      }
      code.value.restore(dest);
    } else if (sheet.value) {
      if (dest.row != null) sheet.value.go(dest.row, dest.col);
      else sheet.value.restore(dest);
    } else {
      if (model.kind === "pdf") {
        if (flow.value) {
          const run = await continuous(
            model,
            el,
            body.value,
            page.value,
            zoom.value,
            crop.value,
            (e) => {
              if (id === serial) emit("message", e.message);
            },
          );
          if (id !== serial) {
            run?.dispose();
            return;
          }
          stream = run;
        } else {
          const host = document.createElement("div");
          host.className = "pdf-paper";
          body.value.replaceChildren(host);
          await model.draw(page.value, host, width, zoom.value, crop.value);
        }
      } else if (model.layout) {
        const inner = await renderFrame(
          body.value,
          model,
          page.value,
          width,
          zoom.value,
          theme.value,
          paged.value,
          flow.value,
        );
        if (id !== serial || !inner) return;
        embedded = inner;
        const doc = inner.ownerDocument;
        doc.addEventListener("click", tapped);
        doc.addEventListener("selectionchange", remember);
        doc.addEventListener("copy", copyEvent);
        bindGestures(doc);
        if (paged.value) setColumn(dest.column || 0);
        else {
          column.value = 0;
          columns.value = 1;
        }
      } else if (model.slide) {
        const slide = await model.slide(page.value);
        if (id !== serial) return;
        body.value.replaceChildren(slide.svg);
        notes.value = slide.note;
      }
      if (id !== serial) return;
      await Promise.all(
        [...body.value.querySelectorAll("img")].map((img) =>
          img.decode().catch(() => {}),
        ),
      );
      if (id !== serial) return;
      const base = pageOffset();
      el.scrollTo(dest.left || 0, base + (dest.top || 0));
      alignText(dest);
      const anchor =
        dest.anchor && target().querySelector("#" + CSS.escape(dest.anchor));
      let range =
        dest.start != null ? rangeAt(dest.start, dest.length || 1) : null;
      if (
        !range &&
        dest.cfi &&
        embedded &&
        model.locate &&
        (dest.zoom !== zoom.value ||
          dest.width !== width ||
          dest.paged !== paged.value)
      )
        try {
          range = model.locate(dest.cfi, embedded.ownerDocument);
        } catch {}
      const focus = range || anchor;
      if (focus) {
        const rect = focus.getBoundingClientRect();
        if (embedded && paged.value)
          setColumn(
            Math.floor(
              (rect.left + embedded.ownerDocument.documentElement.scrollLeft) /
                width,
            ),
          );
        else if (embedded) el.scrollTop = rect.top * frameZoom() - 32;
        else el.scrollTop += rect.top - el.getBoundingClientRect().top - 40;
        if (dest.length && !dest.id && range && highlightsForPage())
          highlightsForPage().set("match", new Highlight(range));
      }
    }
    if (id !== serial) return;
    highlights();
    ready = true;
    savePosition();
  } catch (e) {
    if (id === serial) emit("message", e.message || "Error de lectura.");
  } finally {
    if (id === serial) rendering.value = false;
  }
}
let pendingCode;
watch(code, (v) => {
  if (v) {
    v.restore(pendingCode || rec.value.position);
    ready = true;
    pendingCode = null;
  }
});
function switchView() {
  isSource.value = !isSource.value;
  go({ page: 0, source: isSource.value });
}
function refresh() {
  go({ ...rec.value.position, page: page.value });
}
async function resizeZoom(delta) {
  const pos = { ...rec.value.position };
  zoom.value = Math.min(
    4,
    Math.max(0.7, Math.round((zoom.value + delta) * 10) / 10),
  );
  const factor = zoom.value / (pos.zoom || 1);
  pos.top = (pos.top || 0) * factor;
  pos.left = (pos.left || 0) * factor;
  await go(pos);
}
function removeMark(id) {
  rec.value.marks = rec.value.marks.filter((x) => x.id !== id);
  highlights();
  emit("save");
}
function mark(quote = false) {
  const sel = quote ? selection() || selected.value : null;
  if (quote && !sel)
    return emit("message", "Selecciona primero el texto que quieras guardar.");
  rec.value.marks.push({
    ...rec.value.position,
    ...sel,
    id: crypto.randomUUID(),
    label: sel ? clean(sel) : "Marcador · " + label.value,
  });
  highlights();
  emit("save");
  emit("message", sel ? "Cita guardada" : "Marcador guardado");
}
async function send(action) {
  try {
    const sel = selection() || selected.value;
    const text =
      sheet.value?.selection() ??
      (isSource.value && !sel
        ? (model.source ?? model.text())
        : sel
          ? clean(sel)
          : model.text
            ? await model.text(page.value)
            : "");
    if (action === "copy") {
      await navigator.clipboard.writeText(text);
      emit("message", "Texto copiado");
    } else await share(text.trim(), target()?.querySelector("canvas"));
  } catch (e) {
    emit("message", e.message);
  }
}
function tapped(e) {
  if (e.target.closest(".copy-block") && model.kind === "markdown") {
    navigator.clipboard
      .writeText(e.target.parentElement.querySelector("code").textContent)
      .then(
        () => emit("message", "Bloque copiado"),
        () => emit("message", "No se pudo copiar."),
      );
    return;
  }
  if (isSource.value || sheet.value) {
    selected.value = null;
    return;
  }
  const link = e.target.closest("a");
  if (link) {
    e.preventDefault();
    const href = link.getAttribute("href") || "";
    const m = /^#folio-page-(\d+)~(.*)$/.exec(href);
    if (m) go({ page: +m[1], anchor: decodeURIComponent(m[2]) });
    else if (href.startsWith("#"))
      go({ page: page.value, anchor: href.slice(1) });
    return;
  }
  if (!selection()) selected.value = null;
  if (selection() || e.target.closest("button,summary,input")) return;
  if (embedded) {
    bars.value = !bars.value;
    return;
  }
  if (e.clientY > innerHeight * 0.24 && e.clientY < innerHeight * 0.76)
    bars.value = !bars.value;
}
function back() {
  if (panel.value) {
    panel.value = "";
    return;
  }
  if (thumbnails.value) {
    thumbnails.value = false;
    return;
  }
  if (!bars.value) {
    bars.value = true;
    return;
  }
  savePosition();
  emit("back");
}
function visible() {
  awake(!document.hidden);
  if (document.hidden) savePosition();
}
function remember() {
  const s = selection();
  if (s) selected.value = s;
}
let gestureCleanup;
const bindGestures = createGestures({
  isSource,
  model,
  zoom,
  paged,
  body,
  resizeZoom,
  selection,
  step,
});
let lastWidth = 0;
const observer = new ResizeObserver(() => {
  if (!scroll.value) return;
  const width = scroll.value.clientWidth;
  if (
    lastWidth &&
    width !== lastWidth &&
    ready &&
    (model.kind === "pdf" || model.layout)
  )
    go({ ...rec.value.position });
  lastWidth = width;
});
onMounted(() => {
  const p = rec.value.position;
  zoom.value = p.zoom || 1;
  night.value = !!p.night;
  gestureCleanup = bindGestures(scroll.value);
  model
    .cover?.()
    .then((url) => (cover.value = url))
    .catch(() => {});
  go(p);
  observer.observe(scroll.value);
  visible();
  document.addEventListener("visibilitychange", visible);
  document.addEventListener("selectionchange", remember);
});
onBeforeUnmount(() => {
  clear();
  gestureCleanup?.();
  ++serial;
  observer.disconnect();
  awake(false);
  CSS.highlights?.delete("citations");
  document.removeEventListener("visibilitychange", visible);
  document.removeEventListener("selectionchange", remember);
});
defineExpose({ back });
</script>
<template>
  <section class="reader" :class="{ immersive: !bars, night }">
    <header class="reader-head" v-show="bars">
      <button aria-label="Volver" @click="back"><ArrowLeft /></button>
      <div class="reader-title">
        <small>
          {{ record.ext.toUpperCase() }} {{ privateMode ? " · PRIVADO" : "" }}
        </small>
        <b>{{ record.name }}</b>
      </div>
      <button
        aria-label="Fijar"
        :class="{ active: record.pinned }"
        @click="
          record.pinned = !record.pinned;
          emit('save');
        "
      >
        <Star />
      </button>
      <button aria-label="Buscar en el documento" @click="panel = 'Buscar'">
        <Search />
      </button>
      <button aria-label="Índice y marcadores" @click="panel = 'Índice'">
        <List />
      </button>
      <button aria-label="Opciones" @click="panel = 'Opciones'">
        <MoreHorizontal />
      </button>
    </header>
    <div
      ref="scroll"
      class="reader-scroll"
      @scroll="savePosition"
      @click="tapped"
      @copy="copyEvent"
    >
      <CodeViewer
        v-if="isSource"
        ref="code"
        :source="model.source"
        :document="model.document"
        @message="emit('message', $event)"
        :ext="record.ext"
        :dark="dark"
        :zoom="zoom"
        :wrap="wrap"
        @move="savePosition"
      />
      <Sheet
        v-else-if="model.kind === 'sheet'"
        :key="page"
        :zoom="zoom"
        ref="sheet"
        :sheet="model.sheets[page]"
        @move="savePosition"
      />
      <div v-else-if="model.kind === 'pdf'" ref="body" class="pdf-host"></div>
      <div v-else-if="model.layout" ref="body" class="frame-host"></div>
      <div
        v-else-if="model.slide"
        class="slide-stage"
        :style="{ width: zoom * 100 + '%' }"
      >
        <div ref="body" class="slide-image"></div>
      </div>
      <article
        v-else
        ref="body"
        class="prose"
        :style="{ fontSize: 18 * zoom + 'px' }"
        v-html="html"
      ></article>
    </div>
    <div v-if="rendering" class="rendering" role="status">
      Preparando vista…
    </div>
    <footer v-show="bars" class="reader-foot">
      <ThumbnailStrip
        v-if="thumbnails"
        :model="model"
        :page="page"
        @navigate="go"
      />
      <div class="chips tools">
        <button
          v-if="model.source != null && model.kind !== 'code'"
          @click="switchView"
        >
          {{ isSource ? "Vista previa" : "Código fuente" }}
        </button>
        <template v-if="isSource">
          <button
            :class="{ active: wrap }"
            @click="
              wrap = !wrap;
              savePosition();
            "
          >
            Ajustar líneas
          </button>
          <button @click="panel = 'Ir a línea'">Ir a línea</button>
          <button @click="send('copy')">Copiar código</button>
        </template>
        <button
          v-if="model.slide || model.kind === 'pdf'"
          :class="{ active: thumbnails }"
          @click="thumbnails = !thumbnails"
        >
          Miniaturas
        </button>
        <button v-if="model.slide && notes" @click="panel = 'Notas del orador'">
          Notas
        </button>
        <button
          v-if="model.kind === 'pdf'"
          :class="{ active: crop }"
          @click="
            crop = !crop;
            refresh();
          "
        >
          Recortar márgenes
        </button>
        <button
          v-if="model.kind === 'pdf' || model.kind === 'docx'"
          :class="{ active: flow }"
          @click="
            flow = !flow;
            refresh();
          "
        >
          Continuo
        </button>
        <template v-if="model.kind === 'epub'">
          <button
            @click="
              paged = !paged;
              refresh();
            "
          >
            {{ paged ? "Por páginas" : "Continuo" }}
          </button>
          <button
            v-for="t in ['Original', 'Claro', 'Sepia', 'Oscuro']"
            :class="{ active: theme === t }"
            @click="
              theme = t;
              refresh();
            "
          >
            {{ t }}
          </button>
        </template>
        <button
          v-if="!isSource && model.kind !== 'sheet'"
          @click="
            zoom = 1;
            refresh();
          "
        >
          Ajustar ancho
        </button>
        <button
          v-if="!isSource && model.kind !== 'sheet'"
          @click="bars = false"
        >
          Pantalla completa
        </button>
      </div>
      <div v-if="!isSource && model.kind === 'sheet'" class="chips">
        <button
          v-for="(s, i) in model.sheets"
          :class="{ active: i === page }"
          @click="go({ page: i })"
        >
          {{ s.name }}
        </button>
      </div>
      <input
        v-if="model.count > 1 && !isSource"
        aria-label="Salto rápido"
        type="range"
        min="0"
        :max="model.count - 1"
        :value="page"
        @change="go({ page: +$event.target.value })"
      />
      <div class="row">
        <button
          aria-label="Anterior"
          v-if="!isSource"
          :disabled="page === 0 && column === 0"
          @click="step(-1)"
        >
          <ChevronLeft />
        </button>
        <span>{{
          isSource
            ? record.ext.toUpperCase()
            : paged
              ? column + 1 + "/" + columns
              : label
        }}</span>
        <button
          aria-label="Siguiente"
          v-if="!isSource"
          :disabled="page === model.count - 1 && column === columns - 1"
          @click="step(1)"
        >
          <ChevronRight />
        </button>
        <i></i>

        <button aria-label="Reducir" @click="resizeZoom(-0.1)">
          <Minus />
        </button>
        <button aria-label="Ampliar" @click="resizeZoom(0.1)">
          <Plus />
        </button>
        <button
          aria-label="Modo nocturno"
          @click="
            isSource ? (dark = !dark) : (night = !night);
            savePosition();
          "
        >
          <Moon />
        </button>
        <button aria-label="Marcar posición actual" @click="mark()">
          <Bookmark />
        </button>
        <button
          aria-label="Copia limpia"
          @pointerdown.prevent
          @click="send('copy')"
        >
          <Copy />
        </button>
      </div>
    </footer>
    <ReaderPanel
      v-if="panel"
      v-model:panel="panel"
      :record="record"
      :model="model"
      :code="code"
      :private-mode="privateMode"
      :cover="cover"
      :notes="notes"
      @go="go"
      @mark="mark"
      @remove="removeMark"
      @share="send('share')"
      @private="emit('private')"
      @message="emit('message', $event)"
    />
  </section>
</template>
