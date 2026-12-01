<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthShell from '~/components/auth/AuthShell.vue'

useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const { logout } = useAccount()
const loading = ref(false)

async function onLogout() {
  loading.value = true
  try {
    await logout()
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthShell :title="t('auth.conflictTitle')">
    <p role="alert" class="text-base text-text-secondary">{{ t('auth.claimedByOther') }}</p>
    <AuthButton class="mt-6" block variant="secondary" :loading="loading" @click="onLogout">{{ t('auth.logout') }}</AuthButton>
  </AuthShell>
</template>
