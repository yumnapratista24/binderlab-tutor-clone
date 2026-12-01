<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthField from '~/components/auth/AuthField.vue'
import AuthShell from '~/components/auth/AuthShell.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import { isValidEmail } from '~/lib/auth/validation'

useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const route = useRoute()
const { verifyEmailLink, resendSignup, requestPasswordReset } = useAuthActions()
const { completeSignIn } = useAccount()
const { accessToken } = useSession()

const state = ref<'verifying' | 'expired'>('verifying')
const email = ref('')
const emailError = ref<string | null>(null)
const resendLoading = ref(false)
const resendDone = ref(false)
const isRecovery = computed(() => route.query.type === 'recovery')

function first(v: unknown): string | undefined {
  const raw = Array.isArray(v) ? v[0] : v
  return typeof raw === 'string' && raw !== '' ? raw : undefined
}

function linkHasError(): boolean {
  if (first(route.query.error) || first(route.query.error_code)) return true
  const hash = route.hash.startsWith('#') ? route.hash.slice(1) : route.hash
  const params = new URLSearchParams(hash)
  return params.has('error') || params.has('error_code')
}

onMounted(async () => {
  if (linkHasError()) {
    state.value = 'expired'
    return
  }
  const result = await verifyEmailLink({
    tokenHash: first(route.query.token_hash),
    type: route.query.type,
    code: first(route.query.code)
  })
  if (!result.ok && !(await accessToken())) {
    state.value = 'expired'
    return
  }
  if (isRecovery.value) {
    await navigateTo('/reset-password', { replace: true })
    return
  }
  await completeSignIn(route.query.next)
})

async function resend() {
  emailError.value = null
  if (!isValidEmail(email.value)) {
    emailError.value = t('auth.emailError')
    return
  }
  resendLoading.value = true
  try {
    const result = isRecovery.value ? await requestPasswordReset(email.value) : await resendSignup(email.value)
    if (result.ok) resendDone.value = true
    else emailError.value = t(`auth.errors.${result.kind}`)
  } finally {
    resendLoading.value = false
  }
}
</script>

<template>
  <AuthShell :title="state === 'verifying' ? t('auth.verifyingTitle') : t('auth.linkExpired')">
    <div v-if="state === 'verifying'" class="flex justify-center py-6">
      <AppSpinner :label="t('auth.loading')" />
    </div>
    <template v-else>
      <p v-if="resendDone" role="status" class="text-base text-text-secondary">{{ t('auth.resent') }}</p>
      <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="resend">
        <AuthField v-model="email" type="email" :label="t('auth.emailLabel')" :placeholder="t('auth.emailHint')" :error="emailError" autocomplete="email" required />
        <AuthButton type="submit" block :loading="resendLoading">{{ t('auth.resend') }}</AuthButton>
      </form>
    </template>
    <template #footer>
      <NuxtLink to="/login" class="font-semibold text-primary">{{ t('auth.loginAction') }}</NuxtLink>
    </template>
  </AuthShell>
</template>
