<script setup lang="ts">
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import LlmProfileFormDialog from '~/components/admin/LlmProfileFormDialog.vue'
import AppBadge from '~/components/ui/AppBadge.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import ConfirmDialog from '~/components/ui/ConfirmDialog.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import AuthButton from '~/components/auth/AuthButton.vue'
import { apiErrorInfo } from '~/lib/admin/api-error'
import { catalogFromResponse, profileActionErrorKey, profileFromJson, type LlmProfile } from '~/lib/admin/llm-profile'
import { formatShortDate } from '~/lib/format'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const { t, locale } = useI18n()
const { api } = useAdminApi()
const toast = useToast()
const queryClient = useQueryClient()
useSeoMeta({ title: () => t('admin.nav.llm') })

const profilesQuery = useQuery({
  queryKey: ['admin', 'llm-profiles'],
  queryFn: async () => {
    const body = await api<{ profiles?: unknown[], active_profile_id?: string | null }>('/api/admin/llm-profiles')
    return {
      profiles: (body.profiles ?? []).map(profileFromJson),
      activeId: body.active_profile_id ?? null
    }
  }
})

const catalogQuery = useQuery({
  queryKey: ['admin', 'llm-catalog'],
  queryFn: async () => catalogFromResponse(await api('/api/admin/llm-catalog')),
  staleTime: 10 * 60_000
})

const formOpen = ref(false)
const editing = ref<LlmProfile | null>(null)
const activating = ref<LlmProfile | null>(null)
const deleting = ref<LlmProfile | null>(null)

const profiles = computed(() => profilesQuery.data.value?.profiles ?? [])
const activeId = computed(() => profilesQuery.data.value?.activeId ?? null)
const catalogName = (id: string | null) => catalogQuery.data.value?.models.find(m => m.id === id)?.name ?? null

function openForm(profile: LlmProfile | null) {
  editing.value = profile
  formOpen.value = true
}

async function refresh() {
  await queryClient.invalidateQueries({ queryKey: ['admin', 'llm-profiles'] })
}

async function onSaved() {
  formOpen.value = false
  await refresh()
}

async function confirmActivate() {
  const target = activating.value
  activating.value = null
  if (!target) return
  try {
    await api(`/api/admin/llm-profiles/${encodeURIComponent(target.id)}/activate`, { method: 'POST' })
    toast.success(t('admin.llm.activated'), 2500)
    await refresh()
  } catch (e) {
    toast.error(t(profileActionErrorKey(apiErrorInfo(e))))
  }
}

async function confirmDelete() {
  const target = deleting.value
  deleting.value = null
  if (!target) return
  try {
    await api(`/api/admin/llm-profiles/${encodeURIComponent(target.id)}`, { method: 'DELETE' })
    toast.success(t('admin.llm.deleted'), 2500)
    await refresh()
  } catch (e) {
    toast.error(t(profileActionErrorKey(apiErrorInfo(e))))
  }
}
</script>

<template>
  <div class="p-4 wide:p-6">
    <div class="mb-4 flex items-center justify-between gap-3">
      <h1 class="text-xl font-bold text-text-primary">{{ t('admin.nav.llm') }}</h1>
      <AuthButton size="sm" @click="openForm(null)">{{ t('admin.llm.new') }}</AuthButton>
    </div>

    <div v-if="profilesQuery.isLoading.value" class="space-y-2" aria-busy="true">
      <div v-for="n in 3" :key="n" class="h-14 animate-pulse rounded-xl bg-bg-tertiary motion-reduce:animate-none" />
      <span class="sr-only"><AppSpinner :label="t('auth.loading')" /></span>
    </div>
    <LoadError v-else-if="profilesQuery.isError.value" :message="t('admin.llm.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="profilesQuery.refetch()" />
    <EmptyNote v-else-if="profiles.length === 0" :text="t('admin.llm.empty')" />
    <div v-else class="overflow-x-auto rounded-xl border border-header-border">
      <table class="w-full min-w-[720px] text-left text-sm">
        <thead class="bg-bg-secondary text-xs text-text-secondary uppercase">
          <tr>
            <th scope="col" class="px-3 py-2">{{ t('admin.llm.name') }}</th>
            <th scope="col" class="px-3 py-2">{{ t('admin.llm.colReply') }}</th>
            <th scope="col" class="px-3 py-2">{{ t('admin.llm.colJudge') }}</th>
            <th scope="col" class="px-3 py-2">{{ t('admin.llm.colVerify') }}</th>
            <th scope="col" class="px-3 py-2">{{ t('admin.llm.colCreated') }}</th>
            <th scope="col" class="px-3 py-2"><span class="sr-only">{{ t('admin.common.actions') }}</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in profiles" :key="p.id" class="border-t border-header-border align-top">
            <td class="px-3 py-3">
              <div class="font-semibold text-text-primary">{{ p.name }}</div>
              <div class="mt-1 flex gap-1">
                <AppBadge v-if="p.id === activeId" :label="t('admin.llm.badgeActive')" variant="success" />
                <AppBadge v-if="p.isDefault" :label="t('admin.llm.badgeDefault')" />
              </div>
            </td>
            <td class="px-3 py-3">
              <div class="font-mono text-xs text-text-primary">{{ p.replyModel }}</div>
              <div v-if="catalogName(p.replyModel)" class="text-xs text-text-tertiary">{{ catalogName(p.replyModel) }}</div>
              <AppBadge v-if="p.replyEffort" class="mt-1" :label="p.replyEffort" variant="primary" />
            </td>
            <td class="px-3 py-3 font-mono text-xs">
              <template v-if="p.judgeModel">{{ p.judgeModel }}</template>
              <span v-else class="text-text-tertiary" :title="t('admin.llm.autoTooltip')">—</span>
            </td>
            <td class="px-3 py-3 font-mono text-xs">
              <template v-if="p.verifyModel">{{ p.verifyModel }}</template>
              <span v-else class="text-text-tertiary" :title="t('admin.llm.autoTooltip')">—</span>
            </td>
            <td class="px-3 py-3 text-xs text-text-tertiary">{{ p.createdAt ? formatShortDate(new Date(p.createdAt), locale) : '' }}</td>
            <td class="px-3 py-3">
              <div class="flex justify-end gap-1">
                <AuthButton size="sm" variant="ghost" @click="openForm(p)">{{ t('admin.common.edit') }}</AuthButton>
                <AuthButton v-if="p.id !== activeId" size="sm" variant="secondary" @click="activating = p">{{ t('admin.llm.activate') }}</AuthButton>
                <AuthButton v-if="p.id !== activeId && !p.isDefault" size="sm" variant="ghost" @click="deleting = p">{{ t('admin.common.delete') }}</AuthButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <LlmProfileFormDialog
      :open="formOpen"
      :profile="editing"
      :catalog="catalogQuery.data.value ?? null"
      :catalog-loading="catalogQuery.isLoading.value"
      @close="formOpen = false"
      @saved="onSaved"
    />
    <ConfirmDialog
      :open="activating !== null"
      :title="t('admin.llm.activateTitle', { name: activating?.name ?? '' })"
      :body="t('admin.llm.activateBody')"
      :confirm-label="t('admin.llm.activate')"
      :cancel-label="t('auth.cancel')"
      @confirm="confirmActivate"
      @cancel="activating = null"
    />
    <ConfirmDialog
      :open="deleting !== null"
      :title="t('admin.llm.deleteTitle', { name: deleting?.name ?? '' })"
      :confirm-label="t('admin.common.delete')"
      :cancel-label="t('auth.cancel')"
      @confirm="confirmDelete"
      @cancel="deleting = null"
    />
  </div>
</template>
