import { autoUpdate, offset, shift, useFloating, type Placement } from '@floating-ui/vue'

export const POPOVER_HIDE_GRACE_MS = 90

export function useHoverTapPopover(options: { placement?: Placement, offsetPx?: number, graceMs?: number } = {}) {
  const anchor = ref<HTMLElement | null>(null)
  const panel = ref<HTMLElement | null>(null)
  const open = ref(false)
  let overAnchor = false
  let overPanel = false
  let hideTimer: ReturnType<typeof setTimeout> | null = null
  let keyboardOpen = false

  const { floatingStyles } = useFloating(anchor, panel, {
    open,
    placement: options.placement ?? 'bottom-end',
    middleware: [offset(options.offsetPx ?? 6), shift({ padding: 16 })],
    whileElementsMounted: autoUpdate
  })

  function cancelHide() {
    if (hideTimer !== null) clearTimeout(hideTimer)
    hideTimer = null
  }

  function show() {
    cancelHide()
    open.value = true
  }

  function close() {
    cancelHide()
    open.value = false
  }

  function scheduleHide() {
    cancelHide()
    hideTimer = setTimeout(() => {
      hideTimer = null
      if (!overAnchor && !overPanel) open.value = false
    }, options.graceMs ?? POPOVER_HIDE_GRACE_MS)
  }

  function onAnchorKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') keyboardOpen = true
  }

  function onFocusOut(e: FocusEvent) {
    const next = e.relatedTarget as Node | null
    if (!next || !open.value) return
    if (anchor.value?.contains(next) || panel.value?.contains(next)) return
    close()
  }

  function toggle() {
    if (open.value) close()
    else show()
  }

  const isMouse = (e: PointerEvent) => e.pointerType === 'mouse'

  function onAnchorEnter(e: PointerEvent) {
    if (!isMouse(e)) return
    overAnchor = true
    show()
  }

  function onAnchorLeave(e: PointerEvent) {
    if (!isMouse(e)) return
    overAnchor = false
    scheduleHide()
  }

  function onPanelEnter(e: PointerEvent) {
    if (!isMouse(e)) return
    overPanel = true
    cancelHide()
  }

  function onPanelLeave(e: PointerEvent) {
    if (!isMouse(e)) return
    overPanel = false
    scheduleHide()
  }

  function onDocumentPointerDown(e: PointerEvent) {
    const target = e.target as Node | null
    if (!target) return
    if (anchor.value?.contains(target) || panel.value?.contains(target)) return
    close()
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && open.value) {
      close()
      anchor.value?.querySelector<HTMLElement>('button, [href], [tabindex]')?.focus()
    }
  }

  watch(open, (isOpen) => {
    if (!import.meta.client) return
    if (isOpen) {
      if (keyboardOpen) void nextTick(() => panel.value?.focus())
      keyboardOpen = false
      document.addEventListener('pointerdown', onDocumentPointerDown, true)
      document.addEventListener('keydown', onKeydown)
    } else {
      overPanel = false
      document.removeEventListener('pointerdown', onDocumentPointerDown, true)
      document.removeEventListener('keydown', onKeydown)
    }
  })

  onScopeDispose(() => {
    cancelHide()
    if (import.meta.client) {
      document.removeEventListener('pointerdown', onDocumentPointerDown, true)
      document.removeEventListener('keydown', onKeydown)
    }
  })

  return {
    anchor,
    panel,
    open,
    floatingStyles,
    toggle,
    show,
    close,
    anchorListeners: { pointerenter: onAnchorEnter, pointerleave: onAnchorLeave, keydown: onAnchorKeydown, focusout: onFocusOut },
    panelListeners: { pointerenter: onPanelEnter, pointerleave: onPanelLeave, focusout: onFocusOut }
  }
}
