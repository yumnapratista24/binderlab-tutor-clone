<script setup lang="ts">
const props = defineProps<{ message: string, retryLabel: string }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div role="alert" class="flex flex-col items-center gap-1 p-4 text-center">
    <p class="text-[13px] text-text-secondary">{{ props.message }}</p>
    <button
      type="button"
      class="cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-primary"
      @click="emit('retry')"
    >{{ props.retryLabel }}</button>
  </div>
</template>
