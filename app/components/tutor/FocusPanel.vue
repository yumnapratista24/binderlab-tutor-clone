<script setup lang="ts">
import AppBadge from '~/components/ui/AppBadge.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import type { TutorGapRowAction } from '~/lib/tutor/gap-tracker'
import { topicStatusBadgeVariant, topicStatusLabelKey } from '~/lib/tutor/status-ui'
import type { TutorTopicView } from '~/lib/tutor/topic-progress'

const props = withDefaults(
  defineProps<{
    title: string | null
    score: number | null
    maxScore: number | null
    topics: TutorTopicView[]
    activeTopicId?: string | null
    actionBusy?: TutorGapRowAction | null
    actionsEnabled?: boolean
  }>(),
  { activeTopicId: null, actionBusy: null, actionsEnabled: false }
)
const emit = defineEmits<{ skip: [], dispute: [] }>()
const { t } = useI18n()

const titleText = computed(() => {
  const parts: string[] = []
  const title = (props.title ?? '').trim()
  if (title !== '') parts.push(title)
  if (props.score !== null && props.maxScore !== null) {
    parts.push(t('student.tutorReportScore', { score: String(props.score), max: String(props.maxScore) }))
  }
  return parts.join(' · ')
})

const isActive = (topic: TutorTopicView) =>
  props.activeTopicId !== null && topic.topicId === props.activeTopicId && props.actionsEnabled
</script>

<template>
  <div class="flex max-h-[inherit] min-h-0 flex-col items-start">
    <p v-if="titleText !== ''" class="text-lg font-bold text-text-primary" data-testid="focus-title">{{ titleText }}</p>
    <div class="h-3 shrink-0" />
    <p id="tutor-focus-heading" class="text-[13px] font-bold text-text-secondary">{{ t('student.tutorFocusHeading') }}</p>
    <div class="h-2 shrink-0" />
    <ul class="min-h-0 w-full overflow-y-auto">
      <li v-for="(topic, i) in props.topics" :key="topic.topicId ?? `other-${i}`" class="py-2" data-testid="focus-topic">
        <div class="flex items-start gap-2">
          <span class="min-w-0 flex-1 text-[15px] font-semibold text-text-primary">{{ topic.label ?? t('student.tutorGapTopicOther') }}</span>
          <AppBadge :label="t(topicStatusLabelKey(topic.status))" :variant="topicStatusBadgeVariant(topic.status)" />
        </div>
        <div v-if="topic.missSummary?.trim()" class="mt-1 flex items-start gap-1">
          <Icon name="material-symbols:close" size="16" class="mt-px shrink-0 text-destructive" aria-hidden="true" />
          <span class="min-w-0 flex-1 text-[13px] leading-[1.4] text-destructive">{{ topic.missSummary.trim() }}</span>
        </div>
        <div v-if="isActive(topic)" class="mt-1.5 flex items-center gap-2" data-testid="focus-actions">
          <button
            type="button"
            class="inline-flex min-h-7 cursor-pointer items-center rounded-md px-3 py-1.5 text-[13px] font-bold disabled:cursor-default"
            :class="props.actionBusy === null ? 'text-primary' : 'text-text-tertiary'"
            :disabled="props.actionBusy !== null"
            :aria-busy="props.actionBusy === 'skip'"
            @click="emit('skip')"
          >
            <AppSpinner v-if="props.actionBusy === 'skip'" :size="14" :stroke="2" :label="t('student.tutorGapActionSkip')" />
            <span v-else>{{ t('student.tutorGapActionSkip') }}</span>
          </button>
          <button
            type="button"
            class="inline-flex min-h-7 cursor-pointer items-center rounded-md px-3 py-1.5 text-[13px] font-bold disabled:cursor-default"
            :class="props.actionBusy === null ? 'text-primary' : 'text-text-tertiary'"
            :disabled="props.actionBusy !== null"
            :aria-busy="props.actionBusy === 'dispute'"
            @click="emit('dispute')"
          >
            <AppSpinner v-if="props.actionBusy === 'dispute'" :size="14" :stroke="2" :label="t('student.tutorGapActionDispute')" />
            <span v-else>{{ t('student.tutorGapActionDispute') }}</span>
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>
