<script setup lang="ts">
import AgentAvatar from '~/components/ui/AgentAvatar.vue'
import AssessmentResultButton from './AssessmentResultButton.vue'
import ScorePill from './ScorePill.vue'
import type { Agent } from '~/lib/tutor/agent-message'
import type { TutorConversation } from '~/lib/tutor/conversation'
import type { TutorGapActionOutcome } from '~/lib/tutor/gap-tracker'
import { tutorHeaderPrimaryLine } from '~/lib/tutor/header-text'
import type { TutorReportCard } from '~/lib/tutor/report-card'

const props = withDefaults(
  defineProps<{
    agent: Agent
    card: TutorReportCard | null
    conversation?: TutorConversation | null
    backTo?: string | null
    skip?: (gapId: string) => Promise<TutorGapActionOutcome>
    dispute?: (gapId: string) => Promise<TutorGapActionOutcome>
    thinking?: boolean
  }>(),
  { conversation: null, backTo: null, skip: undefined, dispute: undefined, thinking: false }
)
const { t } = useI18n()

const primary = computed(() =>
  props.card
    ? tutorHeaderPrimaryLine(props.card.assessment, props.agent.name, (k, p) => t(k, p ?? {}))
    : props.agent.name
)
const subtitle = computed(() => {
  if (!props.card) {
    if (props.thinking) return t('student.agentThinking')
    return props.agent.username ? `@${props.agent.username}` : ''
  }
  const title = props.card.assessment.title?.trim()
  return [props.agent.name, ...(title ? [title] : [])].join(' · ')
})
</script>

<template>
  <header class="flex items-center border-b border-header-border bg-white py-3 pr-2 pl-4 max-wide:min-h-14 max-wide:py-0 max-wide:pr-0 max-wide:pl-0" data-testid="tutor-navbar">
    <NuxtLink
      v-if="props.backTo"
      :to="props.backTo"
      :aria-label="t('student.commonBack')"
      class="-ml-2 mr-1 inline-flex h-11 w-11 shrink-0 max-wide:m-0 max-wide:h-12 max-wide:w-12 items-center justify-center rounded-full text-text-primary hover:bg-bg-tertiary focus-visible:outline-2 focus-visible:outline-primary"
    >
      <Icon name="material-symbols:arrow-back" size="24" aria-hidden="true" />
    </NuxtLink>
    <div class="flex min-w-0 flex-1 items-center gap-2.5">
      <AgentAvatar :name="props.agent.name" :image-url="props.agent.avatar" :size="40" />
      <div class="min-w-0 flex-1">
        <h1 class="truncate text-base font-bold text-text-primary" data-testid="navbar-primary">{{ primary }}</h1>
        <p v-if="subtitle" class="truncate text-xs text-text-tertiary" data-testid="navbar-subtitle">{{ subtitle }}</p>
      </div>
    </div>
    <template v-if="props.card && props.skip && props.dispute">
      <div class="w-2 shrink-0 max-wide:hidden" />
      <ScorePill :card="props.card" :conversation="props.conversation" :skip="props.skip" :dispute="props.dispute" />
      <div class="w-2 shrink-0 max-wide:w-1" />
      <AssessmentResultButton :card="props.card" />
      <div class="w-1 shrink-0" />
    </template>
  </header>
</template>
