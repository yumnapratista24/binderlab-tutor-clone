<script setup lang="ts">
const props = defineProps<{
  open: boolean
  title: string
  body?: string
  confirmLabel: string
  cancelLabel: string
}>()

const emit = defineEmits<{ confirm: [], cancel: [] }>()

const dialog = ref<HTMLElement | null>(null)
const titleId = useId()
const bodyId = useId()
let returnFocus: HTMLElement | null = null

function focusables(): HTMLElement[] {
  if (!dialog.value) return []
  return [...dialog.value.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')]
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('cancel')
    return
  }
  if (e.key !== 'Tab') return
  const items = focusables()
  if (items.length === 0) return
  const first = items[0]!
  const last = items[items.length - 1]!
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  async (open) => {
    if (!import.meta.client) return
    if (open) {
      returnFocus = document.activeElement as HTMLElement | null
      await nextTick()
      focusables()[0]?.focus()
    } else {
      returnFocus?.focus?.()
      returnFocus = null
    }
  },
  { immediate: true }
)
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="props.open" class="fixed inset-0 z-50 flex items-center justify-center px-4 py-6" @keydown="onKeydown">
        <div class="absolute inset-0 bg-black/30 backdrop-blur-[8px]" data-testid="dialog-barrier" @click="emit('cancel')" />
        <div
          ref="dialog"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          :aria-describedby="props.body ? bodyId : undefined"
          class="relative w-full max-w-[480px] rounded-2xl bg-white p-4"
        >
          <h2 :id="titleId" class="text-lg font-bold text-text-primary">{{ props.title }}</h2>
          <p v-if="props.body" :id="bodyId" class="mt-2 text-sm leading-[1.43] text-text-secondary">{{ props.body }}</p>
          <div class="mt-4 flex items-center justify-end gap-1">
            <button
              type="button"
              class="cursor-pointer rounded-xl px-3 py-2.5 text-base font-bold text-soft-purple focus-visible:outline-2 focus-visible:outline-primary"
              @click="emit('cancel')"
            >{{ props.cancelLabel }}</button>
            <button
              type="button"
              class="cursor-pointer rounded-xl bg-primary px-[18px] py-[14px] text-base font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              @click="emit('confirm')"
            >{{ props.confirmLabel }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
