<script setup>
import { computed, onMounted, ref, watch } from "vue";
import Thumbnail from "./Thumbnail.vue";
const props = defineProps({ model: Object, page: Number });
const emit = defineEmits(["navigate"]);
const strip = ref(),
  offset = ref(0),
  stride = 117;
const start = computed(() =>
  Math.max(0, Math.floor(offset.value / stride) - 3),
);
const visible = computed(() =>
  Array.from(
    {
      length: Math.min(
        props.model.count - start.value,
        Math.ceil(innerWidth / stride) + 7,
      ),
    },
    (_, i) => start.value + i,
  ),
);
function center() {
  const root = strip.value;
  root.scrollLeft = (props.page + 0.5) * stride - root.clientWidth / 2;
  offset.value = root.scrollLeft;
}
onMounted(center);
watch(() => props.page, center);
</script>
<template>
  <div class="chips strip" ref="strip" @scroll="offset = strip.scrollLeft">
    <div
      :style="{
        width: model.count * stride + 'px',
        height: '82px',
        position: 'relative',
        flexShrink: 0,
      }"
    >
      <Thumbnail
        v-for="i in visible"
        :key="i"
        :style="{ position: 'absolute', left: i * stride + 'px' }"
        :model="model"
        :index="i"
        :aria-label="'Página ' + (i + 1)"
        :class="{ active: page === i }"
        @click="emit('navigate', { page: i })"
      />
    </div>
  </div>
</template>
