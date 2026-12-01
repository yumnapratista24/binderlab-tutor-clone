export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  const session = await useSession().whenReady()
  if (!session) return navigateTo({ path: '/login', query: { next: to.fullPath } })
})
