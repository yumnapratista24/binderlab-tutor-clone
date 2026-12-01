<script setup lang="ts">
const props = defineProps<{ count: number }>()
</script>

<template>
  <span
    v-if="props.count > 0"
    class="inline-flex min-w-4 shrink-0 items-center justify-center rounded-lg bg-primary px-1.5 py-0.5 text-xs font-medium text-bg"
  >{{ props.count > 99 ? '99+' : props.count }}</span>
</template>
