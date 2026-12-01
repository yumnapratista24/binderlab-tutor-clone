<script setup lang="ts">
import AuthButton from '~/components/auth/AuthButton.vue'
import ConfirmDialog from '~/components/ui/ConfirmDialog.vue'
import { apiErrorInfo } from '~/lib/admin/api-error'
import type { AdminConversationDetail } from '~/lib/admin/conversation'
import { formatDateTime } from '~/lib/format'

const props = defineProps<{ detail: AdminConversationDetail }>()
const emit = defineEmits<{ rotated: [] }>()
const { t, locale } = useI18n()
const { api } = useAdminApi()
const toast = useToast()

const url = ref(props.detail.tutorUrl)
watch(() => props.detail.tutorUrl, (v) => (url.value = v))
const confirming = ref(false)
const rotating = ref(false)

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    toast.success(t('student.commonCopiedToClipboard'), 1500)
  } catch {
    toast.error(t('auth.errors.generic'))
  }
}

async function rotate() {
  confirming.value = false
  rotating.value = true
  try {
    const body = await api<{ tutor_url?: string }>(`/api/admin/conversations/${encodeURIComponent(props.detail.conversationId)}/rotate-token`, { method: 'POST' })
    if (body.tutor_url) url.value = body.tutor_url
    toast.success(t('admin.ops.rotated'), 2500)
    emit('rotated')
  } catch (e) {
    toast.error(apiErrorInfo(e).message ?? t('auth.errors.generic'))
  } finally {
    rotating.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt class="text-text-secondary">{{ t('admin.ops.status') }}</dt><dd>{{ props.detail.tutorStatus }}</dd>
      <dt class="text-text-secondary">{{ t('admin.ops.completedAt') }}</dt>
      <dd>{{ props.detail.completedAt ? formatDateTime(props.detail.completedAt, locale) : '—' }}</dd>
      <dt class="text-text-secondary">{{ t('admin.ops.version') }}</dt><dd>{{ props.detail.version }}</dd>
      <dt class="text-text-secondary">{{ t('admin.ops.student') }}</dt>
      <dd class="break-all">{{ props.detail.studentName ?? '—' }} · {{ props.detail.studentEmail ?? '—' }}</dd>
    </dl>
    <div>
      <label for="tutor-url" class="mb-1.5 block text-sm font-semibold">{{ t('admin.ops.tutorUrl') }}</label>
      <div class="flex gap-2">
        <input id="tutor-url" :value="url" readonly class="h-10 min-w-0 flex-1 rounded-lg border border-border-subtle bg-bg-secondary px-3 font-mono text-xs" @focus="($event.target as HTMLInputElement).select()">
        <AuthButton size="sm" variant="secondary" @click="copy">{{ t('student.commonCopy') }}</AuthButton>
      </div>
      <AuthButton class="mt-3" size="sm" variant="ghost" :loading="rotating" @click="confirming = true">{{ t('admin.ops.rotate') }}</AuthButton>
    </div>
    <ConfirmDialog
      :open="confirming"
      :title="t('admin.ops.rotateTitle')"
      :body="t('admin.ops.rotateBody')"
      :confirm-label="t('admin.ops.rotate')"
      :cancel-label="t('auth.cancel')"
      @confirm="rotate"
      @cancel="confirming = false"
    />
  </div>
</template>
