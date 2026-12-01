<script setup lang="ts">
const props = defineProps<{ text: string }>()
</script>

<template>
  <p class="p-4 text-center text-[13px] text-text-secondary">{{ props.text }}</p>
</template>
