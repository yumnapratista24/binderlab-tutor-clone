export const WIDE_WEB_QUERY = '(min-width: 900px)'

export function useIsWideWeb() {
  const wide = ref(false)
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return readonly(wide)
  const mql = window.matchMedia(WIDE_WEB_QUERY)
  wide.value = mql.matches
  const onChange = (e: MediaQueryListEvent) => {
    wide.value = e.matches
  }
  mql.addEventListener('change', onChange)
  if (getCurrentScope()) onScopeDispose(() => mql.removeEventListener('change', onChange))
  return readonly(wide)
}
