<script setup lang="ts">
import type { LlmCallView } from '~/lib/admin/conversation'
import { formatDateTime, formatUsd } from '~/lib/format'

const props = defineProps<{ calls: LlmCallView[] }>()
const { t, locale } = useI18n()
const n = (v: number | null) => (v === null ? '—' : String(v))
</script>

<template>
  <p v-if="props.calls.length === 0" class="text-sm text-text-secondary">{{ t('admin.calls.empty') }}</p>
  <div v-else class="overflow-x-auto rounded-xl border border-header-border">
    <table class="w-full min-w-[720px] text-left text-xs">
      <thead class="bg-bg-secondary text-text-secondary uppercase">
        <tr>
          <th scope="col" class="px-2 py-2">{{ t('admin.calls.time') }}</th>
          <th scope="col" class="px-2 py-2">{{ t('admin.calls.role') }}</th>
          <th scope="col" class="px-2 py-2">{{ t('admin.stats.model') }}</th>
          <th scope="col" class="px-2 py-2 text-right">{{ t('admin.calls.tokens') }}</th>
          <th scope="col" class="px-2 py-2 text-right">{{ t('admin.stats.cost') }}</th>
          <th scope="col" class="px-2 py-2 text-right">{{ t('admin.calls.latency') }}</th>
          <th scope="col" class="px-2 py-2">{{ t('admin.calls.status') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="c in props.calls" :key="c.id" class="border-t border-header-border align-top">
          <td class="px-2 py-2 whitespace-nowrap text-text-tertiary">{{ c.createdAt ? formatDateTime(c.createdAt, locale) : '—' }}</td>
          <td class="px-2 py-2">{{ c.role }}</td>
          <td class="px-2 py-2 font-mono">{{ c.model }}</td>
          <td class="px-2 py-2 text-right whitespace-nowrap">{{ n(c.inputTokens) }} / {{ n(c.outputTokens) }}</td>
          <td class="px-2 py-2 text-right">{{ formatUsd(c.costUsd) }}<span v-if="c.estimated" :title="t('admin.calls.estimated')">*</span></td>
          <td class="px-2 py-2 text-right">{{ c.latencyMs === null ? '—' : `${c.latencyMs} ms` }}</td>
          <td class="px-2 py-2" :class="c.error ? 'text-danger' : ''">{{ c.status }}<span v-if="c.error" class="block break-words">{{ c.error }}</span></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
