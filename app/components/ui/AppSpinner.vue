<script setup lang="ts">
const props = withDefaults(defineProps<{ size?: number, stroke?: number, label?: string }>(), { size: 24, stroke: 3, label: undefined })
</script>

<template>
  <span
    role="progressbar"
    :aria-label="props.label"
    class="inline-block animate-spin rounded-full border-primary border-t-transparent motion-reduce:animate-[spin_1.5s_linear_infinite]"
    :style="{ width: `${props.size}px`, height: `${props.size}px`, borderWidth: `${props.stroke}px` }"
  />
</template>
