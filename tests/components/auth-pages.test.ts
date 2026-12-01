import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import CallbackPage from '~/pages/auth/callback.vue'
import CheckEmailPage from '~/pages/check-email.vue'
import LoginPage from '~/pages/login.vue'
import RegisterPage from '~/pages/register.vue'
import ResetPasswordPage from '~/pages/reset-password.vue'

const h = vi.hoisted(() => ({
  navigate: vi.fn(async () => undefined),
  signedIn: { value: false },
  auth: {
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    resend: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
    verifyOtp: vi.fn(),
    exchangeCodeForSession: vi.fn()
  }
}))

mockNuxtImport('navigateTo', () => h.navigate)
mockNuxtImport('getSupabase', () => async () => ({ auth: h.auth }))
mockNuxtImport('useSession', () => () => {
  const session = ref(h.signedIn.value ? { access_token: 'jwt', user: { email: 'a@x.id' } } : null)
  return {
    session,
    ready: ref(true),
    init: async () => {},
    markReady: () => {},
    whenReady: async () => session.value,
    accessToken: async () => session.value?.access_token ?? null,
    signOut: async () => {}
  }
})

let disposers: Array<() => void> = []
let meCalls = 0

function mockMe(status = 200, claimed = 0) {
  disposers.push(
    registerEndpoint('/api/me', {
      method: 'GET',
      handler: (event) => {
        meCalls++
        event.node.res.statusCode = status
        return status === 200
          ? { student: { id: 's1', email: 'a@x.id', display_name: 'Ani', auth_user_id: 'u1' }, claimed }
          : { message: 'conflict', code: 'EMAIL_CLAIMED_BY_OTHER_ACCOUNT' }
      }
    })
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  h.signedIn.value = false
  meCalls = 0
  Object.values(h.auth).forEach(fn => fn.mockReset())
})

afterEach(() => {
  disposers.forEach(d => d())
  disposers = []
})

async function fill(wrapper: Awaited<ReturnType<typeof mountSuspended>>, values: Record<string, string>) {
  for (const [selector, value] of Object.entries(values)) await wrapper.find(selector).setValue(value)
}

describe('register page', () => {
  const valid = { 'input[autocomplete="name"]': 'Ani Putri', 'input[type="email"]': 'ani@kampus.id', 'input[autocomplete="new-password"]': 'rahasia123' }

  it('blocks submit and shows field errors when the form is invalid', async () => {
    const wrapper = await mountSuspended(RegisterPage)
    await wrapper.find('form').trigger('submit')
    const text = wrapper.text()
    expect(text).toContain('Masukkan nama yang valid')
    expect(text).toContain('Masukkan alamat email yang valid.')
    expect(text).toContain('Password minimal 8 karakter.')
    expect(text).toContain('Setujui ketentuan untuk melanjutkan.')
    expect(h.auth.signUp).not.toHaveBeenCalled()
  })

  it('signs up with the name as metadata and goes to check-email', async () => {
    h.auth.signUp.mockResolvedValue({ data: { user: { identities: [{ id: 'i' }] } }, error: null })
    const wrapper = await mountSuspended(RegisterPage)
    await fill(wrapper, valid)
    await wrapper.find('input[type="checkbox"]').setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(h.auth.signUp).toHaveBeenCalledOnce()
    const arg = h.auth.signUp.mock.calls[0]![0]
    expect(arg).toMatchObject({ email: 'ani@kampus.id', password: 'rahasia123', options: { data: { name: 'Ani Putri' } } })
    expect(arg.options.emailRedirectTo).toMatch(/\/auth\/callback$/)
    expect(h.navigate).toHaveBeenCalledWith({ path: '/check-email', query: { email: 'ani@kampus.id' } })
  })

  it('signs straight in and claims when email confirmation is off', async () => {
    mockMe(200, 0)
    h.auth.signUp.mockResolvedValue({ data: { user: { identities: [{ id: 'i' }] }, session: { access_token: 't' } }, error: null })
    const wrapper = await mountSuspended(RegisterPage)
    await fill(wrapper, valid)
    await wrapper.find('input[type="checkbox"]').setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/'))
    expect(meCalls).toBe(1)
    expect(h.navigate).not.toHaveBeenCalledWith({ path: '/check-email', query: { email: 'ani@kampus.id' } })
  })

  it('shows the already-registered message with a login link', async () => {
    h.auth.signUp.mockResolvedValue({ data: { user: { identities: [] } }, error: null })
    const wrapper = await mountSuspended(RegisterPage)
    await fill(wrapper, valid)
    await wrapper.find('input[type="checkbox"]').setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('Email ini sudah terdaftar. Masuk saja.')
    expect(h.navigate).not.toHaveBeenCalled()
  })

  it('maps a rate limit to the generic message', async () => {
    h.auth.signUp.mockResolvedValue({ data: { user: null }, error: { code: 'over_email_send_rate_limit', status: 429, message: 'x' } })
    const wrapper = await mountSuspended(RegisterPage)
    await fill(wrapper, valid)
    await wrapper.find('input[type="checkbox"]').setValue(true)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Ada yang salah.')
  })

  it('reveals the password on demand', async () => {
    const wrapper = await mountSuspended(RegisterPage)
    expect(wrapper.find('input[autocomplete="new-password"]').attributes('type')).toBe('password')
    await wrapper.find('button[aria-pressed]').trigger('click')
    expect(wrapper.find('input[autocomplete="new-password"]').attributes('type')).toBe('text')
  })
})

describe('login page', () => {
  const creds = { 'input[type="email"]': 'ani@kampus.id', 'input[autocomplete="current-password"]': 'rahasia123' }

  it('shows invalid credentials', async () => {
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' } })
    const wrapper = await mountSuspended(LoginPage)
    await fill(wrapper, creds)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('Email atau password salah.')
    expect(meCalls).toBe(0)
  })

  it('offers resend when the email is not confirmed', async () => {
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: 'email_not_confirmed', status: 400, message: 'x' } })
    const wrapper = await mountSuspended(LoginPage)
    await fill(wrapper, creds)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Email belum dikonfirmasi.')
    const link = wrapper.find('[role="alert"] a')
    expect(link.attributes('href')).toContain('/check-email?email=ani@kampus.id')
  })

  it('claims via /api/me and follows a safe next param', async () => {
    mockMe(200, 0)
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
    const wrapper = await mountSuspended(LoginPage, { route: '/login?next=/c/abc' })
    await fill(wrapper, creds)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/c/abc'))
    expect(meCalls).toBe(1)
  })

  it('ignores an external next param', async () => {
    mockMe()
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
    const wrapper = await mountSuspended(LoginPage, { route: '/login?next=https://evil.test' })
    await fill(wrapper, creds)
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/'))
  })

  it('goes to the conflict page on 409 EMAIL_CLAIMED_BY_OTHER_ACCOUNT', async () => {
    mockMe(409)
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null })
    const wrapper = await mountSuspended(LoginPage)
    await fill(wrapper, creds)
    await wrapper.find('form').trigger('submit')
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/auth/conflict'))
  })
})

describe('check-email page', () => {
  it('starts with a resend cooldown', async () => {
    const wrapper = await mountSuspended(CheckEmailPage, { route: '/check-email?email=ani@kampus.id' })
    await flushPromises()
    expect(wrapper.text()).toContain('ani@kampus.id')
    const button = wrapper.find('button')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.text()).toMatch(/Kirim ulang dalam \d+ dtk/)
    expect(h.auth.resend).not.toHaveBeenCalled()
  })
})

describe('auth callback page', () => {
  it('verifies token_hash with verifyOtp and claims', async () => {
    mockMe()
    h.auth.verifyOtp.mockResolvedValue({ error: null })
    await mountSuspended(CallbackPage, { route: '/auth/callback?token_hash=abc&type=signup' })
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/'))
    expect(h.auth.verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'signup' })
    expect(h.auth.exchangeCodeForSession).not.toHaveBeenCalled()
  })

  it('sends recovery links to reset-password without claiming', async () => {
    h.auth.verifyOtp.mockResolvedValue({ error: null })
    await mountSuspended(CallbackPage, { route: '/auth/callback?token_hash=abc&type=recovery' })
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/reset-password', { replace: true }))
    expect(meCalls).toBe(0)
  })

  it('falls back to PKCE code exchange', async () => {
    mockMe()
    h.auth.exchangeCodeForSession.mockResolvedValue({ error: null })
    await mountSuspended(CallbackPage, { route: '/auth/callback?code=pkce' })
    await vi.waitFor(() => expect(h.navigate).toHaveBeenCalledWith('/'))
    expect(h.auth.exchangeCodeForSession).toHaveBeenCalledWith('pkce')
  })

  it('shows link expired with a resend form when verification fails', async () => {
    h.auth.verifyOtp.mockResolvedValue({ error: { code: 'otp_expired', message: 'expired' } })
    const wrapper = await mountSuspended(CallbackPage, { route: '/auth/callback?token_hash=abc&type=signup' })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Tautan sudah kedaluwarsa atau tidak valid.'))
    h.auth.resend.mockResolvedValue({ error: null })
    await wrapper.find('input[type="email"]').setValue('ani@kampus.id')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(h.auth.resend).toHaveBeenCalledWith(expect.objectContaining({ type: 'signup', email: 'ani@kampus.id' }))
    expect(wrapper.text()).toContain('Tautan baru sudah dikirim.')
  })

  it('treats an error hash from supabase as expired', async () => {
    const wrapper = await mountSuspended(CallbackPage, { route: '/auth/callback#error=access_denied&error_code=otp_expired' })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Tautan sudah kedaluwarsa'))
    expect(h.auth.verifyOtp).not.toHaveBeenCalled()
  })
})

describe('reset-password page', () => {
  it('without a session requests a reset and never reveals whether the account exists', async () => {
    h.auth.resetPasswordForEmail.mockResolvedValue({ error: null })
    const wrapper = await mountSuspended(ResetPasswordPage)
    await vi.waitFor(() => expect(wrapper.find('input[type="email"]').exists()).toBe(true))
    await wrapper.find('input[type="email"]').setValue('nobody@kampus.id')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(h.auth.resetPasswordForEmail.mock.calls[0]![0]).toBe('nobody@kampus.id')
    expect(String(h.auth.resetPasswordForEmail.mock.calls[0]![1].redirectTo)).toMatch(/\/auth\/callback\?type=recovery$/)
    expect(wrapper.text()).toContain('Kalau email itu terdaftar, tautan reset sudah dikirim.')
  })

  it('with a recovery session validates and sets the new password', async () => {
    h.signedIn.value = true
    h.auth.updateUser.mockResolvedValue({ error: null })
    const wrapper = await mountSuspended(ResetPasswordPage)
    await vi.waitFor(() => expect(wrapper.findAll('input[autocomplete="new-password"]').length).toBe(2))
    const [password, confirm] = wrapper.findAll('input[autocomplete="new-password"]')
    await password!.setValue('rahasia123')
    await confirm!.setValue('beda12345')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.text()).toContain('Password tidak sama.')
    expect(h.auth.updateUser).not.toHaveBeenCalled()
    await confirm!.setValue('rahasia123')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(h.auth.updateUser).toHaveBeenCalledWith({ password: 'rahasia123' })
    expect(h.navigate).toHaveBeenCalledWith('/')
  })
})
