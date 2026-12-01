<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthField from '~/components/auth/AuthField.vue'
import AuthShell from '~/components/auth/AuthShell.vue'
import { apiErrorInfo } from '~/lib/admin/api-error'
import { safeAdminNext } from '~/lib/admin/nav'

useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const route = useRoute()
const session = useAdminSession()

const form = reactive({ username: '', password: '' })
const submitted = ref(false)
const loading = ref(false)
const failure = ref<string | null>(null)

const usernameError = computed(() => (submitted.value && form.username.trim() === '' ? t('admin.login.required') : null))
const passwordError = computed(() => (submitted.value && form.password === '' ? t('admin.login.required') : null))

onMounted(async () => {
  if (await session.ensure()) await navigateTo(safeAdminNext(route.query.next), { replace: true })
})

async function submit() {
  submitted.value = true
  failure.value = null
  if (form.username.trim() === '' || form.password === '') return
  loading.value = true
  try {
    await session.login({ username: form.username.trim(), password: form.password })
    await navigateTo(safeAdminNext(route.query.next))
  } catch (e) {
    const info = apiErrorInfo(e)
    if (info.status === 429) {
      failure.value = t('admin.login.rateLimited', { seconds: Math.max(1, Math.ceil((info.retryAfterMs ?? 60_000) / 1000)) })
    } else if (info.status === 401) {
      failure.value = t('admin.login.invalid')
    } else {
      failure.value = t('auth.errors.generic')
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthShell :title="t('admin.login.title')">
    <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <AuthField v-model="form.username" :label="t('admin.login.username')" :error="usernameError" autocomplete="username" required />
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
      <p v-if="failure" role="alert" class="text-sm text-danger">{{ failure }}</p>
      <AuthButton type="submit" block :loading="loading">{{ t('auth.loginAction') }}</AuthButton>
    </form>
  </AuthShell>
</template>
