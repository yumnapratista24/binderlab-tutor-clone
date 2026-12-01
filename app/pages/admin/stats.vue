<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import LoadError from '~/components/ui/LoadError.vue'
import { adminStatsFromResponse, statsRangeQuery } from '~/lib/admin/students'
import { formatUsd } from '~/lib/format'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const { t } = useI18n()
const { api } = useAdminApi()
useSeoMeta({ title: () => t('admin.nav.stats') })

const from = ref('')
const to = ref('')
const invalidRange = computed(() => from.value !== '' && to.value !== '' && from.value > to.value)

const query = useQuery({
  queryKey: computed(() => ['admin', 'stats', from.value, to.value]),
  enabled: computed(() => !invalidRange.value),
  queryFn: async () => adminStatsFromResponse(await api('/api/admin/stats', { query: statsRangeQuery(from.value, to.value) }))
})

const number = (n: number) => new Intl.NumberFormat().format(n)
</script>

<template>
  <div class="p-4 wide:p-6">
    <h1 class="mb-4 text-xl font-bold text-text-primary">{{ t('admin.nav.stats') }}</h1>
    <div class="mb-4 flex flex-wrap items-end gap-3">
      <div>
        <label for="stats-from" class="mb-1 block text-sm font-semibold">{{ t('admin.stats.from') }}</label>
        <input id="stats-from" v-model="from" type="date" class="h-11 rounded-xl border border-border-subtle bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary">
      </div>
      <div>
        <label for="stats-to" class="mb-1 block text-sm font-semibold">{{ t('admin.stats.to') }}</label>
        <input id="stats-to" v-model="to" type="date" class="h-11 rounded-xl border border-border-subtle bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary">
      </div>
      <button v-if="from || to" type="button" class="h-11 cursor-pointer rounded-xl px-3 text-sm font-semibold text-primary" @click="(from = '', to = '')">{{ t('admin.stats.allTime') }}</button>
    </div>
    <p v-if="invalidRange" role="alert" class="text-sm text-danger">{{ t('admin.stats.invalidRange') }}</p>
    <div v-else-if="query.isLoading.value" class="flex justify-center py-12"><AppSpinner :label="t('auth.loading')" /></div>
    <LoadError v-else-if="query.isError.value" :message="t('admin.stats.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="query.refetch()" />
    <template v-else-if="query.data.value">
      <dl class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div class="rounded-xl border border-header-border p-4">
          <dt class="text-sm text-text-secondary">{{ t('admin.stats.turns') }}</dt>
          <dd class="mt-1 text-2xl font-bold">{{ number(query.data.value.turns) }}</dd>
        </div>
        <div class="rounded-xl border border-header-border p-4">
          <dt class="text-sm text-text-secondary">{{ t('admin.stats.conversations') }}</dt>
          <dd class="mt-1 text-2xl font-bold">{{ number(query.data.value.conversationsCreated) }}</dd>
        </div>
        <div class="rounded-xl border border-header-border p-4">
          <dt class="text-sm text-text-secondary">{{ t('admin.stats.cost') }}</dt>
          <dd class="mt-1 text-2xl font-bold">{{ formatUsd(query.data.value.llmCostUsd) }}</dd>
        </div>
      </dl>
      <div class="mt-6 overflow-x-auto rounded-xl border border-header-border">
        <table class="w-full min-w-[420px] text-left text-sm">
          <caption class="sr-only">{{ t('admin.stats.byModel') }}</caption>
          <thead class="bg-bg-secondary text-xs text-text-secondary uppercase">
            <tr>
              <th scope="col" class="px-3 py-2">{{ t('admin.stats.model') }}</th>
              <th scope="col" class="px-3 py-2 text-right">{{ t('admin.stats.calls') }}</th>
              <th scope="col" class="px-3 py-2 text-right">{{ t('admin.stats.cost') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="query.data.value.byModel.length === 0"><td colspan="3" class="px-3 py-4 text-center text-text-secondary">{{ t('admin.stats.empty') }}</td></tr>
            <tr v-for="m in query.data.value.byModel" :key="m.model" class="border-t border-header-border">
              <td class="px-3 py-2 font-mono text-xs">{{ m.model }}</td>
              <td class="px-3 py-2 text-right">{{ number(m.calls) }}</td>
              <td class="px-3 py-2 text-right">{{ formatUsd(m.costUsd) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
