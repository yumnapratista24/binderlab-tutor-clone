<script setup lang="ts">
import type { BadgeVariant } from '~/lib/tutor/status-ui'

const props = withDefaults(defineProps<{ label: string, variant?: BadgeVariant }>(), { variant: 'neutral' })

const palette: Record<BadgeVariant, string> = {
  neutral: 'bg-bg-tertiary text-text-secondary',
  primary: 'bg-secondary text-primary',
  success: 'bg-[rgba(163,230,53,0.22)] text-grey100',
  danger: 'bg-[rgba(248,103,51,0.14)] text-danger'
}
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs leading-[1.1] font-semibold"
    :class="palette[props.variant]"
    :data-variant="props.variant"
  >{{ props.label }}</span>
</template>
