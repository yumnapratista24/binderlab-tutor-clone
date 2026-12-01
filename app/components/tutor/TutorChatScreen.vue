<script setup lang="ts">
import ChatComposer from '~/components/chat/ChatComposer.vue'
import MessageList from '~/components/chat/MessageList.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import TutorNavbar from './TutorNavbar.vue'
import type { Agent } from '~/lib/tutor/agent-message'
import { tutorTopicSelectMessage } from '~/lib/tutor/gap-tracker'
import { networkErrorMessage } from '~/lib/tutor/send-error'
import type { TutorChatOptions } from '~/composables/useTutorChat'

const props = withDefaults(
  defineProps<{ conversationId: string, agent: Agent, backTo?: string | null, chatOptions?: TutorChatOptions }>(),
  { backTo: null, chatOptions: () => ({}) }
)
const { t } = useI18n()

const chat = useTutorChat(props.conversationId, props.chatOptions)
const tutor = useTutorConversation(props.conversationId, chat.turnSettled)
const composer = ref<InstanceType<typeof ChatComposer> | null>(null)

const loadErrorText = computed(() =>
  chat.loadError.value
    ? networkErrorMessage(chat.loadError.value, t('student.agentChatLoadFailed'), (k, p) => t(k, p ?? {}))
    : ''
)

const thinking = computed(() => chat.messages.value.some(m => m.role === 'ASSISTANT' && m.status === 'PENDING' && m.content === ''))

async function onSend(text: string) {
  if ((await chat.send(text)) === 'in-flight') composer.value?.restoreDraft(text)
}

function onSelectTopic(label: string) {
  void chat.send(tutorTopicSelectMessage(label))
}

onMounted(() => void chat.load())
defineExpose({ chat, tutor })
</script>

<template>
  <div class="flex h-dvh flex-col bg-white wide:h-auto wide:min-h-0 wide:flex-1">
    <slot name="above" />
    <TutorNavbar
      :agent="props.agent"
      :card="chat.reportCard.value"
      :conversation="tutor.conversation.value"
      :back-to="props.backTo"
      :skip="tutor.skip"
      :dispute="tutor.dispute"
      :thinking="thinking"
    />
    <main class="mx-auto flex min-h-0 w-full max-w-[760px] flex-1 flex-col">
      <div v-if="chat.loading.value" class="flex flex-1 items-center justify-center" data-testid="chat-loading">
        <AppSpinner :label="t('student.agentThinking')" />
      </div>
      <div v-else-if="chat.loadError.value" class="flex flex-1 items-center justify-center p-6 text-center" data-testid="chat-error">
        <p class="text-text-secondary">{{ loadErrorText }}</p>
      </div>
      <div v-else-if="chat.messages.value.length === 0" class="flex flex-1 items-center justify-center p-6" data-testid="chat-empty">
        <p class="text-text-secondary">{{ t('student.agentChatSayHi', { name: props.agent.name }) }}</p>
      </div>
      <MessageList
        v-else
        :messages="chat.messages.value"
        :has-more="chat.hasMore.value"
        :loading-more="chat.loadingMore.value"
        :can-retry="chat.canRetry.value"
        @load-more="chat.loadMore()"
        @retry="chat.retryLast()"
        @select-topic="onSelectTopic"
      />
      <ChatComposer
        ref="composer"
        v-if="!chat.loading.value && !chat.loadError.value"
        :placeholder="t('student.agentChatComposerHint', { name: props.agent.name })"
        :disabled="chat.busy.value"
        @send="onSend"
      />
    </main>
  </div>
</template>
