<script setup>
import { onMounted, onBeforeUnmount, ref } from "vue";
const props = defineProps({ model: Object, index: Number }),
  host = ref();
const observer = new IntersectionObserver(async (entries) => {
  const el = host.value;
  if (!el) return;
  if (!entries.at(-1).isIntersecting) {
    el.replaceChildren();
    return;
  }
  const inner = document.createElement("div");
  el.replaceChildren(inner);
  try {
    if (props.model.slide)
      inner.append((await props.model.slide(props.index)).svg);
    else await props.model.draw(props.index, inner, 100, 1, false, true);
  } catch {
    inner.textContent = "Sin vista previa";
  }
});
onMounted(() => observer.observe(host.value));
onBeforeUnmount(() => observer.disconnect());
</script>
<template>
  <button class="thumb">
    <div ref="host" class="miniature"></div>
    {{ index + 1 }}
  </button>
</template>
<style scoped>
.thumb {
  min-width: 110px;
  flex: 0 0 110px;
  font-size: 11px;
  flex-direction: column;
  justify-content: center;
  line-height: 1;
  gap: 0 !important;
  padding: 2px !important;
}
.miniature {
  height: 66px;
  pointer-events: none;
  overflow: hidden;
  display: grid;
  place-content: center;
}
.miniature :deep(canvas) {
  height: 65px;
  width: auto;
}
.miniature :deep(svg) {
  width: 98px;
  height: auto;
}
</style>
