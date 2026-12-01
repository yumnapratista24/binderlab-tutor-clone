<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthField from '~/components/auth/AuthField.vue'
import AuthShell from '~/components/auth/AuthShell.vue'
import { isValidEmail, type AuthErrorKind } from '~/lib/auth/validation'

definePageMeta({ middleware: 'guest' })
useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const route = useRoute()
const { signIn } = useAuthActions()
const { completeSignIn } = useAccount()

const form = reactive({ email: '', password: '' })
const submitted = ref(false)
const loading = ref(false)
const failure = ref<AuthErrorKind | null>(null)

const emailError = computed(() => (submitted.value && !isValidEmail(form.email) ? t('auth.emailError') : null))
const passwordError = computed(() => (submitted.value && form.password === '' ? t('auth.passwordRequired') : null))

async function submit() {
  submitted.value = true
  failure.value = null
  if (!isValidEmail(form.email) || form.password === '') return
  loading.value = true
  try {
    const result = await signIn({ email: form.email, password: form.password })
    if (!result.ok) {
      failure.value = result.kind
      return
    }
    await completeSignIn(route.query.next)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthShell :title="t('auth.welcomeLogin')">
    <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <AuthField
        v-model="form.email"
        type="email"
        :label="t('auth.emailLabel')"
        :placeholder="t('auth.emailHint')"
        :error="emailError"
        autocomplete="email"
        required
      />
      <AuthField
        v-model="form.password"
        type="password"
        :label="t('auth.passwordLabel')"
        :error="passwordError"
        :show-label="t('auth.showPassword')"
        :hide-label="t('auth.hidePassword')"
        autocomplete="current-password"
        required
      />
      <p v-if="failure" role="alert" class="text-sm text-danger">
        {{ t(`auth.errors.${failure}`) }}
        <NuxtLink
          v-if="failure === 'emailNotConfirmed'"
          :to="{ path: '/check-email', query: { email: form.email.trim() } }"
          class="font-semibold underline"
        >{{ t('auth.resend') }}</NuxtLink>
      </p>
      <AuthButton type="submit" block :loading="loading">{{ t('auth.loginAction') }}</AuthButton>
      <NuxtLink to="/reset-password" class="text-center text-sm font-semibold text-primary">{{ t('auth.forgotPassword') }}</NuxtLink>
    </form>
    <template #footer>
      <NuxtLink to="/register" class="font-semibold text-primary">{{ t('auth.noAccount') }}</NuxtLink>
    </template>
  </AuthShell>
</template>
