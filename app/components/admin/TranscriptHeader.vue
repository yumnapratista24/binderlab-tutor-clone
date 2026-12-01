<script setup lang="ts">
import ScorePillView from '~/components/tutor/ScorePillView.vue'
import AssessmentResultButton from '~/components/tutor/AssessmentResultButton.vue'
import AppBadge from '~/components/ui/AppBadge.vue'
import type { AdminConversationDetail } from '~/lib/admin/conversation'
import { isLegacyGroupKey } from '~/lib/admin/observer'
import { tutorHeaderPrimaryLine } from '~/lib/tutor/header-text'
import type { TutorReportCard } from '~/lib/tutor/report-card'
import { tutorLiveOrReportProgress } from '~/lib/tutor/topic-progress'

const props = defineProps<{ detail: AdminConversationDetail, card: TutorReportCard | null, groupKey: string, backTo: string }>()
const { t } = useI18n()

const primary = computed(() => {
  const ct = props.detail.classTutor
  return tutorHeaderPrimaryLine(
    { courseName: ct.courseName, teacherName: ct.teacherName, classLabel: ct.classLabel },
    t('student.aiTutorBadge'),
    (k, p) => t(k, p ?? {})
  )
})
const secondary = computed(() => {
  const parts = [props.detail.studentName ?? props.detail.studentEmail ?? '', props.card?.assessment.title?.trim() ?? '']
  return parts.filter(p => p !== '').join(' · ')
})
const archived = computed(() => props.detail.classTutor.status.toLowerCase() === 'archived')
const progress = computed(() => (props.card ? tutorLiveOrReportProgress(props.detail.gaps.map(g => g.gap), props.card.gaps) : null))
const showResult = computed(() => !isLegacyGroupKey(props.groupKey) && !!props.card && props.card.submissionId.trim() !== '')
</script>

<template>
  <header class="flex items-center gap-2 border-b border-header-border bg-white py-3 pr-4 pl-5" data-testid="transcript-header">
    <NuxtLink :to="props.backTo" :aria-label="t('student.commonBack')" class="-ml-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-text-primary hover:bg-bg-tertiary wide:hidden">
      <Icon name="material-symbols:arrow-back" size="24" aria-hidden="true" />
    </NuxtLink>
    <div class="min-w-0 flex-1">
      <h2 class="truncate text-base font-bold text-text-primary">{{ primary }}</h2>
      <p v-if="secondary" class="truncate text-xs text-text-tertiary">{{ secondary }}</p>
    </div>
    <AppBadge v-if="archived" :label="t('admin.observer.archivedBadge')" />
    <ScorePillView v-if="props.card && progress" :assessment="props.card.assessment" :progress="progress" />
    <AssessmentResultButton v-if="showResult && props.card" :card="props.card" />
  </header>
</template>
