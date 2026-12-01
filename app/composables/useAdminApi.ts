import { safeAdminNext } from '~/lib/admin/nav'

export function useAdminApi() {
  const session = useAdminSession()
  const route = useRoute()

  const base = $fetch.create({
    credentials: 'same-origin',
    onRequest({ options }) {
      const method = String(options.method ?? 'GET').toUpperCase()
      if (method === 'GET' || method === 'HEAD') return
      const headers = new Headers(options.headers)
      if (session.state.value) headers.set('X-CSRF-Token', session.state.value.csrfToken)
      options.headers = headers
    },
    async onResponseError({ response }) {
      if (response.status !== 401) return
      session.state.value = null
      await navigateTo({ path: '/admin/login', query: { next: safeAdminNext(route.fullPath) } })
    }
  })

  const api = (async (request: Parameters<typeof base>[0], options?: Parameters<typeof base>[1]) => {
    try {
      return await base(request, options)
    } catch (error) {
      const failure = error as { statusCode?: number, data?: { code?: string } }
      if (failure.statusCode === 403 && failure.data?.code === 'CSRF_INVALID' && await session.ensure(true)) {
        return base(request, options)
      }
      throw error
    }
  }) as typeof base

  return { api, session }
}
