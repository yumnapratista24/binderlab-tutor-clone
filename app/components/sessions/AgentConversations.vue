<script setup lang="ts">
import { useInfiniteQuery } from '@tanstack/vue-query'
import ConversationRow from '~/components/sessions/ConversationRow.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import { formatSessionTime } from '~/lib/format'
import { maps } from '~/lib/tutor/dart'
import { agentConversationFromJson, groupAgentConversationsByClass, type AgentConversation } from '~/lib/tutor/sessions'

const props = withDefaults(defineProps<{ agentId: string, selectedConversationId?: string | null }>(), { selectedConversationId: null })

const PAGE_SIZE = 50

const { t, locale } = useI18n()
const { api } = useApi()

const conversations = useInfiniteQuery({
  queryKey: computed(() => ['agent-conversations', props.agentId]),
  initialPageParam: 0,
  staleTime: 0,
  refetchOnMount: 'always',
  queryFn: async ({ pageParam }) => {
    const id = encodeURIComponent(props.agentId)
    const rows = await api(`/api/v3/ai-agents/${id}/conversations`, { query: { limit: PAGE_SIZE, offset: pageParam } })
    return maps(rows).map(agentConversationFromJson)
  },
  getNextPageParam: (last, all) => (last.length === PAGE_SIZE ? all.length * PAGE_SIZE : undefined)
})

const groups = computed(() => groupAgentConversationsByClass((conversations.data.value?.pages ?? []).flat()))
const now = new Date()

function rowTitle(c: AgentConversation): string {
  return c.tutorAssessmentLabel?.trim() || c.title?.trim() || t('student.agentNewChat')
}

function rowTime(c: AgentConversation): string | null {
  return c.lastMessageAt ? formatSessionTime(c.lastMessageAt, now, locale.value, t('student.timeYesterday')) : null
}
</script>

<template>
  <div v-if="conversations.isLoading.value" class="flex justify-center py-12">
    <AppSpinner :label="t('auth.loading')" />
  </div>
  <LoadError
    v-else-if="conversations.isError.value"
    :message="t('student.agentConversationsLoadFailed')"
    :retry-label="t('student.commonTryAgain')"
    @retry="conversations.refetch()"
  />
  <EmptyNote v-else-if="groups.length === 0" :text="t('student.agentConversationsEmpty')" />
  <template v-else>
    <div v-for="group in groups" :key="group.classId ?? 'other'">
      <h2 class="px-4 pt-4 pb-1 text-xs font-semibold tracking-wide text-text-tertiary uppercase">
        {{ group.classId === null ? t('student.agentConversationsOtherClass') : (group.classLabel || t('student.agentConversationsUntitledClass')) }}
      </h2>
      <ConversationRow
        v-for="c in group.conversations"
        :key="c.id"
        :to="`/c/${encodeURIComponent(c.id)}`"
        :title="rowTitle(c)"
        :time="rowTime(c)"
        :unread="c.unreadCount"
        :selected="c.id === props.selectedConversationId"
      />
    </div>
    <LoadError
      v-if="conversations.isFetchNextPageError.value"
      :message="t('student.agentConversationsLoadMoreFailed')"
      :retry-label="t('student.commonTryAgain')"
      @retry="conversations.fetchNextPage()"
    />
    <div v-else-if="conversations.hasNextPage.value" class="flex justify-center p-4">
      <button
        type="button"
        class="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-primary hover:bg-secondary disabled:opacity-50"
        :disabled="conversations.isFetchingNextPage.value"
        @click="conversations.fetchNextPage()"
      >{{ t('auth.loadMore') }}</button>
    </div>
  </template>
</template>
