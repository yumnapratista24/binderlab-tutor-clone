<script setup lang="ts">
const props = withDefaults(defineProps<{
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  size?: 'md' | 'sm'
  type?: 'button' | 'submit'
  loading?: boolean
  disabled?: boolean
  block?: boolean
}>(), { variant: 'primary', size: 'md', type: 'button', loading: false, disabled: false, block: false })

const palette = {
  primary: 'bg-primary text-white',
  secondary: 'bg-secondary text-primary',
  danger: 'bg-destructive text-white',
  ghost: 'bg-transparent text-primary hover:bg-secondary'
} as const
</script>

<template>
  <button
    :type="props.type"
    :disabled="props.disabled || props.loading"
    :aria-busy="props.loading || undefined"
    class="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
    :class="[palette[props.variant], props.size === 'md' ? 'h-12 px-5 text-base' : 'h-9 px-3 text-sm', props.block ? 'w-full' : '']"
  >
    <span v-if="props.loading" class="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" aria-hidden="true" />
    <slot />
  </button>
</template>
