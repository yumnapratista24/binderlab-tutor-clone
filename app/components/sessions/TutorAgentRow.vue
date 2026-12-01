<script setup lang="ts">
import AgentAvatar from '~/components/ui/AgentAvatar.vue'
import AppBadge from '~/components/ui/AppBadge.vue'
import type { Agent } from '~/lib/tutor/agent-message'

const props = defineProps<{ agent: Agent, subtitle: string | null, selected: boolean, badgeLabel: string }>()
const emit = defineEmits<{ select: [] }>()
</script>

<template>
  <button
    type="button"
    class="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
    :class="props.selected ? 'bg-bg-secondary' : 'bg-transparent hover:bg-bg-secondary'"
    :aria-current="props.selected ? 'true' : undefined"
    @click="emit('select')"
  >
    <AgentAvatar :name="props.agent.name" :image-url="props.agent.avatar" :size="48" />
    <span class="min-w-0 flex-1">
      <span class="flex items-center gap-2">
        <span class="truncate text-base font-semibold text-text-primary">{{ props.agent.name }}</span>
        <AppBadge :label="props.badgeLabel" variant="primary" />
      </span>
      <span v-if="props.subtitle" class="mt-0.5 block truncate text-sm text-text-secondary">{{ props.subtitle }}</span>
    </span>
  </button>
</template>
