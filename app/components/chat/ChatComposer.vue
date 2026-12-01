<script setup lang="ts">
const props = withDefaults(defineProps<{ placeholder: string, disabled?: boolean, maxLength?: number }>(), {
  disabled: false,
  maxLength: 4000
})
const emit = defineEmits<{ send: [text: string] }>()
const { t } = useI18n()

const text = ref('')
const field = ref<HTMLTextAreaElement | null>(null)
const canSend = computed(() => !props.disabled && text.value.trim() !== '')

function resize() {
  const el = field.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 200)}px`
}

watch(text, () => nextTick(resize))

function submit() {
  if (!canSend.value) return
  emit('send', text.value)
  text.value = ''
}

function coarsePointer(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || coarsePointer()) return
  e.preventDefault()
  submit()
}

function restoreDraft(value: string) {
  if (text.value.trim() === '') text.value = value
}

defineExpose({ focus: () => field.value?.focus(), restoreDraft })
</script>

<template>
  <form class="flex items-end gap-2 pt-2 pr-5 pb-5 pl-5" @submit.prevent="submit">
    <label class="sr-only" :for="`composer-${$.uid}`">{{ props.placeholder }}</label>
    <textarea
      :id="`composer-${$.uid}`"
      ref="field"
      v-model="text"
      rows="1"
      :maxlength="props.maxLength"
      :placeholder="props.placeholder"
      class="max-h-[200px] min-h-11 flex-1 resize-none rounded-[22px] border border-border-subtle bg-white px-4 py-[11px] text-[15px] leading-[1.4] text-text-primary placeholder:text-text-tertiary focus:border-primary focus:outline-none"
      data-testid="composer-input"
      @keydown="onKeydown"
    />
    <button
      type="submit"
      :disabled="!canSend"
      :aria-label="t('student.standalone.composer.send')"
      class="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-white disabled:cursor-default disabled:bg-border-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      data-testid="composer-send"
    >
      <Icon name="material-symbols:arrow-upward" size="22" aria-hidden="true" />
    </button>
  </form>
</template>
