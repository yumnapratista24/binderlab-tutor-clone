<script setup lang="ts">
import { filterCatalog, formatContextLength, pricePerMillion, type CatalogModel } from '~/lib/admin/llm-profile'

const props = withDefaults(defineProps<{
  modelValue: string
  models: CatalogModel[]
  label: string
  error?: string | null
  stale?: boolean
  loading?: boolean
  debounceMs?: number
}>(), { error: null, stale: false, loading: false, debounceMs: 150 })

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { t } = useI18n()
const id = useId()
const listId = `${id}-list`
const open = ref(false)
const activeIndex = ref(-1)
const query = ref(props.modelValue)
let timer: ReturnType<typeof setTimeout> | null = null

watch(() => props.modelValue, (v) => {
  if (v !== query.value) query.value = v
})

const exact = computed(() => props.models.find(m => m.id === props.modelValue) ?? null)
const notInCatalog = computed(() => props.modelValue.trim() !== '' && !props.loading && props.models.length > 0 && !props.stale && !exact.value)
const optionId = (i: number) => `${id}-opt-${i}`

const debounced = ref(query.value)
watch(query, (v) => {
  if (timer !== null) clearTimeout(timer)
  timer = setTimeout(() => (debounced.value = v), props.debounceMs)
})
const typed = ref(false)
const shown = computed(() => (typed.value ? filterCatalog(props.models, debounced.value) : props.models))

function onFocus(e: FocusEvent) {
  typed.value = false
  open.value = true
  ;(e.target as HTMLInputElement).select()
}

function onInput(e: Event) {
  const v = (e.target as HTMLInputElement).value
  typed.value = true
  query.value = v
  emit('update:modelValue', v)
  open.value = true
  activeIndex.value = -1
}

function choose(m: CatalogModel) {
  typed.value = false
  query.value = m.id
  debounced.value = m.id
  emit('update:modelValue', m.id)
  open.value = false
  activeIndex.value = -1
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    open.value = true
    activeIndex.value = Math.min(activeIndex.value + 1, shown.value.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = Math.max(activeIndex.value - 1, 0)
  } else if (e.key === 'Enter') {
    const m = shown.value[activeIndex.value]
    if (open.value && m) {
      e.preventDefault()
      choose(m)
    }
  } else if (e.key === 'Escape' && open.value) {
    e.preventDefault()
    e.stopPropagation()
    open.value = false
  }
}

function onBlur() {
  setTimeout(() => (open.value = false), 120)
}

onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer)
})
</script>

<template>
  <div class="relative">
    <label :for="id" class="mb-1.5 block text-sm font-semibold text-text-primary">{{ props.label }}</label>
    <input
      :id="id"
      :value="query"
      type="text"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      :aria-expanded="open"
      :aria-controls="listId"
      :aria-activedescendant="open && activeIndex >= 0 ? optionId(activeIndex) : undefined"
      :aria-invalid="props.error ? 'true' : undefined"
      :aria-describedby="props.error ? `${id}-error` : undefined"
      :placeholder="t('admin.llm.searchModel')"
      class="block h-11 w-full rounded-xl border bg-white px-3 font-mono text-sm text-text-primary placeholder:font-sans placeholder:text-text-tertiary focus-visible:outline-2 focus-visible:outline-primary"
      :class="props.error ? 'border-danger' : 'border-border-subtle'"
      @input="onInput"
      @focus="onFocus"
      @keydown="onKeydown"
      @blur="onBlur"
    >
    <ul
      v-show="open"
      :id="listId"
      role="listbox"
      :aria-label="props.label"
      class="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-border-subtle bg-white py-1 shadow-lg"
    >
      <li v-if="props.loading" class="px-3 py-2 text-sm text-text-secondary">{{ t('auth.loading') }}</li>
      <li v-else-if="shown.length === 0" class="px-3 py-2 text-sm text-text-secondary">{{ t('admin.llm.noModels') }}</li>
      <li
        v-for="(m, i) in shown"
        :id="optionId(i)"
        :key="m.id"
        role="option"
        :aria-selected="m.id === props.modelValue"
        class="cursor-pointer px-3 py-2"
        :class="i === activeIndex ? 'bg-secondary' : 'hover:bg-bg-secondary'"
        @mousedown.prevent="choose(m)"
        @mousemove="activeIndex = i"
      >
        <span class="flex items-center gap-2">
          <span class="min-w-0 flex-1 truncate text-sm font-medium text-text-primary">{{ m.name }}</span>
          <Icon v-if="m.supportsReasoning" name="material-symbols:psychology-outline" size="16" class="shrink-0 text-primary" :title="t('admin.llm.supportsReasoning')" />
        </span>
        <span class="flex flex-wrap items-center gap-x-3 text-xs text-text-tertiary">
          <span class="font-mono">{{ m.id }}</span>
          <span v-if="formatContextLength(m.contextLength)">{{ formatContextLength(m.contextLength) }}</span>
          <span v-if="pricePerMillion(m.pricePrompt) && pricePerMillion(m.priceCompletion)">{{ t('admin.llm.pricePerM', { prompt: pricePerMillion(m.pricePrompt), completion: pricePerMillion(m.priceCompletion) }) }}</span>
        </span>
      </li>
    </ul>
    <p v-if="props.error" :id="`${id}-error`" role="alert" class="mt-1.5 text-sm text-danger">{{ props.error }}</p>
    <p v-else-if="notInCatalog" class="mt-1.5 text-sm text-text-secondary">{{ t('admin.llm.notInCatalog') }}</p>
  </div>
</template>
