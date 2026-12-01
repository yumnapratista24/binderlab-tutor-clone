<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthField from '~/components/auth/AuthField.vue'
import AuthShell from '~/components/auth/AuthShell.vue'
import { PRIVACY_URL, TERMS_URL } from '~/lib/auth/links'
import { isValidEmail, isValidName, isValidPassword, type AuthErrorKind } from '~/lib/auth/validation'

definePageMeta({ middleware: 'guest' })
useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const { signUp } = useAuthActions()
const { completeSignIn } = useAccount()

const form = reactive({ name: '', email: '', password: '', terms: false })
const touched = reactive({ name: false, email: false, password: false })
const submitted = ref(false)
const loading = ref(false)
const failure = ref<AuthErrorKind | null>(null)

const errors = computed(() => ({
  name: isValidName(form.name) ? null : t('auth.nameError'),
  email: isValidEmail(form.email) ? null : t('auth.emailError'),
  password: isValidPassword(form.password) ? null : t('auth.passwordError'),
  terms: form.terms ? null : t('auth.termsRequired')
}))

const shown = (field: 'name' | 'email' | 'password') => (touched[field] || submitted.value ? errors.value[field] : null)

async function submit() {
  submitted.value = true
  failure.value = null
  if (Object.values(errors.value).some(e => e !== null)) return
  loading.value = true
  try {
    const result = await signUp({ name: form.name, email: form.email, password: form.password })
    if (result.ok) {
      if ('signedIn' in result && result.signedIn) {
        await completeSignIn()
        return
      }
      await navigateTo({ path: '/check-email', query: { email: form.email.trim() } })
      return
    }
    failure.value = result.kind
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthShell :title="t('auth.welcomeSignup')" :subtitle="t('auth.setupTitle')">
    <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <AuthField
        v-model="form.name"
        :label="t('auth.nameLabel')"
        :placeholder="t('auth.namePlaceholder')"
        :error="shown('name')"
        autocomplete="name"
        required
        @blur="touched.name = true"
      />
      <AuthField
        v-model="form.email"
        type="email"
        :label="t('auth.emailLabel')"
        :placeholder="t('auth.emailHint')"
        :hint="t('auth.emailHelper')"
        :error="shown('email')"
        autocomplete="email"
        required
        @blur="touched.email = true"
      />
      <AuthField
        v-model="form.password"
        type="password"
        :label="t('auth.passwordLabel')"
        :placeholder="t('auth.passwordHint')"
        :error="shown('password')"
        :show-label="t('auth.showPassword')"
        :hide-label="t('auth.hidePassword')"
        autocomplete="new-password"
        required
        @blur="touched.password = true"
      />
      <div>
        <label class="flex cursor-pointer items-start gap-2 text-sm text-text-secondary">
          <input v-model="form.terms" type="checkbox" class="mt-0.5 size-5 shrink-0 accent-primary" :aria-invalid="submitted && !form.terms ? 'true' : undefined">
          <span>
            {{ t('auth.termsPrefix') }}<a :href="TERMS_URL" target="_blank" rel="noopener" class="font-semibold text-primary underline">{{ t('auth.termsOfService') }}</a>{{ t('auth.termsAnd') }}<a :href="PRIVACY_URL" target="_blank" rel="noopener" class="font-semibold text-primary underline">{{ t('auth.privacyPolicy') }}</a>{{ t('auth.termsSuffix') }}
          </span>
        </label>
        <p v-if="submitted && errors.terms" role="alert" class="mt-1.5 text-sm text-danger">{{ errors.terms }}</p>
      </div>
      <p v-if="failure" role="alert" class="text-sm text-danger">
        {{ t(`auth.errors.${failure}`) }}
        <NuxtLink v-if="failure === 'emailTaken'" to="/login" class="font-semibold underline">{{ t('auth.loginAction') }}</NuxtLink>
      </p>
      <AuthButton type="submit" block :loading="loading">{{ t('auth.registerAction') }}</AuthButton>
    </form>
    <template #footer>
      <NuxtLink to="/login" class="font-semibold text-primary">{{ t('auth.haveAccount') }}</NuxtLink>
    </template>
  </AuthShell>
</template>
