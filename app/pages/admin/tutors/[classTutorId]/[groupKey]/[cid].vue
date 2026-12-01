<script setup lang="ts">
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/vue-query'
import EventsTimeline from '~/components/admin/EventsTimeline.vue'
import GapStatusPanel from '~/components/admin/GapStatusPanel.vue'
import LlmCallsTable from '~/components/admin/LlmCallsTable.vue'
import OpsCard from '~/components/admin/OpsCard.vue'
import TranscriptHeader from '~/components/admin/TranscriptHeader.vue'
import MessageBubble from '~/components/chat/MessageBubble.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import {
  adminConversationDetailFromJson,
  disputeReasonByGap,
  llmCallsFromJson,
  tutorEventsFromJson
} from '~/lib/admin/conversation'
import { adminObserverPath } from '~/lib/admin/nav'
import { TRANSCRIPT_PAGE_SIZE, TRANSCRIPT_TABS, type TranscriptTab } from '~/lib/admin/transcript'
import { agentMessagesFromJson } from '~/lib/tutor/agent-message'
import { mergeOlderAgentMessages, openingReportCard } from '~/lib/tutor/message-paging'

definePageMeta({ layout: 'admin' })

const { t } = useI18n()
const route = useRoute()
const { api } = useAdminApi()
const queryClient = useQueryClient()

const cid = computed(() => String(route.params.cid ?? ''))
const classTutorId = computed(() => String(route.params.classTutorId ?? ''))
const groupKey = computed(() => String(route.params.groupKey ?? ''))
const base = computed(() => `/api/admin/conversations/${encodeURIComponent(cid.value)}`)
const tab = ref<TranscriptTab>('transcript')

const detail = useQuery({
  queryKey: computed(() => ['admin', 'conversation', cid.value]),
  queryFn: async () => adminConversationDetailFromJson(await api(base.value))
})

const messagesQuery = useInfiniteQuery({
  queryKey: computed(() => ['admin', 'transcript', cid.value]),
  initialPageParam: null as string | null,
  queryFn: async ({ pageParam }) =>
    agentMessagesFromJson(
      await api(`/api/tutoring/observer/conversations/${encodeURIComponent(cid.value)}/messages`, {
        query: { limit: TRANSCRIPT_PAGE_SIZE, before: pageParam ?? undefined }
      })
    ),
  getNextPageParam: last => (last.length >= TRANSCRIPT_PAGE_SIZE ? (last[0]?.id ?? undefined) : undefined)
})

const events = useQuery({
  queryKey: computed(() => ['admin', 'events', cid.value]),
  enabled: computed(() => tab.value === 'status' || tab.value === 'events'),
  queryFn: async () => tutorEventsFromJson(await api(`${base.value}/events`))
})

const calls = useQuery({
  queryKey: computed(() => ['admin', 'llm-calls', cid.value]),
  enabled: computed(() => tab.value === 'calls'),
  queryFn: async () => llmCallsFromJson(await api(`${base.value}/llm-calls`))
})

const messages = computed(() =>
  (messagesQuery.data.value?.pages ?? []).reduce((acc, page) => mergeOlderAgentMessages(acc, page), [] as ReturnType<typeof agentMessagesFromJson>)
)
const card = computed(() => openingReportCard(messages.value))
const disputeReasons = computed(() => disputeReasonByGap(events.data.value ?? []))
const backTo = computed(() => adminObserverPath(classTutorId.value, groupKey.value))

useSeoMeta({ title: () => t('admin.nav.tutors') })

watch(
  cid,
  async (id) => {
    if (!id) return
    try {
      await api(`/api/tutoring/observer/conversations/${encodeURIComponent(id)}/read`, { method: 'PUT', body: {} })
      await queryClient.invalidateQueries({ queryKey: ['admin', 'observer'] })
    } catch {
      return
    }
  },
  { immediate: true }
)

function tabId(name: TranscriptTab) {
  return `transcript-tab-${name}`
}

function onTabKeydown(e: KeyboardEvent) {
  const idx = TRANSCRIPT_TABS.indexOf(tab.value)
  const next = e.key === 'ArrowRight' ? idx + 1 : e.key === 'ArrowLeft' ? idx - 1 : null
  if (next === null) return
  e.preventDefault()
  const target = TRANSCRIPT_TABS[(next + TRANSCRIPT_TABS.length) % TRANSCRIPT_TABS.length]!
  tab.value = target
  nextTick(() => document.getElementById(tabId(target))?.focus())
}
</script>

<template>
  <div class="flex min-w-0 flex-1 flex-col wide:h-dvh">
    <div v-if="detail.isLoading.value" class="flex flex-1 items-center justify-center py-16"><AppSpinner :label="t('auth.loading')" /></div>
    <LoadError v-else-if="detail.isError.value" :message="t('admin.observer.transcriptLoadFailed')" :retry-label="t('student.commonTryAgain')" @retry="detail.refetch()" />
    <template v-else-if="detail.data.value">
      <TranscriptHeader :detail="detail.data.value" :card="card" :group-key="groupKey" :back-to="backTo" />
      <div role="tablist" :aria-label="t('admin.nav.tutors')" class="flex gap-1 overflow-x-auto border-b border-header-border px-3" @keydown="onTabKeydown">
        <button
          v-for="name in TRANSCRIPT_TABS"
          :id="tabId(name)"
          :key="name"
          type="button"
          role="tab"
          :aria-selected="tab === name"
          :aria-controls="`${tabId(name)}-panel`"
          :tabindex="tab === name ? 0 : -1"
          class="shrink-0 cursor-pointer border-b-2 px-3 py-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          :class="tab === name ? 'border-primary font-semibold text-primary' : 'border-transparent text-text-secondary'"
          @click="tab = name"
        >{{ t(`admin.tabs.${name}`) }}</button>
      </div>

      <div :id="`${tabId(tab)}-panel`" role="tabpanel" :aria-labelledby="tabId(tab)" class="min-h-0 flex-1 overflow-y-auto">
        <template v-if="tab === 'transcript'">
          <div v-if="messagesQuery.isLoading.value" class="flex justify-center py-12"><AppSpinner :label="t('auth.loading')" /></div>
          <LoadError v-else-if="messagesQuery.isError.value && messages.length === 0" :message="t('admin.observer.transcriptLoadFailed')" :retry-label="t('student.commonTryAgain')" @retry="messagesQuery.refetch()" />
          <EmptyNote v-else-if="messages.length === 0" :text="t('admin.observer.transcriptEmpty')" />
          <div v-else class="mx-auto w-full max-w-[760px] px-2 py-2.5">
            <div v-if="messagesQuery.hasNextPage.value" class="flex justify-center pb-2">
              <button
                type="button"
                class="cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold text-primary hover:bg-secondary disabled:opacity-50"
                :disabled="messagesQuery.isFetchingNextPage.value"
                @click="messagesQuery.fetchNextPage()"
              >{{ t('student.standalone.common.loadMore') }}</button>
            </div>
            <template v-for="m in messages" :key="m.id">
              <MessageBubble :message="m" :topics-enabled="false" />
              <details v-if="m.reasoning && m.status !== 'PENDING'" class="mb-1 px-3 text-xs text-reasoning-text">
                <summary class="cursor-pointer">{{ t('student.agentShowReasoning') }}</summary>
                <p class="mt-1 whitespace-pre-wrap">{{ m.reasoning }}</p>
              </details>
            </template>
          </div>
        </template>

        <div v-else-if="tab === 'status'" class="flex flex-col gap-6 p-4">
          <OpsCard :detail="detail.data.value" />
          <LoadError v-if="events.isError.value" :message="t('admin.events.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="events.refetch()" />
          <GapStatusPanel :gaps="detail.data.value.gaps" :dispute-reasons="disputeReasons" />
        </div>

        <div v-else-if="tab === 'events'" class="p-4">
          <div v-if="events.isLoading.value" class="flex justify-center py-8"><AppSpinner :label="t('auth.loading')" /></div>
          <LoadError v-else-if="events.isError.value" :message="t('admin.events.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="events.refetch()" />
          <EventsTimeline v-else :events="events.data.value ?? []" :gaps="detail.data.value.gaps" />
        </div>

        <div v-else class="p-4">
          <div v-if="calls.isLoading.value" class="flex justify-center py-8"><AppSpinner :label="t('auth.loading')" /></div>
          <LoadError v-else-if="calls.isError.value" :message="t('admin.calls.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="calls.refetch()" />
          <LlmCallsTable v-else :calls="calls.data.value ?? []" />
        </div>
      </div>
      <p class="border-t border-header-border bg-bg-secondary px-4 py-3 text-center text-[13px] text-text-secondary">{{ t('admin.observer.readOnlyNotice') }}</p>
    </template>
  </div>
</template>
