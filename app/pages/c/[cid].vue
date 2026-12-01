<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import ChatStatus from '~/components/tutor/ChatStatus.vue'
import TutorChatScreen from '~/components/tutor/TutorChatScreen.vue'
import type { Agent } from '~/lib/tutor/agent-message'
import { isMap, maps, pick, str } from '~/lib/tutor/dart'
import { errorStatus, networkErrorMessage } from '~/lib/tutor/send-error'
import { synthesizeTutorAgents, tutorClassFromJson } from '~/lib/tutor/sessions'

definePageMeta({ layout: 'chat' })
useSeoMeta({ robots: 'noindex, nofollow' })

const route = useRoute()
const { t } = useI18n()
const { api } = useApi()
const { whenReady } = useSession()
const cid = computed(() => String(route.params.cid ?? ''))

const authed = ref(false)

const tutors = useQuery({
  queryKey: ['tutors'],
  queryFn: async () => maps(await api('/api/v3/tutors')).map(tutorClassFromJson),
  enabled: authed
})

const conversation = useQuery({
  queryKey: computed(() => ['agent-conversation', cid.value]),
  queryFn: async () => {
    const data: unknown = await api(`/api/v3/ai-agents/conversations/${encodeURIComponent(cid.value)}`)
    const body = isMap(data) ? data : {}
    return { botId: str(pick(body, ['bot_id', 'botId'])), title: str(body.title) }
  },
  enabled: authed
})

const agent = computed<Agent | null>(() => {
  const conv = conversation.data.value
  if (!conv) return null
  const agents = synthesizeTutorAgents(tutors.data.value ?? [])
  const found = agents.find(a => a.id === conv.botId) ?? agents[0]
  return found ?? { id: conv.botId ?? '', name: 'AI Tutor', username: null, avatar: null, isTutor: true }
})

const notFound = computed(() => errorStatus(conversation.error.value) === 404)
const failed = computed(() => conversation.isError.value && !notFound.value)
const errorText = computed(() =>
  networkErrorMessage(conversation.error.value, t('student.agentDmOpenFailed'), (k, p) => t(k, p ?? {}))
)
const ready = computed(() => agent.value !== null && !tutors.isLoading.value)

useHead(() => ({ title: conversation.data.value?.title ?? agent.value?.name ?? 'Tutor' }))

onMounted(async () => {
  const session = await whenReady()
  if (!session) {
    await navigateTo(`/login?next=${encodeURIComponent(route.fullPath)}`)
    return
  }
  authed.value = true
  api(`/api/v3/ai-agents/conversations/${encodeURIComponent(cid.value)}/read`, { method: 'PUT', body: {} }).catch(() => undefined)
})
</script>

<template>
  <ChatStatus
    v-if="notFound"
    state="message"
    :message="t('student.standalone.sessions.notFound')"
    :link-label="t('student.standalone.sessions.allMySessions')"
    link-to="/"
  />
  <ChatStatus
    v-else-if="failed"
    state="message"
    :message="errorText"
    :action-label="t('student.commonTryAgain')"
    @action="conversation.refetch()"
  />
  <TutorChatScreen v-else-if="ready && agent" :key="cid" :conversation-id="cid" :agent="agent" back-to="/" />
  <ChatStatus v-else state="loading" />
</template>
