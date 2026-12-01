<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import AgentConversations from '~/components/sessions/AgentConversations.vue'
import ProfileName from '~/components/sessions/ProfileName.vue'
import TutorAgentRow from '~/components/sessions/TutorAgentRow.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import { maps } from '~/lib/tutor/dart'
import { synthesizeTutorAgents, tutorClassFromJson, tutorSubtitleFor } from '~/lib/tutor/sessions'

const props = withDefaults(
  defineProps<{ panel?: boolean, selectedConversationId?: string | null, preferredAgentId?: string | null }>(),
  { panel: false, selectedConversationId: null, preferredAgentId: null }
)

const { t } = useI18n()
const { api } = useApi()
const { me, claim, logout } = useAccount()

const tutors = useQuery({
  queryKey: ['tutors'],
  queryFn: async () => maps(await api('/api/v3/tutors')).map(tutorClassFromJson)
})

const agents = computed(() => synthesizeTutorAgents(tutors.data.value ?? []))
const selectedId = ref<string | null>(null)
const mobileView = ref<'agents' | 'conversations'>('agents')
const activeAgent = computed(() =>
  agents.value.find(a => a.id === selectedId.value)
  ?? agents.value.find(a => a.id === props.preferredAgentId)
  ?? agents.value[0]
  ?? null
)
const singleAgent = computed(() => agents.value.length === 1)
const showAgentPane = computed(() => !singleAgent.value)
const showConversationPane = computed(() => singleAgent.value || mobileView.value === 'conversations')

const displayName = computed(() => me.value?.displayName?.trim() || me.value?.email || '')

function select(id: string) {
  selectedId.value = id
  mobileView.value = 'conversations'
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
  <div :class="props.panel ? 'flex min-h-0 flex-1 flex-col' : 'mx-auto flex min-h-dvh max-w-[960px] flex-col'" data-testid="student-sessions">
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

    <div v-else-if="props.panel" class="min-h-0 flex-1 overflow-y-auto">
      <AgentConversations v-if="singleAgent && activeAgent" :agent-id="activeAgent.id" :selected-conversation-id="props.selectedConversationId" />
      <nav v-else :aria-label="t('student.aiTutorBadge')">
        <template v-for="agent in agents" :key="agent.id">
          <TutorAgentRow
            :agent="agent"
            :subtitle="tutorSubtitleFor(agent.id, tutors.data.value ?? [])"
            :selected="activeAgent?.id === agent.id"
            :badge-label="t('student.aiTutorBadge')"
            @select="select(agent.id)"
          />
          <AgentConversations
            v-if="activeAgent?.id === agent.id"
            :agent-id="agent.id"
            :selected-conversation-id="props.selectedConversationId"
          />
        </template>
      </nav>
    </div>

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
        <AgentConversations v-if="activeAgent" :agent-id="activeAgent.id" />
      </section>
    </div>
  </div>
</template>
