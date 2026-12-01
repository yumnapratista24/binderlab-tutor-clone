<script setup lang="ts">
const { current } = useToast()
</script>

<template>
  <Teleport to="body">
    <div class="pointer-events-none fixed inset-x-0 z-[60] flex justify-center px-4" :class="current?.kind === 'snack' ? 'bottom-0 pb-6' : ''" :style="current?.kind === 'snack' ? undefined : 'top: calc(env(safe-area-inset-top, 0px) + 12px)'">
      <div role="status" aria-live="polite" aria-atomic="true">
        <Transition name="toast">
          <div
            v-if="current"
            :key="current.id"
            class="pointer-events-auto flex max-w-[min(480px,calc(100vw-32px))] items-center gap-2 text-white"
            :class="current.kind === 'snack' ? 'rounded bg-[#323232] px-4 py-3.5 text-sm' : 'rounded-[10px] bg-black/80 px-3 py-2 text-[13px] font-medium'"
            :data-kind="current.kind"
          >
            <span>{{ current.message }}</span>
          </div>
        </Transition>
      </div>
    </div>
  </Teleport>
</template>
