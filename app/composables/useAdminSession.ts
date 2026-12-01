export interface AdminSessionState {
  username: string
  csrfToken: string
}

export function useAdminSession() {
  const state = useState<AdminSessionState | null>('admin-session', () => null)

  async function ensure(force = false): Promise<boolean> {
    if (state.value && !force) return true
    try {
      const me = await $fetch<{ username: string, csrf_token: string }>('/api/admin/me', { credentials: 'same-origin' })
      state.value = { username: me.username, csrfToken: me.csrf_token }
      return true
    } catch {
      state.value = null
      return false
    }
  }

  async function login(input: { username: string, password: string }) {
    await $fetch('/api/admin/login', { method: 'POST', body: input, credentials: 'same-origin' })
    await ensure(true)
  }

  async function logout() {
    const token = state.value?.csrfToken
    try {
      await $fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: token ? { 'X-CSRF-Token': token } : {}
      })
    } catch {
    } finally {
      state.value = null
    }
  }

  return { state, ensure, login, logout }
}
