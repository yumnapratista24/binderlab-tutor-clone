<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import StudentList from '~/components/admin/StudentList.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import { adminObserverPath } from '~/lib/admin/nav'
import { observedStudentFromJson } from '~/lib/admin/observer'
import { maps } from '~/lib/tutor/dart'

definePageMeta({ layout: 'admin' })

const { t } = useI18n()
const route = useRoute()
const { api } = useAdminApi()

const classTutorId = computed(() => String(route.params.classTutorId ?? ''))
const groupKey = computed(() => String(route.params.groupKey ?? ''))
const cid = computed(() => (route.params.cid ? String(route.params.cid) : null))

const query = useQuery({
  queryKey: computed(() => ['admin', 'observer', 'students', classTutorId.value, groupKey.value]),
  queryFn: async () =>
    maps(await api(`/api/tutoring/observer/tutor/${encodeURIComponent(classTutorId.value)}/students`, { query: { group_key: groupKey.value } })).map(observedStudentFromJson)
})
</script>

<template>
  <div class="flex min-w-0 flex-1 flex-col wide:flex-row">
    <section
      :aria-label="t('admin.observer.students')"
      class="w-full shrink-0 overflow-y-auto border-header-border wide:h-dvh wide:w-72 wide:border-r"
      :class="cid ? 'hidden wide:block' : 'block'"
    >
      <NuxtLink to="/admin/tutors" class="flex items-center gap-1 px-4 pt-3 text-sm font-semibold text-primary wide:hidden">
        <Icon name="material-symbols:arrow-back" size="18" aria-hidden="true" />
        {{ t('student.commonBack') }}
      </NuxtLink>
      <div v-if="query.isLoading.value" class="flex justify-center py-12"><AppSpinner :label="t('auth.loading')" /></div>
      <LoadError v-else-if="query.isError.value" :message="t('admin.observer.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="query.refetch()" />
      <EmptyNote v-else-if="(query.data.value ?? []).length === 0" :text="t('admin.observer.noStudents')" />
      <StudentList v-else :students="query.data.value ?? []" :selected-cid="cid" :to="(id) => adminObserverPath(classTutorId, groupKey, id)" />
    </section>
    <div class="min-w-0 flex-1" :class="cid ? 'flex' : 'hidden wide:flex'">
      <NuxtPage />
    </div>
  </div>
</template>
