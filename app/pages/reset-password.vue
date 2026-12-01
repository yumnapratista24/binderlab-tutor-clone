<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthField from '~/components/auth/AuthField.vue'
import AuthShell from '~/components/auth/AuthShell.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import { isValidEmail, isValidPassword, type AuthErrorKind } from '~/lib/auth/validation'

useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const toast = useToast()
const { whenReady } = useSession()
const { requestPasswordReset, updatePassword } = useAuthActions()

const mode = ref<'loading' | 'request' | 'update'>('loading')
const email = ref('')
const password = ref('')
const confirm = ref('')
const submitted = ref(false)
const loading = ref(false)
const sent = ref(false)
const failure = ref<AuthErrorKind | null>(null)

const emailError = computed(() => (submitted.value && !isValidEmail(email.value) ? t('auth.emailError') : null))
const passwordError = computed(() => (submitted.value && !isValidPassword(password.value) ? t('auth.passwordError') : null))
const confirmError = computed(() => (submitted.value && confirm.value !== password.value ? t('auth.confirmPasswordError') : null))

onMounted(async () => {
  mode.value = (await whenReady()) ? 'update' : 'request'
})

async function submitRequest() {
  submitted.value = true
  failure.value = null
  if (!isValidEmail(email.value)) return
  loading.value = true
  try {
    const result = await requestPasswordReset(email.value)
    if (result.ok) sent.value = true
    else failure.value = result.kind
  } finally {
    loading.value = false
  }
}

async function submitUpdate() {
  submitted.value = true
  failure.value = null
  if (!isValidPassword(password.value) || confirm.value !== password.value) return
  loading.value = true
  try {
    const result = await updatePassword(password.value)
    if (!result.ok) {
      failure.value = result.kind
      return
    }
    toast.success(t('auth.passwordUpdated'), 3000)
    await navigateTo('/')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthShell
    :title="mode === 'update' ? t('auth.newPasswordTitle') : t('auth.resetTitle')"
    :subtitle="mode === 'request' && !sent ? t('auth.resetBody') : undefined"
  >
    <div v-if="mode === 'loading'" class="flex justify-center py-6">
      <AppSpinner :label="t('auth.loading')" />
    </div>
    <p v-else-if="mode === 'request' && sent" role="status" class="text-base text-text-secondary">{{ t('auth.resetSent') }}</p>
    <form v-else-if="mode === 'request'" class="flex flex-col gap-4" novalidate @submit.prevent="submitRequest">
      <AuthField v-model="email" type="email" :label="t('auth.emailLabel')" :placeholder="t('auth.emailHint')" :error="emailError" autocomplete="email" required />
      <p v-if="failure" role="alert" class="text-sm text-danger">{{ t(`auth.errors.${failure}`) }}</p>
      <AuthButton type="submit" block :loading="loading">{{ t('auth.sendResetLink') }}</AuthButton>
    </form>
    <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="submitUpdate">
      <AuthField
        v-model="password"
        type="password"
        :label="t('auth.passwordLabel')"
        :placeholder="t('auth.passwordHint')"
        :error="passwordError"
        :show-label="t('auth.showPassword')"
        :hide-label="t('auth.hidePassword')"
        autocomplete="new-password"
        required
      />
      <AuthField
        v-model="confirm"
        type="password"
        :label="t('auth.confirmPasswordLabel')"
        :error="confirmError"
        :show-label="t('auth.showPassword')"
        :hide-label="t('auth.hidePassword')"
        autocomplete="new-password"
        required
      />
      <p v-if="failure" role="alert" class="text-sm text-danger">{{ t(`auth.errors.${failure}`) }}</p>
      <AuthButton type="submit" block :loading="loading">{{ t('auth.save') }}</AuthButton>
    </form>
    <template #footer>
      <NuxtLink to="/login" class="font-semibold text-primary">{{ t('auth.loginAction') }}</NuxtLink>
    </template>
  </AuthShell>
</template>
