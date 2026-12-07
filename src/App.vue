<script setup>
import { ref, shallowRef, computed, watch, onMounted, nextTick } from "vue";
import {
  BookOpen,
  Library,
  Bookmark,
  FolderOpen,
  Search,
  Shield,
  ShieldCheck,
  Star,
  Clock3,
  ChevronRight,
  X,
  Layers,
  FileText,
  Trash2,
  ArrowUpRight,
  Highlighter,
  Ellipsis,
  Plus,
} from "lucide-vue-next";
import Reader from "./Reader.vue";
import { types, loadReader } from "./readers/common";
import {
  listRecords,
  newRecord,
  getFile,
  cacheFile,
  save,
  forget,
} from "./storage";
import { connect, minimize } from "./native";
const records = ref([]),
  current = ref(),
  model = shallowRef(),
  reader = ref(),
  input = ref(),
  tab = ref("Biblioteca"),
  filter = ref("Todos"),
  query = ref("");
const priv = ref(localStorage.getItem("folio-private") === "on"),
  dialog = ref(""),
  target = ref(),
  busy = ref(false),
  notice = ref(""),
  cached = ref(false);
let timer,
  noticeTimer,
  opening = 0;
const filters = ["Todos", "PDF", "Word", "Excel", "PPT", "EPUB", "Texto"];
const filtered = computed(() =>
  records.value.filter(
    (r) =>
      (filter.value === "Todos" || types[r.ext] === filter.value) &&
      r.name.toLocaleLowerCase().includes(query.value.toLocaleLowerCase()),
  ),
);
const recent = computed(() => filtered.value.filter((r) => r.recent)),
  pinned = computed(() => filtered.value.filter((r) => r.pinned));
const visible = computed(() =>
  tab.value === "Fijados" ? pinned.value : recent.value,
);
const quotes = computed(() =>
  filtered.value.flatMap((r) => r.marks.map((m) => ({ r, m }))),
);
const askFile = () => input.value.click();
const size = (n) =>
  n >= 1048576
    ? (n / 1048576).toFixed(1) + " MB"
    : Math.max(1, Math.round(n / 1024)) + " KB";
function message(text) {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.value = ""), 4200);
}
function togglePrivate() {
  clearTimeout(timer);
  priv.value = !priv.value;
  localStorage.setItem("folio-private", priv.value ? "on" : "off");
  if (current.value) {
    cached.value = false;
    message(
      priv.value
        ? "Sesión privada activada"
        : "Vuelve a abrir el archivo para guardarlo en Recientes.",
    );
  }
}
async function flush() {
  clearTimeout(timer);
  if (!current.value || priv.value || !cached.value) return;
  const r = JSON.parse(JSON.stringify(current.value));
  try {
    await save(r);
    records.value = await listRecords();
  } catch {
    message("No se pudo guardar el progreso.");
  }
}
function schedule() {
  clearTimeout(timer);
  if (!priv.value && cached.value) timer = setTimeout(flush, 220);
}
async function closeDoc() {
  await flush();
  const previous = model.value;
  model.value = null;
  current.value = null;
  cached.value = false;
  await nextTick();
  previous?.dispose?.();
}
async function extension(file, buffer) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (Object.hasOwn(types, ext)) return ext;
  const mime = file.type.split(";")[0];
  const known = {
    "application/pdf": "pdf",
    "text/plain": "txt",
    "text/csv": "csv",
    "text/markdown": "md",
    "application/json": "json",
    "application/xml": "xml",
    "text/xml": "xml",
    "application/sql": "sql",
    "application/vnd.ms-excel": "xls",
    "application/epub+zip": "epub",
  };
  if (known[mime]) return known[mime];
  const head = new Uint8Array(buffer, 0, Math.min(5, buffer.byteLength));
  if (new TextDecoder().decode(head) === "%PDF-") return "pdf";
  if (head[0] === 80 && head[1] === 75) {
    const { default: Zip } = await import("jszip"),
      zip = await Zip.loadAsync(buffer);
    for (const [path, format] of [
      ["word/document.xml", "docx"],
      ["xl/workbook.xml", "xlsx"],
      ["ppt/presentation.xml", "pptx"],
      ["META-INF/container.xml", "epub"],
    ])
      if (zip.file(path)) return format;
  }
  throw new Error("Formato de archivo no compatible.");
}
async function open(file, destination) {
  if (!file) return;
  const ticket = ++opening;
  const privateSession = priv.value;
  busy.value = true;
  dialog.value = "";
  try {
    if (model.value) await closeDoc();
    const bytes = await file.arrayBuffer(),
      ext = await extension(file, bytes);
    const id = privateSession
      ? crypto.randomUUID()
      : Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          (n) => n.toString(16).padStart(2, "0"),
        ).join("");
    const loaded = await loadReader(ext, bytes);
    if (ticket !== opening) {
      loaded.dispose?.();
      return;
    }
    const old =
      !privateSession && !priv.value && records.value.find((r) => r.id === id);
    const r = old
      ? JSON.parse(JSON.stringify(old))
      : newRecord(id, file.name, ext, file.size);
    r.updated = Date.now();
    r.recent = true;
    if (destination) r.position = { ...r.position, ...destination };
    cached.value = false;
    if (!privateSession && !priv.value) {
      try {
        await cacheFile(r, file);
        cached.value = true;
        records.value = await listRecords();
      } catch {
        message(
          "Almacenamiento insuficiente. Puedes leer durante esta sesión.",
        );
      }
    }
    if (ticket !== opening) {
      loaded.dispose?.();
      return;
    }
    current.value = r;
    model.value = loaded;
  } catch (e) {
    message(e.message || "No se pudo abrir el documento.");
  } finally {
    if (ticket === opening) busy.value = false;
  }
}
async function resume(r, dest) {
  try {
    const file = await getFile(r.id);
    if (!file) throw Error("Selecciona de nuevo el archivo original.");
    await open(new File([file], r.name, { type: file.type }), dest);
  } catch (e) {
    message(e.message);
  }
}
async function remove() {
  for (const r of dialog.value === "clear"
    ? records.value.filter((x) => x.recent)
    : [target.value])
    await forget(r);
  dialog.value = "";
  records.value = await listRecords();
}
async function pin(r) {
  r.pinned = !r.pinned;
  await save(r);
  records.value = await listRecords();
  dialog.value = "";
}
function back() {
  if (dialog.value) {
    dialog.value = "";
    return;
  }
  if (model.value) {
    reader.value?.back();
    return;
  }
  minimize();
}
onMounted(async () => {
  try {
    records.value = await listRecords();
  } catch {
    message("La biblioteca local no está disponible.");
  }
  await connect(open, back, message);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") back();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush();
});
watch(tab, () => {
  query.value = "";
  filter.value = "Todos";
});
</script>
<template>
  <input
    ref="input"
    type="file"
    hidden
    :accept="
      Object.keys(types)
        .map((t) => '.' + t)
        .join(',')
    "
    @change="
      open($event.target.files[0]);
      $event.target.value = '';
    "
  />
  <Reader
    v-if="model"
    ref="reader"
    :model="model"
    :record="current"
    :private-mode="priv"
    @save="schedule"
    @back="closeDoc"
    @private="togglePrivate"
    @message="message"
  />
  <div v-else class="library">
    <header class="mast">
      <div class="brand">
        <span class="brand-mark"><BookOpen /></span>
        Folio
        <span class="brand-dot">.</span>
      </div>
      <button class="privacy" :class="{ on: priv }" @click="togglePrivate">
        <component :is="priv ? ShieldCheck : Shield" />
        {{ priv ? "Privado activo" : "Modo privado" }}
        <span class="switch"><b /></span>
      </button>
    </header>
    <main class="library-main">
      <h1>
        {{
          tab === "Biblioteca"
            ? "Mi biblioteca"
            : tab === "Fijados"
              ? "Mis fijados"
              : "Marcadores y citas"
        }}
      </h1>
      <div class="search">
        <Search />
        <input
          v-model="query"
          aria-label="Buscar documentos"
          placeholder="Buscar en tu biblioteca…"
        />
        <button v-if="query" aria-label="Borrar búsqueda" @click="query = ''">
          <X />
        </button>
      </div>
      <div v-if="tab === 'Biblioteca'" class="feature">
        <div class="feature-content">
          <div class="feature-symbol"><BookOpen /></div>
          <h2>
            {{
              records.some((r) => r.recent)
                ? "Seguir leyendo"
                : "Abre tu primer documento"
            }}
          </h2>
          <button
            @click="
              records.some((r) => r.recent)
                ? resume(records.find((r) => r.recent))
                : askFile()
            "
          >
            {{
              records.some((r) => r.recent)
                ? "Retomar lectura"
                : "Explorar archivos"
            }}
            <ArrowUpRight />
          </button>
        </div>
        <div class="art" aria-hidden="true">
          <div class="orbit one"></div>
          <div class="orbit two"></div>
          <div class="book b1"><span></span></div>
          <div class="book b2"><span></span></div>
          <div class="book b3">
            <span></span>
            <em>F</em>
          </div>
        </div>
      </div>
      <div class="chips filters">
        <button
          v-for="f in filters"
          :class="{ active: filter === f }"
          @click="filter = f"
        >
          <Layers v-if="f === 'Todos'" />
          {{ f }}
        </button>
      </div>
      <section v-if="tab === 'Biblioteca' && pinned.length">
        <header class="section-title">
          <Star />
          <h2>Fijados</h2>
        </header>
        <div class="pinned-list">
          <button v-for="r in pinned" @click="resume(r)">
            <Bookmark />
            {{ r.name }}
          </button>
        </div>
      </section>
      <section v-if="tab !== 'Citas'">
        <header class="section-title">
          <component :is="tab === 'Biblioteca' ? Clock3 : Star" />
          <h2>
            {{ tab === "Biblioteca" ? "Recientes" : "Documentos fijados" }}
          </h2>
          <small>{{ visible.length }}</small>
          <i></i>
          <button
            v-if="recent.length && tab === 'Biblioteca'"
            @click="dialog = 'clear'"
          >
            Limpiar
          </button>
        </header>
        <div v-if="!visible.length" class="empty">
          <div class="empty-icon">
            <component :is="tab === 'Biblioteca' ? FolderOpen : Star" />
          </div>
          <h3>
            {{
              query || filter !== "Todos"
                ? "Sin coincidencias"
                : tab === "Biblioteca"
                  ? "Aún no hay documentos recientes"
                  : "Aún no hay documentos fijados"
            }}
          </h3>
          <p>
            {{
              query || filter !== "Todos"
                ? "Prueba con otro nombre o formato."
                : tab === "Biblioteca"
                  ? "Los archivos que abras aparecerán aquí."
                  : "Toca la estrella en un documento para fijarlo."
            }}
          </p>
        </div>
        <div v-for="r in visible" :key="r.id" class="doc-row">
          <button class="doc-main" @click="resume(r)">
            <span class="file-icon"><FileText /></span>
            <span>
              <b>{{ r.name }}</b>
              <small>
                {{ types[r.ext] }} · {{ size(r.size) }} · {{ r.progress }} %
              </small>
              <progress :value="r.progress" max="100"></progress>
            </span>
          </button>
          <button
            aria-label="Opciones del documento"
            @click="
              target = r;
              dialog = 'item';
            "
          >
            <Ellipsis />
          </button>
        </div>
      </section>
      <section v-else>
        <header class="section-title">
          <Highlighter />
          <h2>Guardados</h2>
          <small>{{ quotes.length }}</small>
        </header>
        <div v-if="!quotes.length" class="empty">
          <div class="empty-icon"><Bookmark /></div>
          <h3>Aún no hay marcadores ni citas</h3>
          <p>Guarda un pasaje o marca una posición desde el lector.</p>
        </div>
        <button
          v-for="{ r, m } in quotes"
          class="quote-card"
          @click="resume(r, m)"
        >
          <small>{{ r.name }}</small>
          {{ m.label }}
        </button>
      </section>
    </main>
    <div class="fab-wrap">
      <button class="fab" @click="askFile">
        <Plus />
        Abrir archivo
      </button>
    </div>
    <nav class="bottom-nav">
      <button
        v-for="[name, icon] in [
          ['Biblioteca', Library],
          ['Fijados', Star],
          ['Citas', Bookmark],
        ]"
        :class="{ active: tab === name }"
        @click="tab = name"
      >
        <component :is="icon" />
        {{ name }}
      </button>
    </nav>
    <div v-if="dialog" class="scrim" @click.self="dialog = ''">
      <aside class="drawer">
        <header class="row">
          <h2>
            {{
              dialog === "item"
                ? target.name
                : dialog === "clear"
                  ? "¿Limpiar recientes?"
                  : "¿Quitar de recientes?"
            }}
          </h2>
          <i></i>
          <button aria-label="Cerrar" @click="dialog = ''"><X /></button>
        </header>
        <template v-if="dialog === 'item'">
          <button class="action" @click="pin(target)">
            <Star />
            {{ target.pinned ? "Quitar de fijados" : "Fijar documento" }}
          </button>
          <button class="action" @click="dialog = 'remove'">
            <Trash2 />
            Quitar de recientes
          </button>
        </template>
        <template v-else>
          <p>
            Se conservarán los documentos fijados y sus citas o marcadores
            guardados.
          </p>
          <button class="action" @click="remove">
            <Trash2 />
            Confirmar
          </button>
        </template>
      </aside>
    </div>
  </div>
  <div v-if="busy" class="loading" role="status">Abriendo documento…</div>
  <div v-if="notice" role="status" class="toast">{{ notice }}</div>
</template>
