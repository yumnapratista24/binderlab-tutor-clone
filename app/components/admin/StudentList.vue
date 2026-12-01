<script setup lang="ts">
import UnreadBadge from '~/components/ui/UnreadBadge.vue'
import {
  OBSERVED_STUDENT_SORTS,
  observedStudentStatusFrom,
  sortObservedStudents,
  studentSortLabelKey,
  studentStatusLabelKey,
  type ObservedStudent,
  type ObservedStudentSort
} from '~/lib/admin/observer'

const props = defineProps<{ students: ObservedStudent[], selectedCid: string | null, to: (conversationId: string) => string }>()
const { t } = useI18n()
const sort = ref<ObservedStudentSort>('serverOrder')
const selectId = useId()

const sorted = computed(() => sortObservedStudents(props.students, sort.value))

function statusLabel(raw: string): string | undefined {
  const key = studentStatusLabelKey[observedStudentStatusFrom(raw)]
  return key ? t(key) : undefined
}
</script>

<template>
  <div>
    <div class="flex items-center gap-2 px-4 py-3">
      <label :for="selectId" class="text-xs text-text-secondary">{{ t('admin.observer.sortBy') }}</label>
      <select
        :id="selectId"
        v-model="sort"
        class="h-9 rounded-lg border border-border-subtle bg-white px-2 text-sm focus-visible:outline-2 focus-visible:outline-primary"
      >
        <option v-for="s in OBSERVED_STUDENT_SORTS" :key="s" :value="s">{{ t(studentSortLabelKey[s]) }}</option>
      </select>
    </div>
    <ul>
      <li v-for="s in sorted" :key="s.conversationId">
        <NuxtLink
          :to="props.to(s.conversationId)"
          :title="statusLabel(s.tutorStatus)"
          class="flex items-center gap-3 px-4 py-[9px] hover:bg-bg-secondary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          :class="s.conversationId === props.selectedCid ? 'bg-bg-secondary' : ''"
          :aria-current="s.conversationId === props.selectedCid ? 'true' : undefined"
        >
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-text-primary" :class="s.conversationId === props.selectedCid ? 'font-semibold' : ''">{{ s.studentName.trim() || t('admin.observer.studentUnnamed') }}</span>
            <span v-if="statusLabel(s.tutorStatus)" class="block truncate text-xs text-text-tertiary">{{ statusLabel(s.tutorStatus) }}</span>
          </span>
          <UnreadBadge :count="s.unread" />
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>
