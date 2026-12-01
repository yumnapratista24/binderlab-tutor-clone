<script setup lang="ts">
import UnreadBadge from '~/components/ui/UnreadBadge.vue'

const props = defineProps<{ title: string, time: string | null, unread: number, to: string }>()
</script>

<template>
  <NuxtLink
    :to="props.to"
    class="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
  >
    <span class="min-w-0 flex-1 truncate text-sm text-text-primary" :class="props.unread > 0 ? 'font-semibold' : 'font-medium'">{{ props.title }}</span>
    <UnreadBadge :count="props.unread" />
    <span v-if="props.time" class="shrink-0 text-xs text-text-tertiary">{{ props.time }}</span>
  </NuxtLink>
</template>
