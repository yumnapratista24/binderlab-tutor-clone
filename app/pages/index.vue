<script setup lang="ts">
import { useInfiniteQuery, useQuery } from '@tanstack/vue-query'
import ConversationRow from '~/components/sessions/ConversationRow.vue'
import ProfileName from '~/components/sessions/ProfileName.vue'
import TutorAgentRow from '~/components/sessions/TutorAgentRow.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import { formatSessionTime } from '~/lib/format'
import { maps } from '~/lib/tutor/dart'
import {
  agentConversationFromJson,
  groupAgentConversationsByClass,
  synthesizeTutorAgents,
  tutorClassFromJson,
  tutorSubtitleFor,
  type AgentConversation
} from '~/lib/tutor/sessions'

definePageMeta({ middleware: 'auth' })

const PAGE_SIZE = 50

const { t, locale } = useI18n()
const { api } = useApi()
const { me, claim, logout } = useAccount()

useSeoMeta({ title: () => t('student.standalone.sessions.title'), robots: 'noindex, nofollow' })

const tutors = useQuery({
  queryKey: ['tutors'],
  queryFn: async () => maps(await api('/api/v3/tutors')).map(tutorClassFromJson)
})

const agents = computed(() => synthesizeTutorAgents(tutors.data.value ?? []))
const selectedId = ref<string | null>(null)
const mobileView = ref<'agents' | 'conversations'>('agents')
const activeAgent = computed(() => agents.value.find(a => a.id === selectedId.value) ?? agents.value[0] ?? null)
const singleAgent = computed(() => agents.value.length === 1)
const showAgentPane = computed(() => !singleAgent.value)
const showConversationPane = computed(() => singleAgent.value || mobileView.value === 'conversations')

const conversations = useInfiniteQuery({
  queryKey: computed(() => ['agent-conversations', activeAgent.value?.id ?? null]),
  enabled: computed(() => activeAgent.value !== null),
  initialPageParam: 0,
  staleTime: 0,
  refetchOnMount: 'always',
  queryFn: async ({ pageParam }) => {
    const id = encodeURIComponent(activeAgent.value!.id)
    const rows = await api(`/api/v3/ai-agents/${id}/conversations`, { query: { limit: PAGE_SIZE, offset: pageParam } })
    return maps(rows).map(agentConversationFromJson)
  },
  getNextPageParam: (last, all) => (last.length === PAGE_SIZE ? all.length * PAGE_SIZE : undefined)
})

const groups = computed(() => groupAgentConversationsByClass((conversations.data.value?.pages ?? []).flat()))

const displayName = computed(() => me.value?.displayName?.trim() || me.value?.email || '')
const now = new Date()

function select(id: string) {
  selectedId.value = id
  mobileView.value = 'conversations'
}

function rowTitle(c: AgentConversation): string {
  return c.tutorAssessmentLabel?.trim() || c.title?.trim() || t('student.agentNewChat')
}

function rowTime(c: AgentConversation): string | null {
  return c.lastMessageAt ? formatSessionTime(c.lastMessageAt, now, locale.value, t('student.timeYesterday')) : null
}

async function saveName(name: string) {
  await api('/api/me', { method: 'PATCH', body: { display_name: name } })
  await claim()
}

onMounted(() => {
  if (!me.value) void claim()
})
</script>

<template>
  <div class="mx-auto flex min-h-dvh max-w-[960px] flex-col">
    <header class="flex items-center justify-between gap-3 border-b border-header-border px-4 py-3">
      <div class="min-w-0">
        <h1 class="text-xl font-bold text-text-primary">{{ t('student.standalone.sessions.title') }}</h1>
        <ProfileName v-if="displayName" :name="displayName" :save="saveName" />
      </div>
      <button
        type="button"
        class="shrink-0 cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary"
        @click="logout"
      >{{ t('auth.logout') }}</button>
    </header>

    <div v-if="tutors.isLoading.value" class="flex flex-1 items-center justify-center py-16">
      <AppSpinner :label="t('auth.loading')" />
    </div>
    <LoadError
      v-else-if="tutors.isError.value"
      :message="t('student.aiAgentsLoadFailed')"
      :retry-label="t('student.commonTryAgain')"
      @retry="tutors.refetch()"
    />
    <EmptyNote v-else-if="agents.length === 0" :text="t('student.standalone.sessions.empty')" />

    <div v-else class="grid flex-1 wide:grid-cols-[320px_1fr]">
      <nav
        v-if="showAgentPane"
        :aria-label="t('student.aiTutorBadge')"
        class="border-b border-header-border wide:border-r wide:border-b-0"
        :class="mobileView === 'agents' ? 'block' : 'hidden wide:block'"
      >
        <TutorAgentRow
          v-for="agent in agents"
          :key="agent.id"
          :agent="agent"
          :subtitle="tutorSubtitleFor(agent.id, tutors.data.value ?? [])"
          :selected="activeAgent?.id === agent.id"
          :badge-label="t('student.aiTutorBadge')"
          @select="select(agent.id)"
        />
      </nav>

      <section :class="showConversationPane ? 'block' : 'hidden wide:block'">
        <button
          v-if="showAgentPane"
          type="button"
          class="flex cursor-pointer items-center gap-1 px-4 py-3 text-sm font-semibold text-primary wide:hidden"
          @click="mobileView = 'agents'"
        >
          <Icon name="material-symbols:arrow-back" size="18" />
          {{ t('student.commonBack') }}
        </button>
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
      </section>
    </div>
  </div>
</template>
