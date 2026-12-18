<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from "vue";
import { label } from "./SheetEngine";
const props = defineProps({ sheet: Object, zoom: Number }),
  emit = defineEmits(["move"]);
const host = ref(),
  selected = ref(null),
  x = ref(0),
  y = ref(0),
  w = ref(0),
  h = ref(0);
function offsets(count, meta, size, header) {
  const arr = new Float64Array(count + 1);
  arr[0] = header;
  for (let i = 0; i < count; i++)
    arr[i + 1] = arr[i] + Math.max(15, size(meta[i])) * props.zoom;
  return arr;
}
const cols = computed(() =>
  offsets(
    props.sheet.cols,
    props.sheet.widths,
    (m) => m?.wpx || m?.wch * 8 || 120,
    50,
  ),
);
const rows = computed(() =>
  offsets(
    props.sheet.rows,
    props.sheet.heights,
    (m) => m?.hpx || (m?.hpt * 4) / 3 || 32,
    32,
  ),
);
function visible(arr, start, extent) {
  let a = 0,
    b = arr.length - 1;
  while (a + 1 < b) {
    const m = (a + b) >> 1;
    if (arr[m] <= start) a = m;
    else b = m;
  }
  const result = [];
  for (let i = a; i < arr.length - 1 && arr[i] < start + extent; i++)
    result.push(i);
  return result;
}
const rr = computed(() => visible(rows.value, y.value, h.value)),
  cc = computed(() => visible(cols.value, x.value, w.value));
const cells = computed(() => {
  const out = new Map(),
    merges = props.sheet.merges.filter(
      ({ s, e }) =>
        s.r <= rr.value.at(-1) &&
        e.r >= rr.value[0] &&
        s.c <= cc.value.at(-1) &&
        e.c >= cc.value[0],
    );
  for (const r of rr.value)
    for (const c of cc.value) {
      const { s, e } = merges.find(
        ({ s, e }) => r >= s.r && r <= e.r && c >= s.c && c <= e.c,
      ) || { s: { r, c }, e: { r, c } };
      const key = s.r + ":" + s.c,
        cell = props.sheet.cells[s.r]?.[s.c];
      out.set(key, {
        key,
        value: cell?.w || "",
        style: {
          ...box(cols.value, s.c, e.c, "left", "width"),
          ...box(rows.value, s.r, e.r, "top", "height"),
          textAlign: cell?.t === "n" ? "right" : "left",
          ...cell?.style,
        },
      });
    }
  return [...out.values()];
});
function box(axis, i, end, start, size) {
  return { [start]: axis[i] + "px", [size]: axis[end + 1] - axis[i] + "px" };
}
function sync() {
  const el = host.value;
  if (!el) return;
  x.value = el.scrollLeft;
  y.value = el.scrollTop;
  w.value = el.clientWidth;
  h.value = el.clientHeight;
  emit("move");
}
const observer = new ResizeObserver(sync);
onMounted(() => {
  observer.observe(host.value);
  sync();
});
onBeforeUnmount(() => observer.disconnect());
defineExpose({
  go(r, c) {
    selected.value = r + ":" + c;
    host.value.scrollTo(cols.value[c] - 50, rows.value[r] - 32);
    sync();
  },
  position: () => ({ top: y.value, left: x.value }),
  restore(p) {
    selected.value = null;
    host.value.scrollTo(p.left || 0, p.top || 0);
    sync();
  },
  selection: () => cells.value.find((c) => c.key === selected.value)?.value,
  extent: () => rows.value.at(-1) - h.value,
});
</script>
<template>
  <div ref="host" class="sheet" @scroll="sync">
    <div
      class="grid-surface"
      :style="{
        width: cols.at(-1) + 'px',
        height: rows.at(-1) + 'px',
        fontSize: 14 * zoom + 'px',
      }"
    >
      <span
        v-for="c in cells"
        :key="c.key"
        :style="c.style"
        :class="{ chosen: selected === c.key }"
        @click.stop="selected = c.key"
        :title="c.value"
        >{{ c.value }}</span
      >
      <div class="sheet-head">
        <b v-for="c in cc" :style="box(cols, c, c, 'left', 'width')">{{
          label(c)
        }}</b>
      </div>
      <div class="row-head">
        <b v-for="r in rr" :style="box(rows, r, r, 'top', 'height')">{{
          r + 1
        }}</b>
      </div>
      <b class="corner">#</b>
    </div>
  </div>
</template>
<style scoped>
.grid-surface {
  position: relative;
  background: white;
  color: #152329;
}
.sheet span,
.sheet b {
  position: absolute;
  border: 1px solid #dce2e6;
  padding: 3px 5px;
  overflow: hidden;
}
.sheet b {
  background: #213633;
  border-color: #36514d;
  color: var(--mint);
  text-align: center;
  font-size: 12px;
}
.sheet-head,
.row-head {
  position: sticky;
  z-index: 2;
  height: 0;
}
.sheet-head {
  top: 0;
}
.row-head {
  left: 0;
  width: 50px;
}
.row-head b {
  width: 50px;
}
.sheet-head b {
  height: 32px;
}
.sheet .corner {
  position: sticky;
  display: block;
  left: 0;
  top: 0;
  width: 50px;
  height: 32px;
  z-index: 3;
}
.sheet .chosen {
  outline: 2px solid #049978;
  outline-offset: -2px;
}
</style>
