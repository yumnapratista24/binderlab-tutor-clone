<script setup lang="ts">
import { groupTutorReportGapsByTopic } from '~/lib/tutor/grouping'
import type { TutorReportCard } from '~/lib/tutor/report-card'

const props = defineProps<{ card: TutorReportCard }>()
const emit = defineEmits<{ select: [label: string] }>()

const labels = computed(() => {
  const out: string[] = []
  for (const group of groupTutorReportGapsByTopic(props.card.gaps)) {
    const label = group.topicLabel?.trim()
    if (label) out.push(label)
  }
  return out
})
</script>

<template>
  <div v-if="labels.length > 0" class="flex flex-wrap gap-2" data-testid="topic-chips">
    <button
      v-for="(label, index) in labels"
      :key="`${index}-${label}`"
      type="button"
      class="relative cursor-pointer rounded-full border border-[rgba(79,70,229,0.25)] bg-secondary px-[14px] py-2 text-sm font-semibold text-primary transition-transform duration-100 before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:active:scale-100"
      @click="emit('select', label)"
    >{{ label }}</button>
  </div>
</template>
