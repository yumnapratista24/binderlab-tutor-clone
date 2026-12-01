<script setup lang="ts">
import ConfirmDialog from '~/components/ui/ConfirmDialog.vue'
import ScorePillView from './ScorePillView.vue'
import type { TutorGapActionOutcome, TutorGapRowAction } from '~/lib/tutor/gap-tracker'
import type { TutorReportCard } from '~/lib/tutor/report-card'
import { activeTutorCheckpoint, tutorLiveOrReportProgress } from '~/lib/tutor/topic-progress'
import type { TutorConversation } from '~/lib/tutor/conversation'

const props = defineProps<{
  card: TutorReportCard
  conversation: TutorConversation | null
  skip: (gapId: string) => Promise<TutorGapActionOutcome>
  dispute: (gapId: string) => Promise<TutorGapActionOutcome>
}>()

const { t } = useI18n()
const toast = useToast()
const busy = ref<TutorGapRowAction | null>(null)
const confirmOpen = ref(false)
const disputeGapId = ref<string | null>(null)

const liveGaps = computed(() => props.conversation?.gaps ?? [])
const progress = computed(() => tutorLiveOrReportProgress(liveGaps.value, props.card.gaps))
const active = computed(() => activeTutorCheckpoint(liveGaps.value))

async function runAction(action: TutorGapRowAction, run: () => Promise<TutorGapActionOutcome>) {
  if (busy.value !== null) return
  busy.value = action
  let outcome: TutorGapActionOutcome
  try {
    outcome = await run()
  } finally {
    busy.value = null
  }
  if (outcome === 'conflict') toast.error(t('student.tutorGapActionConflict'))
  else if (outcome === 'unavailable') toast.error(t('student.tutorGapActionUnavailable'))
}

function onSkip() {
  const gap = active.value
  if (gap) void runAction('skip', () => props.skip(gap.gapId))
}

function onDispute() {
  if (!active.value) return
  disputeGapId.value = active.value.gapId
  confirmOpen.value = true
}

function onConfirmDispute() {
  confirmOpen.value = false
  const gapId = disputeGapId.value
  disputeGapId.value = null
  if (gapId) void runAction('dispute', () => props.dispute(gapId))
}
</script>

<template>
  <ScorePillView
    :assessment="props.card.assessment"
    :progress="progress"
    :active-topic-id="active?.topicId ?? null"
    :action-busy="busy"
    :actions-enabled="active !== null"
    @skip="onSkip"
    @dispute="onDispute"
  />
  <ConfirmDialog
    :open="confirmOpen"
    :title="t('student.tutorGapDisputeTitle')"
    :body="t('student.tutorGapDisputeBody')"
    :confirm-label="t('student.tutorGapDisputeConfirm')"
    :cancel-label="t('student.commonCancel')"
    @confirm="onConfirmDispute"
    @cancel="confirmOpen = false"
  />
</template>
