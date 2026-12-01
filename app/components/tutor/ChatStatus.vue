<script setup lang="ts">
import AppSpinner from '~/components/ui/AppSpinner.vue'

const props = withDefaults(
  defineProps<{ state: 'loading' | 'message', message?: string, actionLabel?: string, linkLabel?: string, linkTo?: string }>(),
  { message: '', actionLabel: undefined, linkLabel: undefined, linkTo: undefined }
)
const emit = defineEmits<{ action: [] }>()
</script>

<template>
  <div class="flex min-h-dvh flex-col items-center justify-center gap-3 bg-white p-6 text-center wide:min-h-0 wide:flex-1" :data-testid="`status-${props.state}`">
    <AppSpinner v-if="props.state === 'loading'" />
    <template v-else>
      <p class="max-w-sm text-text-secondary">{{ props.message }}</p>
      <button
        v-if="props.actionLabel"
        type="button"
        class="cursor-pointer rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        @click="emit('action')"
      >{{ props.actionLabel }}</button>
      <NuxtLink v-if="props.linkLabel && props.linkTo" :to="props.linkTo" class="text-sm font-semibold text-primary hover:underline">{{ props.linkLabel }}</NuxtLink>
    </template>
  </div>
</template>
