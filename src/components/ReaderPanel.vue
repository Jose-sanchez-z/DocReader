<script setup>
import { ref, watch, onBeforeUnmount } from "vue";
import {
  Search,
  X,
  Highlighter,
  Bookmark,
  Share2,
  Lock,
  Trash2,
} from "lucide-vue-next";
const props = defineProps({
  model: Object,
  record: Object,
  privateMode: Boolean,
  notes: String,
  cover: String,
  code: Object,
});
const panel = defineModel("panel");
const emit = defineEmits([
  "go",
  "mark",
  "remove",
  "share",
  "private",
  "message",
]);
const go = (dest) => emit("go", dest);
const mark = (quote = false) => emit("mark", quote);
let searchId = 0,
  disposed = false;
onBeforeUnmount(() => {
  disposed = true;
  searchId++;
});
const query = ref(""),
  results = ref([]),
  searching = ref(false),
  searched = ref(false),
  line = ref(1);
async function search() {
  const id = ++searchId,
    q = query.value.trim().toLocaleLowerCase();
  results.value = [];
  searched.value = false;
  searching.value = !!q;
  if (!q) return;
  try {
    let found = [];
    if (props.code) found = props.code.find(q);
    else if (props.model.find) found = props.model.find(q);
    else
      for (let i = 0; i < props.model.count && found.length < 100; i++) {
        if (i % 12 === 11)
          await new Promise((resolve) => setTimeout(resolve, 0));
        const text = await props.model.text(i);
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
    if (id === searchId && !disposed) {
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
</script>
<template>
  <div class="scrim" @click.self="panel = ''">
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
          <img v-if="cover" :src="cover" class="book-cover" alt="Portada" />
          <p v-if="!model.outline.length">Este documento no incluye índice.</p>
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
              @click="emit('remove', m.id)"
            >
              <Trash2 />
            </button>
          </div>
        </template>
      </template>
      <p class="speaker" v-if="panel === 'Notas del orador'">{{ notes }}</p>
      <form
        v-if="panel === 'Ir a línea'"
        class="search"
        @submit.prevent="go({ line: +line })"
      >
        <input
          type="number"
          min="1"
          required
          v-model="line"
          aria-label="Línea"
        /><button>Ir</button>
      </form>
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
        <button class="action" @click="emit('share')">
          <Share2 />
          Compartir selección o página
        </button>
      </template>
    </aside>
  </div>
</template>
