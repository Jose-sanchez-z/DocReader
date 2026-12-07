<script setup>
import { computed, ref, onMounted, onBeforeUnmount } from "vue";
const props = defineProps({ sheet: Object });
const host = ref(),
  top = ref(0),
  left = ref(0),
  height = ref(800),
  width = ref(400);
const rows = computed(() =>
  indices(props.sheet.rows, top.value, 36, height.value),
);
const cols = computed(() =>
  indices(props.sheet.cols, left.value, 128, width.value),
);
function indices(total, offset, size, extent) {
  const first = Math.max(0, Math.floor(offset / size) - 2);
  return Array.from(
    {
      length: Math.max(
        0,
        Math.min(total - first, Math.ceil(extent / size) + 5),
      ),
    },
    (_, i) => first + i,
  );
}
function label(i) {
  let out = "";
  for (i++; i; i = Math.floor((i - 1) / 26))
    out = String.fromCharCode(65 + ((i - 1) % 26)) + out;
  return out;
}
function sync() {
  top.value = host.value.scrollTop;
  left.value = host.value.scrollLeft;
  height.value = host.value.clientHeight;
  width.value = host.value.clientWidth;
}
function go(r, c) {
  host.value.scrollTo(c * 128, r * 36);
  sync();
}
const observer = new ResizeObserver(sync);
onMounted(() => {
  observer.observe(host.value);
  sync();
});
onBeforeUnmount(() => observer.disconnect());
defineExpose({
  go,
  position: () => ({ top: top.value, left: left.value }),
  restore: (p) => host.value.scrollTo(p.left || 0, p.top || 0),
});
</script>
<template>
  <div
    ref="host"
    class="sheet"
    @scroll="
      sync();
      $emit('move');
    "
  >
    <div
      :style="{
        width: sheet.cols * 128 + 'px',
        height: (sheet.rows + 1) * 36 + 'px',
        position: 'relative',
      }"
    >
      <div class="sheet-head">
        <b v-for="c in cols" :key="c" :style="{ left: c * 128 + 'px' }">
          {{ label(c) }}
        </b>
      </div>
      <template v-for="r in rows" :key="r">
        <span
          v-for="c in cols"
          :key="c"
          :style="{ left: c * 128 + 'px', top: (r + 1) * 36 + 'px' }"
          :title="sheet.cell(r, c)"
        >
          {{ sheet.cell(r, c) }}
        </span>
      </template>
    </div>
  </div>
</template>
