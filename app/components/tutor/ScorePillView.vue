<script setup lang="ts">
import FocusPanel from './FocusPanel.vue'
import FocusPopover from './FocusPopover.vue'
import type { TutorGapRowAction } from '~/lib/tutor/gap-tracker'
import { assessmentHasScore, type TutorReportAssessment } from '~/lib/tutor/report-card'
import type { TutorTopicProgress } from '~/lib/tutor/topic-progress'

const props = withDefaults(
  defineProps<{
    assessment: TutorReportAssessment
    progress: TutorTopicProgress
    activeTopicId?: string | null
    actionBusy?: TutorGapRowAction | null
    actionsEnabled?: boolean
  }>(),
  { activeTopicId: null, actionBusy: null, actionsEnabled: false }
)
const emit = defineEmits<{ skip: [], dispute: [] }>()
const { t } = useI18n()

const pillText = computed(() => {
  const parts: string[] = []
  if (assessmentHasScore(props.assessment)) {
    parts.push(t('student.tutorScoreValue', { score: String(props.assessment.score), max: String(props.assessment.maxScore) }))
  }
  parts.push(t('student.tutorTopicProgressLabel', { done: String(props.progress.done), total: String(props.progress.total) }))
  return parts.join('  ')
})

const fraction = computed(() => (props.progress.total > 0 ? props.progress.done / props.progress.total : 0))
</script>

<template>
  <FocusPopover>
    <template #anchor="{ toggle, open, panelId }">
      <button
        type="button"
        aria-haspopup="dialog"
        :aria-expanded="open"
        :aria-controls="open ? panelId : undefined"
        class="flex min-w-24 max-w-40 cursor-pointer flex-col items-stretch rounded-xl bg-bg-secondary px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        data-testid="score-pill"
        @click="toggle"
      >
        <span class="flex min-w-0 items-center gap-0.5">
          <span class="min-w-0 truncate text-[13px] font-bold whitespace-pre text-text-primary" data-testid="score-pill-text">{{ pillText }}</span>
          <Icon name="material-symbols:chevron-right" size="16" class="shrink-0 text-text-tertiary" aria-hidden="true" />
        </span>
        <span class="mt-1.5 block h-1 w-full overflow-hidden rounded bg-border-subtle" aria-hidden="true">
          <span class="block h-full bg-primary" :style="{ width: `${fraction * 100}%` }" data-testid="score-pill-bar" />
        </span>
      </button>
    </template>
    <FocusPanel
      :title="props.assessment.title"
      :score="props.assessment.score"
      :max-score="props.assessment.maxScore"
      :topics="props.progress.topics"
      :active-topic-id="props.activeTopicId"
      :action-busy="props.actionBusy"
      :actions-enabled="props.actionsEnabled"
      @skip="emit('skip')"
      @dispute="emit('dispute')"
    />
  </FocusPopover>
</template>
