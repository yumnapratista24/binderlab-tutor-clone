<script setup lang="ts">
import AgentAvatar from '~/components/ui/AgentAvatar.vue'
import AppBadge from '~/components/ui/AppBadge.vue'
import UnreadBadge from '~/components/ui/UnreadBadge.vue'
import { isArchivedAgent, observedAgentSubtitle, type ObservedTutorAgent } from '~/lib/admin/observer'

const props = defineProps<{ agent: ObservedTutorAgent, expanded: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const { t } = useI18n()

const name = computed(() => props.agent.name || t('student.aiTutorBadge'))
const unread = computed(() => props.agent.classes.reduce((sum, c) => sum + c.unread, 0))
</script>

<template>
  <button
    type="button"
    class="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
    :class="props.expanded ? 'bg-bg-secondary' : 'hover:bg-bg-secondary'"
    :aria-expanded="props.expanded"
    @click="emit('toggle')"
  >
    <AgentAvatar :name="name" :image-url="props.agent.avatar" :size="48" />
    <span class="min-w-0 flex-1">
      <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="truncate text-base font-semibold text-text-primary">{{ name }}</span>
        <AppBadge :label="t('student.aiTutorBadge')" variant="primary" />
        <AppBadge v-if="isArchivedAgent(props.agent)" :label="t('admin.observer.archivedBadge')" />
      </span>
      <span v-if="observedAgentSubtitle(props.agent)" class="mt-0.5 block truncate text-sm text-text-secondary">{{ observedAgentSubtitle(props.agent) }}</span>
    </span>
    <UnreadBadge :count="unread" />
  </button>
</template>
