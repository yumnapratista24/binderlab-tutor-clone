<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthField from '~/components/auth/AuthField.vue'
import AgentAvatar from '~/components/ui/AgentAvatar.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import LoadError from '~/components/ui/LoadError.vue'
import {
  AGENT_DESCRIPTION_MAX,
  AGENT_PROMPT_MAX,
  agentFromResponse,
  agentPatch,
  mapAgentErrors,
  validateAgentForm,
  type AgentForm
} from '~/lib/admin/agent'
import { apiErrorInfo } from '~/lib/admin/api-error'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const { t } = useI18n()
const { api } = useAdminApi()
const toast = useToast()
const queryClient = useQueryClient()
useSeoMeta({ title: () => t('admin.nav.agent') })

const query = useQuery({
  queryKey: ['admin', 'agent'],
  queryFn: async () => agentFromResponse(await api('/api/admin/agent'))
})

const form = reactive<AgentForm>({ name: '', username: '', avatar: '', description: '', systemPrompt: '', isActive: true })
const errors = ref<Partial<Record<keyof AgentForm, string>>>({})
const saving = ref(false)
const switchId = useId()

watch(
  () => query.data.value,
  (agent) => {
    if (agent) Object.assign(form, agent.form)
  },
  { immediate: true }
)

const patch = computed(() => (query.data.value ? agentPatch(query.data.value.form, form) : {}))
const dirty = computed(() => Object.keys(patch.value).length > 0)
const fieldError = (f: keyof AgentForm) => (errors.value[f] ? t(errors.value[f]!) : null)

async function submit() {
  const local = validateAgentForm(form)
  errors.value = local
  if (Object.keys(local).length > 0 || !dirty.value) return
  saving.value = true
  try {
    const body = await api('/api/admin/agent', { method: 'PATCH', body: patch.value })
    queryClient.setQueryData(['admin', 'agent'], agentFromResponse(body))
    toast.success(t('admin.agent.saved'), 2500)
  } catch (e) {
    const info = apiErrorInfo(e)
    const mapped = mapAgentErrors(info)
    errors.value = mapped
    if (Object.keys(mapped).length === 0) toast.error(info.message ?? t('auth.errors.generic'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="max-w-[720px] p-4 wide:p-6">
    <h1 class="mb-4 text-xl font-bold text-text-primary">{{ t('admin.nav.agent') }}</h1>
    <div v-if="query.isLoading.value" class="flex justify-center py-12"><AppSpinner :label="t('auth.loading')" /></div>
    <LoadError v-else-if="query.isError.value" :message="t('admin.agent.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="query.refetch()" />
    <form v-else class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <AuthField v-model="form.name" :label="t('admin.agent.name')" :error="fieldError('name')" required />
      <AuthField v-model="form.username" :label="t('admin.agent.username')" :hint="t('admin.agent.usernameHint')" :error="fieldError('username')" required />
      <div class="flex items-start gap-3">
        <AgentAvatar :name="form.name || '?'" :image-url="form.avatar.trim() || null" :size="48" class="mt-7" />
        <AuthField v-model="form.avatar" class="min-w-0 flex-1" :label="t('admin.agent.avatar')" :error="fieldError('avatar')" placeholder="https://" />
      </div>
      <AuthField v-model="form.description" multiline :rows="3" :label="t('admin.agent.description')" :hint="`${form.description.length}/${AGENT_DESCRIPTION_MAX}`" :error="fieldError('description')" />
      <AuthField
        v-model="form.systemPrompt"
        multiline
        mono
        :rows="14"
        :label="t('admin.agent.systemPrompt')"
        :hint="t('admin.agent.systemPromptHint', { count: form.systemPrompt.length, max: AGENT_PROMPT_MAX })"
        :error="fieldError('systemPrompt')"
      />
      <div class="flex items-center gap-3">
        <input :id="switchId" v-model="form.isActive" type="checkbox" role="switch" class="size-5 accent-primary">
        <label :for="switchId" class="text-sm text-text-primary">
          <span class="font-semibold">{{ t('admin.agent.isActive') }}</span>
          <span class="block text-text-secondary">{{ t('admin.agent.isActiveHint') }}</span>
        </label>
      </div>
      <p class="text-sm text-text-secondary">
        {{ t('admin.agent.modelNote') }}
        <NuxtLink to="/admin/llm-profiles" class="font-semibold text-primary underline">{{ t('admin.nav.llm') }}</NuxtLink>
      </p>
      <div class="flex justify-end">
        <AuthButton type="submit" :loading="saving" :disabled="!dirty">{{ t('auth.save') }}</AuthButton>
      </div>
    </form>
  </div>
</template>
