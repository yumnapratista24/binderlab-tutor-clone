export default defineNuxtPlugin(() => {
  const route = useRoute()
  const { init, markReady } = useSession()
  if (route.path.startsWith('/t/') && !hasStoredSupabaseSession()) {
    markReady()
    return
  }
  void init()
})
