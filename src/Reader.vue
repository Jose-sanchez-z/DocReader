<script setup>
import {
  ref,
  computed,
  watch,
  onMounted,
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
  Share2,
  X,
  Highlighter,
  Lock,
  BookOpen,
  Trash2,
} from "lucide-vue-next";
import Sheet from "./Sheet.vue";
import { share, awake } from "./native";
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
const query = ref(""),
  results = ref([]),
  searching = ref(false),
  searched = ref(false),
  html = ref(""),
  selected = ref(null);
let serial = 0,
  searchId = 0,
  ready = false,
  disposed = false;
const label = computed(() =>
  model.kind === "sheet"
    ? model.sheets[page.value].name
    : page.value + 1 + " / " + model.count,
);
function nodeList() {
  const walker = document.createTreeWalker(body.value, NodeFilter.SHOW_TEXT),
    nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  return nodes;
}
function rangeAt(start, length) {
  if (!body.value || start == null || !length) return;
  const range = new Range();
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
  if (!globalThis.CSS?.highlights) return;
  const ranges = rec.value.marks
    .filter((m) => m.page === page.value && m.length)
    .map((m) => rangeAt(m.start, m.length))
    .filter(Boolean);
  CSS.highlights.set("citations", new Highlight(...ranges));
}
function selection() {
  const s = window.getSelection();
  if (
    !s?.rangeCount ||
    s.isCollapsed ||
    !body.value?.contains(s.anchorNode) ||
    !body.value.contains(s.focusNode)
  )
    return;
  const r = s.getRangeAt(0),
    prefix = r.cloneRange();
  prefix.selectNodeContents(body.value);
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
function textAnchor() {
  if (!body.value || !document.caretRangeFromPoint) return {};
  const bounds = scroll.value.getBoundingClientRect();
  const caret = document.caretRangeFromPoint(
    bounds.left + Math.min(48, bounds.width / 3),
    bounds.top + 12,
  );
  if (
    !caret ||
    caret.startContainer.nodeType !== Node.TEXT_NODE ||
    !body.value.contains(caret.startContainer)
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
    (dest.width === scroll.value.clientWidth && dest.zoom === zoom.value)
  )
    return;
  let node = body.value;
  for (const index of dest.path) node = node?.childNodes[index];
  if (node?.nodeType !== Node.TEXT_NODE) return;
  const range = new Range();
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
  const pos = sheet.value?.position() || {
    top: el.scrollTop,
    left: el.scrollLeft,
    ...textAnchor(),
  };
  rec.value.position = {
    page: page.value,
    ...pos,
    zoom: zoom.value,
    night: night.value,
  };
  const extent =
    model.kind === "sheet"
      ? (model.sheets[page.value].rows + 1) * 36 - el.clientHeight
      : el.scrollHeight - el.clientHeight;
  rec.value.progress = Math.min(
    100,
    Math.round(
      ((page.value + (extent > 0 ? Math.min(1, pos.top / extent) : 1)) /
        model.count) *
        100,
    ),
  );
  emit("save");
}
async function go(dest = {}) {
  const id = ++serial;
  globalThis.CSS?.highlights?.delete("match");
  ready = false;
  selected.value = null;
  page.value = Math.max(0, Math.min(model.count - 1, dest.page ?? 0));
  panel.value = "";
  bars.value = true;
  try {
    if (model.page) {
      const next = await model.page(page.value);
      if (id !== serial) return;
      html.value = next;
    }
    if (id !== serial) return;
    await nextTick();
    if (model.kind === "pdf") {
      const host = document.createElement("div");
      host.className = "pdf-paper";
      body.value.replaceChildren(host);
      await model.draw(page.value, host, scroll.value.clientWidth, zoom.value);
    }
    if (id !== serial) return;
    if (sheet.value) {
      if (dest.row != null) sheet.value.go(dest.row, dest.col);
      else sheet.value.restore(dest);
    } else {
      await Promise.all(
        [...body.value.querySelectorAll("img")].map((img) =>
          img.decode().catch(() => {}),
        ),
      );
      if (id !== serial) return;
      scroll.value.scrollTo(dest.left || 0, dest.top || 0);
      alignText(dest);
      if (dest.anchor)
        body.value
          .querySelector("#" + CSS.escape(dest.anchor))
          ?.scrollIntoView({ block: "start" });
      if (dest.start != null) {
        const range = rangeAt(dest.start, dest.length || 1);
        if (range) {
          const y =
            range.getBoundingClientRect().top -
            scroll.value.getBoundingClientRect().top;
          scroll.value.scrollTop += y - 40;
          if (!dest.id && globalThis.CSS?.highlights)
            CSS.highlights.set("match", new Highlight(range));
        }
      }
    }
    highlights();
    ready = true;
    savePosition();
  } catch (e) {
    if (id === serial)
      emit("message", e.message || "No se pudo mostrar la página.");
  }
}
async function search() {
  const id = ++searchId,
    q = query.value.trim().toLocaleLowerCase();
  results.value = [];
  searched.value = false;
  searching.value = !!q;
  if (!q) return;
  try {
    let found = [];
    if (model.find) found = model.find(q);
    else
      for (let i = 0; i < model.count && found.length < 100; i++) {
        const text = await model.text(i);
        if (id !== searchId || disposed) return;
        const lower = text.toLocaleLowerCase();
        for (
          let n = lower.indexOf(q);
          n >= 0 && found.length < 100;
          n = lower.indexOf(q, n + q.length)
        ) {
          found.push({
            page: i,
            start: n,
            length: q.length,
            label: text.slice(Math.max(0, n - 20), n + q.length + 38),
          });
        }
      }
    if (id === searchId) {
      results.value = found;
      searched.value = true;
    }
  } catch (e) {
    emit("message", e.message);
  } finally {
    if (id === searchId) searching.value = false;
  }
}
watch(query, () => {
  ++searchId;
  results.value = [];
  searched.value = false;
  searching.value = false;
});
async function resizeZoom(delta) {
  const pos = { ...rec.value.position };
  zoom.value = Math.min(
    2.4,
    Math.max(0.7, Math.round((zoom.value + delta) * 10) / 10),
  );
  await go(pos);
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
    const text = sel
      ? clean(sel)
      : model.text
        ? await model.text(page.value)
        : "";
    if (action === "copy") {
      await navigator.clipboard.writeText(text);
      emit("message", "Texto copiado");
    } else await share(text.trim(), body.value?.querySelector("canvas"));
  } catch (e) {
    emit("message", e.message);
  }
}
function tapped(e) {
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
  if (e.clientY > innerHeight * 0.24 && e.clientY < innerHeight * 0.76)
    bars.value = !bars.value;
}
function back() {
  if (panel.value) {
    panel.value = "";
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
let lastWidth = 0;
const observer = new ResizeObserver(() => {
  if (!scroll.value) return;
  const width = scroll.value.clientWidth;
  if (lastWidth && width !== lastWidth && ready && model.kind === "pdf")
    go({ ...rec.value.position });
  lastWidth = width;
});
onMounted(() => {
  const p = rec.value.position;
  zoom.value = p.zoom || 1;
  night.value = !!p.night;
  go(p);
  observer.observe(scroll.value);
  visible();
  document.addEventListener("visibilitychange", visible);
  document.addEventListener("selectionchange", remember);
});
onBeforeUnmount(() => {
  disposed = true;
  ++serial;
  ++searchId;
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
      <Sheet
        v-if="model.kind === 'sheet'"
        ref="sheet"
        :sheet="model.sheets[page]"
        @move="savePosition"
      />
      <div v-else-if="model.kind === 'pdf'" ref="body" class="pdf-host"></div>
      <article
        v-else
        ref="body"
        class="prose"
        :style="{ fontSize: 18 * zoom + 'px' }"
        v-html="html"
      ></article>
    </div>
    <footer v-show="bars" class="reader-foot">
      <div v-if="model.kind === 'sheet'" class="chips">
        <button
          v-for="(s, i) in model.sheets"
          :class="{ active: i === page }"
          @click="go({ page: i })"
        >
          {{ s.name }}
        </button>
      </div>
      <input
        v-if="model.count > 1"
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
          :disabled="page === 0"
          @click="go({ page: page - 1 })"
        >
          <ChevronLeft />
        </button>
        <span>{{ label }}</span>
        <button
          aria-label="Siguiente"
          :disabled="page === model.count - 1"
          @click="go({ page: page + 1 })"
        >
          <ChevronRight />
        </button>
        <i></i>
        <template v-if="model.kind !== 'sheet'">
          <button aria-label="Reducir" @click="resizeZoom(-0.1)">
            <Minus />
          </button>
          <button aria-label="Ampliar" @click="resizeZoom(0.1)">
            <Plus />
          </button>
        </template>
        <button
          aria-label="Modo nocturno"
          @click="
            night = !night;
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
    <div v-if="panel" class="scrim" @click.self="panel = ''">
      <aside class="drawer">
        <header class="row">
          <h2>{{ panel }}</h2>
          <i></i>
          <button aria-label="Cerrar" @click="panel = ''"><X /></button>
        </header>
        <template v-if="['Índice', 'Marcadores y citas'].includes(panel)">
          <div class="chips">
            <button @click="panel = 'Índice'">Índice</button>
            <button @click="panel = 'Marcadores y citas'">
              Marcadores y citas
            </button>
          </div>
          <template v-if="panel === 'Índice'">
            <p v-if="!model.outline.length">
              Este documento no incluye índice.
            </p>
            <button v-for="o in model.outline" class="action" @click="go(o)">
              {{ o.label }}
            </button>
          </template>
          <template v-else>
            <button class="action" @click="mark()">
              <Bookmark />
              Marcar posición
            </button>
            <button class="action" @click="mark(true)">
              <Highlighter />
              Guardar cita seleccionada
            </button>
            <div class="row" v-for="m in record.marks" :key="m.id">
              <button class="action grow" @click="go(m)">{{ m.label }}</button>
              <button
                aria-label="Eliminar marcador"
                @click="
                  record.marks = record.marks.filter((x) => x.id !== m.id);
                  highlights();
                  emit('save');
                "
              >
                <Trash2 />
              </button>
            </div>
          </template>
        </template>
        <template v-if="panel === 'Buscar'">
          <form class="search" @submit.prevent="search">
            <Search />
            <input v-model="query" autofocus placeholder="Buscar en el texto" />
            <button>Ir</button>
          </form>
          <p v-if="searching">Buscando…</p>
          <p v-if="searched && !results.length">Sin coincidencias.</p>
          <button v-for="r in results" class="action" @click="go(r)">
            {{ r.label }}
          </button>
        </template>
        <template v-if="panel === 'Opciones'">
          <button class="action" @click="emit('private')">
            <Lock />
            Modo privado · {{ privateMode ? "activo" : "inactivo" }}
          </button>
          <button class="action" @click="mark()">
            <Bookmark />
            Marcar posición
          </button>
          <button class="action" @click="mark(true)">
            <Highlighter />
            Resaltar y guardar cita
          </button>
          <button class="action" @click="send('share')">
            <Share2 />
            Compartir selección o página
          </button>
        </template>
      </aside>
    </div>
  </section>
</template>
