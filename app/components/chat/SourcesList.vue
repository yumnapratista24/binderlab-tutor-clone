<script setup lang="ts">
import { citationDomain, type Citation } from '~/lib/tutor/agent-message'

const props = defineProps<{ citations: Citation[] }>()
const { t } = useI18n()
const open = ref(false)
</script>

<template>
  <div class="mt-1.5 rounded-xl border border-hairline p-2.5">
    <button type="button" class="flex w-full cursor-pointer items-center gap-1.5 text-left" :aria-expanded="open" @click="open = !open">
      <Icon name="material-symbols:link" size="14" class="text-text-secondary" aria-hidden="true" />
      <span class="flex-1 text-[11px] font-bold text-text-secondary">{{ t('student.agentSourcesCount', { count: String(props.citations.length) }) }}</span>
      <Icon :name="open ? 'material-symbols:keyboard-arrow-up' : 'material-symbols:keyboard-arrow-down'" size="16" class="text-text-tertiary" aria-hidden="true" />
    </button>
    <ul v-if="open" class="mt-1.5 space-y-1.5">
      <li v-for="c in props.citations" :key="c.url">
        <a :href="c.url" target="_blank" rel="noopener noreferrer" class="block">
          <span class="block text-[13px] font-medium text-text-primary">{{ c.title ?? citationDomain(c) }}</span>
          <span class="block text-[11px] text-text-tertiary">{{ citationDomain(c) }}</span>
        </a>
      </li>
    </ul>
  </div>
</template>
