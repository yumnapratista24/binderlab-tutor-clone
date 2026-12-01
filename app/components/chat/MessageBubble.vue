<script setup lang="ts">
import BubbleAction from './BubbleAction.vue'
import MarkdownBody from './MarkdownBody.vue'
import SourcesList from './SourcesList.vue'
import TopicChips from '~/components/tutor/TopicChips.vue'
import { linkifyPlainText } from '~/lib/chat/markdown'
import { isFailed, isPending, topicChoices, type AgentMessage } from '~/lib/tutor/agent-message'
import { splitThinking } from '~/lib/tutor/thinking-split'

const props = withDefaults(defineProps<{ message: AgentMessage, topicsEnabled?: boolean, retryable?: boolean }>(), {
  topicsEnabled: true,
  retryable: false
})
const emit = defineEmits<{ retry: [], selectTopic: [label: string] }>()
const { t } = useI18n()
const toast = useToast()

const isUser = computed(() => props.message.role === 'USER')
const failed = computed(() => isFailed(props.message))
const pending = computed(() => isPending(props.message))
const answer = computed(() => splitThinking(props.message.content).answer)
const userSegments = computed(() => linkifyPlainText(props.message.content))
const choices = computed(() => (props.topicsEnabled ? topicChoices(props.message) : null))
const showBody = computed(() => answer.value !== '' || pending.value || failed.value)
const failedText = computed(() => (props.message.content !== '' ? props.message.content : t('student.agentStreamFailed')))
const showFooter = computed(() => !pending.value && (answer.value !== '' || (failed.value && props.retryable)))

async function copy() {
  try {
    await navigator.clipboard.writeText(answer.value)
    toast.snack(t('student.commonCopiedToClipboard'), 900)
  } catch {
    return
  }
}
</script>

<template>
  <div v-if="isUser" class="flex justify-end px-3 py-1" data-testid="bubble-user">
    <div class="max-w-[80%] rounded-[16px_16px_4px_16px] bg-bubble-mine px-[14px] py-[10px] text-[15px] whitespace-pre-wrap text-text-primary [overflow-wrap:anywhere] wide:max-w-[60%]">
      <template v-for="(seg, i) in userSegments" :key="i">
        <a v-if="seg.href" :href="seg.href" target="_blank" rel="noopener noreferrer" class="text-chat-link underline">{{ seg.text }}</a>
        <template v-else>{{ seg.text }}</template>
      </template>
    </div>
  </div>
  <div v-else class="px-3 py-1" data-testid="bubble-assistant" :data-status="props.message.status">
    <template v-if="showBody">
      <p v-if="failed" class="text-sm whitespace-pre-wrap text-coral" role="alert">{{ failedText }}</p>
      <p v-else-if="answer === '' && pending" class="font-serif text-[15px] text-text-secondary italic" aria-live="polite">{{ t('student.agentThinking') }}</p>
      <MarkdownBody v-else :source="answer" :streaming="pending" />
    </template>
    <div v-if="choices" class="mt-2">
      <TopicChips :card="choices" @select="(label) => emit('selectTopic', label)" />
    </div>
    <SourcesList v-if="props.message.citations.length > 0" :citations="props.message.citations" />
    <div v-if="showFooter" class="mt-1 ml-0.5 flex flex-wrap gap-x-3 gap-y-1">
      <BubbleAction v-if="answer !== ''" icon="material-symbols:content-copy-outline" :label="t('student.commonCopy')" @click="copy" />
      <BubbleAction v-if="failed && props.retryable" icon="material-symbols:refresh" :label="t('student.commonRetry')" @click="emit('retry')" />
    </div>
  </div>
</template>
