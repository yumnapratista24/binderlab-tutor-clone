import { useQueryClient } from '@tanstack/vue-query'
import { apiErrorInfo } from '~/lib/admin/api-error'
import { safeNext } from '~/lib/auth/validation'

export interface Me {
  id: string
  email: string
  displayName: string | null
  authUserId: string | null
}

export type ClaimResult =
  | { status: 'ok', me: Me, claimed: number }
  | { status: 'conflict' }
  | { status: 'error' }

function meFromResponse(body: unknown): { me: Me, claimed: number } | null {
  const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const s = b.student as Record<string, unknown> | undefined
  if (!s || typeof s.id !== 'string') return null
  return {
    me: {
      id: s.id,
      email: typeof s.email === 'string' ? s.email : '',
      displayName: typeof s.display_name === 'string' ? s.display_name : null,
      authUserId: typeof s.auth_user_id === 'string' ? s.auth_user_id : null
    },
    claimed: typeof b.claimed === 'number' ? b.claimed : 0
  }
}

export function useAccount() {
  const { api } = useApi()
  const { signOut: supabaseSignOut } = useSession()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { t } = useI18n()
  const me = useState<Me | null>('me', () => null)

  async function claim(): Promise<ClaimResult> {
    try {
      const parsed = meFromResponse(await api('/api/me'))
      if (!parsed) return { status: 'error' }
      me.value = parsed.me
      return { status: 'ok', me: parsed.me, claimed: parsed.claimed }
    } catch (e) {
      const info = apiErrorInfo(e)
      if (info.status === 409 && info.code === 'EMAIL_CLAIMED_BY_OTHER_ACCOUNT') return { status: 'conflict' }
      return { status: 'error' }
    }
  }

  async function completeSignIn(next?: unknown) {
    const result = await claim()
    if (result.status === 'conflict') {
      await navigateTo('/auth/conflict')
      return
    }
    if (result.status === 'ok' && result.claimed > 0) {
      toast.success(t('auth.claimedToast', { count: result.claimed }), 4000)
    }
    await navigateTo(safeNext(next))
  }

  async function logout() {
    await supabaseSignOut()
    queryClient.clear()
    me.value = null
    await navigateTo('/login')
  }

  return { me, claim, completeSignIn, logout }
}
