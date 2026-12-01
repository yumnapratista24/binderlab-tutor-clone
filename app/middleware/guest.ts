import { safeNext } from '~/lib/auth/validation'

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  const session = await useSession().whenReady()
  if (session) return navigateTo(safeNext(to.query.next))
})
