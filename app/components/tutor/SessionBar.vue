<script setup lang="ts">
import { isMap, pick, str } from '~/lib/tutor/dart'

const { t } = useI18n()
const { whenReady, accessToken } = useSession()
const DISMISS_KEY = 'bt-login-prompt-dismissed'

const state = ref<'hidden' | 'signedIn' | 'prompt'>('hidden')
const displayName = ref('')

function promptDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

function dismiss() {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    return
  } finally {
    state.value = 'hidden'
  }
}

onMounted(async () => {
  const session = await whenReady()
  if (!session) {
    state.value = promptDismissed() ? 'hidden' : 'prompt'
    return
  }
  try {
    const token = await accessToken()
    const me: unknown = await $fetch('/api/me', { headers: { Authorization: `Bearer ${token}` } })
    const student = isMap(me) && isMap(me.student) ? me.student : null
    displayName.value =
      (student && (str(pick(student, ['display_name', 'displayName'])) ?? str(student.email))) || session.user.email || ''
  } catch {
    displayName.value = session.user.email ?? ''
  }
  state.value = 'signedIn'
})
</script>

<template>
  <div
    v-if="state === 'signedIn'"
    class="flex items-center gap-1 border-b border-header-border bg-bg-secondary px-4 py-1.5 text-xs text-text-secondary"
    data-testid="session-bar"
  >
    <span class="min-w-0 truncate">{{ t('student.standalone.sessions.signedInAs', { name: displayName }) }}</span>
    <span aria-hidden="true">·</span>
    <NuxtLink to="/" class="shrink-0 font-semibold text-primary underline-offset-2 hover:underline">{{ t('student.standalone.sessions.allMySessions') }}</NuxtLink>
  </div>
  <div
    v-else-if="state === 'prompt'"
    class="flex items-center gap-2 border-b border-header-border bg-bg-secondary py-1.5 pr-2 pl-4 text-xs text-text-secondary"
    data-testid="login-prompt"
  >
    <NuxtLink to="/login" class="min-w-0 flex-1 truncate hover:underline">{{ t('student.standalone.sessions.loginPrompt') }}</NuxtLink>
    <button
      type="button"
      class="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-white"
      :aria-label="t('student.standalone.common.dismiss')"
      @click="dismiss"
    >
      <Icon name="material-symbols:close" size="16" aria-hidden="true" />
    </button>
  </div>
</template>
