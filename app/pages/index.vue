<script setup lang="ts">
import StudentSessions from '~/components/sessions/StudentSessions.vue'

definePageMeta({ middleware: 'auth', layout: 'student' })

const { t } = useI18n()
const wide = useIsWideWeb()

useSeoMeta({ title: () => t('student.standalone.sessions.title'), robots: 'noindex, nofollow' })
</script>

<template>
  <div v-if="wide" class="flex flex-1 items-center justify-center bg-white px-12" data-testid="select-hint">
    <p class="text-center text-sm text-text-secondary">{{ t('student.aiSelectAnAgent') }}</p>
  </div>
  <StudentSessions v-else />
</template>
