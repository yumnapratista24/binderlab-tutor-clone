<script setup lang="ts">
const props = withDefaults(defineProps<{ name: string, imageUrl?: string | null, size?: number }>(), { imageUrl: null, size: 40 })

const failed = ref(false)
watch(() => props.imageUrl, () => (failed.value = false))
const letter = computed(() => (props.name.length > 0 ? [...props.name][0]!.toUpperCase() : '?'))
const showImage = computed(() => !!props.imageUrl && !failed.value)
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-grey20"
    :style="{ width: `${props.size}px`, height: `${props.size}px` }"
  >
    <img
      v-if="showImage"
      :src="props.imageUrl!"
      :alt="props.name"
      :width="props.size"
      :height="props.size"
      class="h-full w-full object-cover"
      referrerpolicy="no-referrer"
      @error="failed = true"
    >
    <span
      v-else
      aria-hidden="true"
      class="font-bold text-avatar-initial"
      :style="{ fontSize: `${props.size > 40 ? 18 : 14}px` }"
    >{{ letter }}</span>
  </span>
</template>
