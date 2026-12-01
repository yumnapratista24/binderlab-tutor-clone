<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import AssessmentRail from '~/components/admin/AssessmentRail.vue'
import ObservedTutorRow from '~/components/admin/ObservedTutorRow.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import { maps } from '~/lib/tutor/dart'
import { observedClassFromJson, synthesizeObservedTutorAgents } from '~/lib/admin/observer'
import { adminObserverPath } from '~/lib/admin/nav'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const { t } = useI18n()
const route = useRoute()
const { api } = useAdminApi()
useSeoMeta({ title: () => t('admin.nav.tutors') })

const query = useQuery({
  queryKey: ['admin', 'observer', 'classes'],
  queryFn: async () => maps(await api('/api/tutoring/observer/tutor')).map(observedClassFromJson)
})

const agents = computed(() => synthesizeObservedTutorAgents(query.data.value ?? []))
const openBotId = ref<string | null>(null)

const routeClassId = computed(() => String(route.params.classTutorId ?? ''))
const routeGroupKey = computed(() => String(route.params.groupKey ?? ''))
const selectedKey = computed(() => (routeClassId.value && routeGroupKey.value ? `${routeClassId.value}/${routeGroupKey.value}` : null))

watch(
  [agents, routeClassId],
  ([list, classId]) => {
    if (!classId) return
    const owner = list.find(a => a.classes.some(c => c.classTutorId === classId))
    if (owner) openBotId.value = owner.botId
  },
  { immediate: true }
)

function toggle(botId: string) {
  openBotId.value = openBotId.value === botId ? null : botId
}

watch(
  agents,
  (list) => {
    if (openBotId.value === null && list.length === 1) openBotId.value = list[0]!.botId
  },
  { immediate: true }
)
</script>

<template>
  <div class="flex min-h-dvh flex-col wide:h-dvh wide:flex-row">
    <aside
      :aria-label="t('admin.nav.tutors')"
      class="w-full shrink-0 overflow-y-auto border-header-border wide:w-80 wide:border-r"
      :class="routeGroupKey ? 'hidden wide:block' : 'block'"
    >
      <h1 class="px-4 pt-4 pb-2 text-xl font-bold text-text-primary">{{ t('admin.nav.tutors') }}</h1>
      <div v-if="query.isLoading.value" class="flex justify-center py-12"><AppSpinner :label="t('auth.loading')" /></div>
      <LoadError v-else-if="query.isError.value" :message="t('admin.observer.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="query.refetch()" />
      <EmptyNote v-else-if="agents.length === 0" :text="t('admin.observer.noTutors')" />
      <ul v-else>
        <li v-for="agent in agents" :key="agent.botId">
          <ObservedTutorRow :agent="agent" :expanded="openBotId === agent.botId" @toggle="toggle(agent.botId)" />
          <AssessmentRail v-if="openBotId === agent.botId" :agent="agent" :selected-key="selectedKey" :to="adminObserverPath" />
        </li>
      </ul>
    </aside>
    <div class="min-w-0 flex-1" :class="routeGroupKey ? 'flex' : 'hidden wide:flex'">
      <NuxtPage />
    </div>
  </div>
</template>
