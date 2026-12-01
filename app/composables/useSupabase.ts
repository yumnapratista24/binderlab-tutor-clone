import type { Session, SupabaseClient } from '@supabase/supabase-js'
import type { QueryClient } from '@tanstack/vue-query'

let clientPromise: Promise<SupabaseClient | null> | null = null

export function hasStoredSupabaseSession(): boolean {
  if (!import.meta.client) return false
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) return true
    }
  } catch {
    return false
  }
  return false
}

export function getSupabase(): Promise<SupabaseClient | null> {
  if (!import.meta.client) return Promise.resolve(null)
  if (!clientPromise) {
    const { supabaseUrl, supabasePublishableKey } = useRuntimeConfig().public
    if (!supabaseUrl || !supabasePublishableKey) {
      clientPromise = Promise.resolve(null)
    } else {
      clientPromise = import('@supabase/supabase-js').then(({ createClient }) =>
        createClient(supabaseUrl, supabasePublishableKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
        })
      )
    }
  }
  return clientPromise
}

export function useAccountReset() {
  const nuxtApp = useNuxtApp()
  return () => {
    const queryClient = nuxtApp.$queryClient as QueryClient | undefined
    queryClient?.clear()
    nuxtApp.runWithContext(() => {
      useState('me').value = null
    })
  }
}

export function useSession() {
  const resetAccount = useAccountReset()
  const nuxtApp = useNuxtApp()
  const session = useState<Session | null>('supabase-session', () => null)
  const ready = useState<boolean>('supabase-session-ready', () => false)
  const initialized = useState<boolean>('supabase-session-initialized', () => false)

  function markReady() {
    ready.value = true
  }

  async function init() {
    if (initialized.value) return
    initialized.value = true
    const client = await getSupabase()
    if (!client) {
      ready.value = true
      return
    }
    let knownUserId: string | null = null
    client.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY') void nuxtApp.runWithContext(() => navigateTo('/reset-password', { replace: true }))
      const nextUserId = next?.user.id ?? null
      if (event === 'SIGNED_OUT' || (knownUserId !== null && nextUserId !== null && nextUserId !== knownUserId)) {
        resetAccount()
      }
      knownUserId = nextUserId
      session.value = next
      ready.value = true
    })
    const { data } = await client.auth.getSession()
    session.value = data.session
    ready.value = true
  }

  async function whenReady(): Promise<Session | null> {
    if (!ready.value) {
      await init()
      if (!ready.value) await new Promise<void>(resolve => {
        const stop = watch(ready, (r) => {
          if (r) {
            stop()
            resolve()
          }
        })
      })
    }
    return session.value
  }

  async function accessToken(): Promise<string | null> {
    const client = await getSupabase()
    if (!client) return session.value?.access_token ?? null
    const { data } = await client.auth.getSession()
    session.value = data.session
    return data.session?.access_token ?? null
  }

  async function signOut() {
    const client = await getSupabase()
    if (client) await client.auth.signOut()
    session.value = null
    resetAccount()
  }

  return { session, ready, init, markReady, whenReady, accessToken, signOut }
}
