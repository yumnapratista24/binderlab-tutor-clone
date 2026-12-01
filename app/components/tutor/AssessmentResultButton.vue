<script setup lang="ts">
import type { TutorReportCard } from '~/lib/tutor/report-card'
import { tutorSubmissionResultUrl } from '~/lib/tutor/submission-links'

const props = withDefaults(defineProps<{ card: TutorReportCard, compact?: boolean }>(), { compact: false })
const { t } = useI18n()
const baseUrl = useRuntimeConfig().public.binderlabWebBaseUrl as string | undefined
const href = computed(() => tutorSubmissionResultUrl(props.card.submissionId, baseUrl))
const label = computed(() => t('student.tutorAssessmentResultAction'))
</script>

<template>
  <a
    v-if="props.card.submissionId !== ''"
    :href="href"
    target="_blank"
    rel="noopener noreferrer"
    :title="label"
    :aria-label="label"
    class="inline-flex min-w-0 shrink-0 items-center gap-1 rounded-xl bg-primary px-3 py-2 text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    data-testid="assessment-result"
  >
    <span v-if="!props.compact" class="truncate text-[13px] font-bold">{{ label }}</span>
    <Icon name="material-symbols:open-in-new" size="14" class="shrink-0" aria-hidden="true" />
  </a>
</template>
