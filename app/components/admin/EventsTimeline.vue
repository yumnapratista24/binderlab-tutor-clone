<script setup lang="ts">
import { checkpointLabelForEvent, eventSummary, type AdminGap, type TutorEventView } from '~/lib/admin/conversation'
import { formatDateTime } from '~/lib/format'

const props = defineProps<{ events: TutorEventView[], gaps: AdminGap[] }>()
const { t, locale } = useI18n()
</script>

<template>
  <p v-if="props.events.length === 0" class="text-sm text-text-secondary">{{ t('admin.events.empty') }}</p>
  <ol v-else class="flex flex-col gap-3 border-l-2 border-header-border pl-4">
    <li v-for="(e, i) in props.events" :key="`${e.gapId}-${e.seq}-${i}`" class="relative">
      <span class="absolute top-1.5 -left-[22px] size-2.5 rounded-full bg-primary" aria-hidden="true" />
      <div class="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span class="font-semibold text-text-primary">{{ e.type }}</span>
        <span class="text-xs text-text-tertiary">{{ e.actor }} · #{{ e.seq }}</span>
        <time v-if="e.occurredAt" :datetime="e.occurredAt.toISOString()" class="text-xs text-text-tertiary">{{ formatDateTime(e.occurredAt, locale) }}</time>
      </div>
      <p class="text-xs text-text-secondary">{{ checkpointLabelForEvent(e.gapId, props.gaps) }}</p>
      <p v-if="eventSummary(e)" class="mt-0.5 text-sm break-words text-text-primary">{{ eventSummary(e) }}</p>
    </li>
  </ol>
</template>
