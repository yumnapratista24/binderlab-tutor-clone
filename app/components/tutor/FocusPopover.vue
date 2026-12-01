<script setup lang="ts">
const props = withDefaults(defineProps<{ maxWidth?: number }>(), { maxWidth: 320 })
const popover = useHoverTapPopover()
const panelId = useId()
defineExpose({ open: popover.open, close: popover.close })
</script>

<template>
  <div
    :ref="(el) => (popover.anchor.value = el as HTMLElement | null)"
    class="inline-flex"
    v-on="popover.anchorListeners"
  >
    <slot name="anchor" :toggle="popover.toggle" :open="popover.open.value" :panel-id="panelId" />
  </div>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="popover.open.value"
        :id="panelId"
        :ref="(el) => (popover.panel.value = el as HTMLElement | null)"
        role="dialog"
        tabindex="-1"
        aria-labelledby="tutor-focus-heading"
        class="z-40 flex max-h-[50vh] flex-col overflow-hidden rounded-xl border border-border-subtle bg-white p-4 shadow-[0_6px_16px_rgba(0,0,0,0.12)] outline-none"
        :style="[popover.floatingStyles.value, { maxWidth: `min(${props.maxWidth}px, calc(100vw - 32px))` }]"
        data-testid="focus-popover"
        v-on="popover.panelListeners"
      >
        <slot />
      </div>
    </Transition>
  </Teleport>
</template>
