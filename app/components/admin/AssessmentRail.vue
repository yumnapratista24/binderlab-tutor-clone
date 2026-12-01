<script setup lang="ts">
import { useQueries } from '@tanstack/vue-query'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import UnreadBadge from '~/components/ui/UnreadBadge.vue'
import { formatShortDate } from '~/lib/format'
import { maps } from '~/lib/tutor/dart'
import {
  assessmentRailItemFromJson,
  assessmentRailLabelKey,
  mergeObserverRails,
  observerRailEntryLabel,
  railEntryKey,
  withObserverClassHints,
  type AssessmentRailItem,
  type ObservedTutorAgent
} from '~/lib/admin/observer'

const RAIL_WINDOW = 3

const props = defineProps<{ agent: ObservedTutorAgent, selectedKey: string | null, to: (classTutorId: string, groupKey: string) => string }>()
const { t, locale } = useI18n()
const { api } = useAdminApi()
const expanded = ref(false)

const results = useQueries({
  queries: computed(() =>
    props.agent.classes.map(c => ({
      queryKey: ['admin', 'observer', 'rail', c.classTutorId],
      queryFn: async () => maps(await api(`/api/tutoring/observer/tutor/${encodeURIComponent(c.classTutorId)}/assessments`)).map(assessmentRailItemFromJson)
    }))
  )
})

const loading = computed(() => results.value.some(r => r.isLoading))
const failed = computed(() => results.value.some(r => r.isError))
const labelOf = (item: AssessmentRailItem) => {
  const key = assessmentRailLabelKey(item)
  return key ? t(key) : item.label!.trim()
}
const entries = computed(() =>
  withObserverClassHints(
    mergeObserverRails(props.agent.classes.map((observedClass, i) => ({ observedClass, items: results.value[i]?.data ?? [] }))),
    labelOf
  )
)
const visible = computed(() => (expanded.value ? entries.value : entries.value.slice(0, RAIL_WINDOW)))
const hidden = computed(() => entries.value.length - visible.value.length)

function retry() {
  for (const r of results.value) if (r.isError) void r.refetch()
}
</script>

<template>
  <div>
    <div v-if="loading" class="flex justify-center p-4"><AppSpinner :size="20" :label="t('auth.loading')" /></div>
    <LoadError v-else-if="failed" :message="t('admin.observer.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="retry" />
    <EmptyNote v-else-if="entries.length === 0" :text="t('admin.observer.noAssessments')" />
    <ul v-else>
      <li v-for="e in visible" :key="railEntryKey(e)">
        <NuxtLink
          :to="props.to(e.observedClass.classTutorId, e.item.groupKey)"
          class="flex items-center gap-3 py-2.5 pr-4 pl-4 hover:bg-bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary wide:pl-20"
          :class="railEntryKey(e) === props.selectedKey ? 'bg-white' : ''"
          :aria-current="railEntryKey(e) === props.selectedKey ? 'true' : undefined"
        >
          <span class="min-w-0 flex-1 truncate text-sm text-text-primary" :class="railEntryKey(e) === props.selectedKey ? 'font-semibold' : 'font-medium'">{{ observerRailEntryLabel(e, labelOf) }}</span>
          <UnreadBadge :count="e.item.unread" />
          <span v-if="e.item.publishedAt" class="shrink-0 text-xs text-text-tertiary">{{ formatShortDate(e.item.publishedAt, locale) }}</span>
        </NuxtLink>
      </li>
      <li v-if="hidden > 0" class="py-1 pl-4 wide:pl-[70px]">
        <button type="button" class="cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-primary" @click="expanded = true">{{ t('admin.observer.showMore', { count: hidden }) }}</button>
      </li>
    </ul>
  </div>
</template>
