<script setup lang="ts">
const props = defineProps<{ open: boolean, title: string, closeLabel: string }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLElement | null>(null)
const titleId = useId()
let returnFocus: HTMLElement | null = null

function focusables(): HTMLElement[] {
  if (!dialog.value) return []
  return [...dialog.value.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    e.preventDefault()
    emit('close')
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
      const items = focusables()
      ;(items.find(el => el.tagName === 'INPUT') ?? items[0])?.focus()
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
      <div v-if="props.open" class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-6" @keydown="onKeydown">
        <div class="fixed inset-0 bg-black/30 backdrop-blur-[8px]" aria-hidden="true" @click="emit('close')" />
        <div ref="dialog" role="dialog" aria-modal="true" :aria-labelledby="titleId" class="relative my-auto w-full max-w-[560px] rounded-2xl bg-white p-5">
          <div class="mb-4 flex items-start justify-between gap-3">
            <h2 :id="titleId" class="text-lg font-bold text-text-primary">{{ props.title }}</h2>
            <button type="button" :aria-label="props.closeLabel" class="-mt-1 -mr-1 inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-text-secondary hover:bg-bg-tertiary focus-visible:outline-2 focus-visible:outline-primary" @click="emit('close')">
              <Icon name="material-symbols:close" size="20" aria-hidden="true" />
            </button>
          </div>
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
