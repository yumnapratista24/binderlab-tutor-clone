import type { Credential } from '~/lib/tutor/credential'

export function useApi() {
  const credential = useCredential()
  const route = useRoute()
  const { signOut } = useSession()

  async function authorization(): Promise<Record<string, string>> {
    const c: Credential | null = await credential.get()
    return c ? { Authorization: `Bearer ${c.value}` } : {}
  }

  async function onUnauthorized() {
    if (credential.kind.value !== 'jwt') return
    await signOut()
    await navigateTo(`/login?next=${encodeURIComponent(route.fullPath)}`)
  }

  const api = $fetch.create({
    credentials: 'same-origin',
    async onRequest({ options }) {
      const headers = new Headers(options.headers)
      for (const [k, v] of Object.entries(await authorization())) headers.set(k, v)
      options.headers = headers
    },
    async onResponseError({ response }) {
      if (response.status === 401) await onUnauthorized()
    }
  })

  return { api, authorization, onUnauthorized, credential }
}
