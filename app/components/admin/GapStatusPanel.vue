<script setup lang="ts">
import AppBadge from '~/components/ui/AppBadge.vue'
import type { AdminGap } from '~/lib/admin/conversation'
import { groupTutorGapsByTopic } from '~/lib/tutor/grouping'
import { gapStatusBadgeVariant, gapStatusLabelKey } from '~/lib/tutor/status-ui'

const props = defineProps<{ gaps: AdminGap[], disputeReasons: Map<string, string> }>()
const { t } = useI18n()

const groups = computed(() => {
  const byGapId = new Map(props.gaps.map(g => [g.gap.gapId, g]))
  return groupTutorGapsByTopic(props.gaps.map(g => g.gap)).map(group => ({
    ...group,
    rows: group.gaps.map(gap => ({ gap, reason: props.disputeReasons.get(byGapId.get(gap.gapId)?.binderlabGapId ?? gap.gapId) ?? null }))
  }))
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="props.gaps.length === 0" class="text-sm text-text-secondary">{{ t('admin.gaps.empty') }}</p>
    <section v-for="(group, i) in groups" :key="group.topicId ?? `other-${i}`">
      <h3 class="mb-2 text-sm font-bold text-text-primary">{{ group.topicLabel || t('student.tutorGapTopicOther') }}</h3>
      <ul class="flex flex-col gap-2">
        <li v-for="row in group.rows" :key="row.gap.gapId" class="rounded-xl border border-header-border p-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="min-w-0 flex-1 text-sm font-medium text-text-primary">{{ row.gap.criterionName || t('student.tutorGapUntitled') }}</span>
            <AppBadge :label="t(gapStatusLabelKey(row.gap.status))" :variant="gapStatusBadgeVariant(row.gap.status)" />
          </div>
          <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs text-text-secondary">
            <dt>{{ t('admin.gaps.turn') }}</dt><dd>{{ row.gap.turnNo }}</dd>
            <dt>{{ t('admin.gaps.attempts') }}</dt><dd>{{ row.gap.attempts }}</dd>
            <dt>{{ t('admin.gaps.awaitingEvidence') }}</dt><dd>{{ row.gap.awaitingEvidence ? t('admin.common.yes') : t('admin.common.no') }}</dd>
            <template v-if="row.gap.lastVerdict">
              <dt>{{ t('admin.gaps.lastVerdict') }}</dt><dd>{{ row.gap.lastVerdict }}</dd>
            </template>
            <template v-if="row.gap.lastMissing && row.gap.lastMissing.length > 0">
              <dt>{{ t('admin.gaps.lastMissing') }}</dt>
              <dd><ul class="list-disc pl-4"><li v-for="m in row.gap.lastMissing" :key="m">{{ m }}</li></ul></dd>
            </template>
            <template v-if="row.reason">
              <dt>{{ t('admin.gaps.disputeReason') }}</dt><dd class="text-text-primary">{{ row.reason }}</dd>
            </template>
          </dl>
        </li>
      </ul>
    </section>
  </div>
</template>
