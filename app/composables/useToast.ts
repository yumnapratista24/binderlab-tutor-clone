export type ToastKind = 'error' | 'success' | 'info' | 'snack'

export interface ToastItem {
  id: number
  message: string
  kind: ToastKind
}

export const TOAST_DURATION_MS = 1_500

let nextId = 0
let timer: ReturnType<typeof setTimeout> | null = null

export function useToast() {
  const current = useState<ToastItem | null>('app-toast', () => null)

  function dismiss() {
    if (timer !== null) clearTimeout(timer)
    timer = null
    current.value = null
  }

  function show(message: string, kind: ToastKind = 'info', durationMs = TOAST_DURATION_MS) {
    if (timer !== null) clearTimeout(timer)
    current.value = { id: ++nextId, message, kind }
    timer = setTimeout(dismiss, durationMs)
  }

  return {
    current,
    show,
    error: (message: string) => show(message, 'error'),
    success: (message: string, durationMs?: number) => show(message, 'success', durationMs),
    snack: (message: string, durationMs?: number) => show(message, 'snack', durationMs),
    dismiss
  }
}
