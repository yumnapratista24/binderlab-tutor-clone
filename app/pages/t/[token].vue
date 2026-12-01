<script setup lang="ts">
import ChatStatus from '~/components/tutor/ChatStatus.vue'
import SessionBar from '~/components/tutor/SessionBar.vue'
import TutorChatScreen from '~/components/tutor/TutorChatScreen.vue'
import type { Agent } from '~/lib/tutor/agent-message'
import { isMap, pick, str } from '~/lib/tutor/dart'
import { errorStatus, networkErrorMessage } from '~/lib/tutor/send-error'

definePageMeta({ layout: 'chat' })
useSeoMeta({ robots: 'noindex, nofollow' })

const route = useRoute()
const { t, setLocale } = useI18n()
const { api } = useApi()
const token = computed(() => String(route.params.token ?? ''))

type Resolved = { conversationId: string, title: string | null, agent: Agent }
const state = ref<'loading' | 'invalid' | 'error' | 'ok'>('loading')
const resolved = shallowRef<Resolved | null>(null)
const failure = shallowRef<unknown>(null)

async function resolveToken() {
  state.value = 'loading'
  try {
    const data: unknown = await api(`/api/t/${encodeURIComponent(token.value)}`)
    const body = isMap(data) ? data : {}
    const agent = isMap(body.agent) ? body.agent : {}
    const locale = route.query.lang === 'en' ? 'en' : str(body.locale)
    if (locale === 'id' || locale === 'en') await setLocale(locale)
    resolved.value = {
      conversationId: str(pick(body, ['conversation_id', 'conversationId'])) ?? '',
      title: str(body.title),
      agent: {
        id: str(agent.id) ?? '',
        name: str(agent.name) ?? 'AI Tutor',
        username: str(agent.username),
        avatar: str(agent.avatar),
        isTutor: true
      }
    }
    state.value = resolved.value.conversationId ? 'ok' : 'invalid'
  } catch (e) {
    failure.value = e
    const status = errorStatus(e)
    state.value = status === 404 || status === 401 ? 'invalid' : 'error'
  }
}

const errorText = computed(() =>
  networkErrorMessage(failure.value, t('student.agentChatLoadFailed'), (k, p) => t(k, p ?? {}))
)

useHead(() => ({ title: resolved.value?.title ?? resolved.value?.agent.name ?? 'Tutor' }))

onMounted(resolveToken)
</script>

<template>
  <div class="wide:flex wide:h-dvh wide:justify-center wide:bg-secondary wide:p-(--canvas-padding)" data-testid="solo-canvas">
    <div class="wide:flex wide:min-h-0 wide:w-full wide:max-w-(--solo-panel-max-width) wide:flex-col wide:overflow-hidden wide:rounded-(--panel-radius) wide:bg-white">
      <ChatStatus v-if="state === 'loading'" state="loading" />
      <ChatStatus v-else-if="state === 'invalid'" state="message" :message="t('student.standalone.token.invalid')" />
      <ChatStatus
        v-else-if="state === 'error'"
        state="message"
        :message="errorText"
        :action-label="t('student.commonTryAgain')"
        @action="resolveToken"
      />
      <TutorChatScreen v-else-if="resolved" :conversation-id="resolved.conversationId" :agent="resolved.agent">
        <template #above>
          <SessionBar />
        </template>
      </TutorChatScreen>
    </div>
  </div>
</template>
