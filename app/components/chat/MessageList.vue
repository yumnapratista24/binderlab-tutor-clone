<script setup lang="ts">
import MessageBubble from './MessageBubble.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import type { AgentMessage } from '~/lib/tutor/agent-message'

const props = withDefaults(defineProps<{ messages: AgentMessage[], hasMore: boolean, loadingMore: boolean, canRetry?: boolean }>(), { canRetry: false })
const emit = defineEmits<{ loadMore: [], retry: [], selectTopic: [label: string] }>()
const scroller = ref<HTMLElement | null>(null)
const LOAD_MORE_THRESHOLD = 300

function nearBottom(el: HTMLElement) {
  return el.scrollHeight - el.scrollTop - el.clientHeight < 120
}

function scrollToBottom() {
  const el = scroller.value
  if (el) el.scrollTop = el.scrollHeight
}

function onScroll() {
  const el = scroller.value
  if (!el || !props.hasMore || props.loadingMore) return
  if (el.scrollTop < LOAD_MORE_THRESHOLD) emit('loadMore')
}

function fillViewport() {
  const el = scroller.value
  if (!el || !props.hasMore || props.loadingMore) return
  if (el.clientHeight > 0 && el.scrollHeight <= el.clientHeight + 1) emit('loadMore')
}

watch(() => [props.hasMore, props.loadingMore, props.messages.length], () => nextTick(fillViewport))

watch(
  () => props.messages,
  async (next, prev) => {
    const el = scroller.value
    if (!el) return
    const prevFirst = prev?.[0]?.id
    const prevLast = prev?.[prev.length - 1]?.id
    const nextLast = next[next.length - 1]?.id
    const prepended = !!prev && prev.length > 0 && next[0]?.id !== prevFirst && nextLast === prevLast
    const wasNearBottom = nearBottom(el)
    const fromBottom = el.scrollHeight - el.scrollTop
    await nextTick()
    if (prepended) el.scrollTop = el.scrollHeight - fromBottom
    else if (!prev || prev.length === 0 || nextLast !== prevLast || wasNearBottom) scrollToBottom()
  }
)

onMounted(() => nextTick(() => {
  scrollToBottom()
  fillViewport()
}))
</script>

<template>
  <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="message-list" @scroll.passive="onScroll">
    <div class="px-2 py-2.5" role="log" aria-live="polite" aria-relevant="additions">
      <div v-if="props.hasMore" class="flex justify-center py-3" data-testid="load-more">
        <AppSpinner :size="18" :stroke="2" />
      </div>
      <MessageBubble
        v-for="(m, i) in props.messages"
        :key="m.id"
        :message="m"
        :retryable="props.canRetry && i === props.messages.length - 1"
        @retry="emit('retry')"
        @select-topic="(label) => emit('selectTopic', label)"
      />
    </div>
  </div>
</template>
