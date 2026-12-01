<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthShell from '~/components/auth/AuthShell.vue'
import { RESEND_COOLDOWN_SECONDS } from '~/lib/auth/links'

useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const route = useRoute()
const { resendSignup } = useAuthActions()

const email = computed(() => {
  const raw = route.query.email
  return typeof raw === 'string' ? raw.trim() : ''
})

if (email.value === '') await navigateTo('/register', { replace: true })

const remaining = ref(RESEND_COOLDOWN_SECONDS)
const loading = ref(false)
const status = ref<'idle' | 'sent' | 'failed'>('idle')
let timer: ReturnType<typeof setInterval> | null = null

function startCooldown() {
  remaining.value = RESEND_COOLDOWN_SECONDS
  if (timer !== null) clearInterval(timer)
  timer = setInterval(() => {
    remaining.value -= 1
    if (remaining.value <= 0 && timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }, 1000)
}

async function resend() {
  if (remaining.value > 0 || loading.value) return
  loading.value = true
  status.value = 'idle'
  try {
    const result = await resendSignup(email.value)
    status.value = result.ok ? 'sent' : 'failed'
    if (result.ok) startCooldown()
  } finally {
    loading.value = false
  }
}

onMounted(startCooldown)
onBeforeUnmount(() => {
  if (timer !== null) clearInterval(timer)
})
</script>

<template>
  <AuthShell :title="t('auth.checkEmailTitle')">
    <p class="text-base text-text-secondary">{{ t('auth.checkEmailBody', { email }) }}</p>
    <p v-if="status === 'sent'" role="status" class="mt-4 text-sm text-text-secondary">{{ t('auth.resent') }}</p>
    <p v-else-if="status === 'failed'" role="alert" class="mt-4 text-sm text-danger">{{ t('auth.errors.generic') }}</p>
    <AuthButton class="mt-6" block variant="secondary" :disabled="remaining > 0" :loading="loading" @click="resend">
      {{ remaining > 0 ? t('auth.resendIn', { seconds: remaining }) : t('auth.resend') }}
    </AuthButton>
    <template #footer>
      <NuxtLink to="/login" class="font-semibold text-primary">{{ t('auth.loginAction') }}</NuxtLink>
    </template>
  </AuthShell>
</template>
