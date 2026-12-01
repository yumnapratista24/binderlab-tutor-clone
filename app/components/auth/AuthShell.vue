<script setup lang="ts">
const props = defineProps<{ title: string, subtitle?: string }>()
</script>

<template>
  <main class="flex min-h-dvh items-start justify-center bg-bg-secondary px-4 py-10">
    <div class="w-full max-w-[420px]">
      <p class="mb-6 text-center text-lg font-bold text-primary">Binder</p>
      <div class="rounded-2xl border border-header-border bg-white p-6">
        <h1 class="text-2xl font-bold text-text-primary">{{ props.title }}</h1>
        <p v-if="props.subtitle" class="mt-1 text-sm text-text-secondary">{{ props.subtitle }}</p>
        <div class="mt-6">
          <slot />
        </div>
      </div>
      <div class="mt-4 text-center text-sm text-text-secondary">
        <slot name="footer" />
      </div>
    </div>
  </main>
</template>
