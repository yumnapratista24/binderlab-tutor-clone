import { safeAdminNext } from '~/lib/admin/nav'

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  const ok = await useAdminSession().ensure()
  if (!ok) return navigateTo({ path: '/admin/login', query: { next: safeAdminNext(to.fullPath) } })
})
