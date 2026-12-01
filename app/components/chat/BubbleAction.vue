<script setup lang="ts">
const props = defineProps<{ icon: string, label: string }>()
const emit = defineEmits<{ click: [] }>()
</script>

<template>
  <button
    type="button"
    class="inline-flex min-h-6 cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 text-[11px] text-text-tertiary hover:bg-bg-tertiary focus-visible:outline-2 focus-visible:outline-primary"
    @click="emit('click')"
  >
    <Icon :name="props.icon" size="13" aria-hidden="true" />
    <span>{{ props.label }}</span>
  </button>
</template>
