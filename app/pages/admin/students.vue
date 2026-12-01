<script setup lang="ts">
import { useInfiniteQuery, useQueryClient } from '@tanstack/vue-query'
import AuthButton from '~/components/auth/AuthButton.vue'
import AppBadge from '~/components/ui/AppBadge.vue'
import AppSpinner from '~/components/ui/AppSpinner.vue'
import ConfirmDialog from '~/components/ui/ConfirmDialog.vue'
import EmptyNote from '~/components/ui/EmptyNote.vue'
import LoadError from '~/components/ui/LoadError.vue'
import { apiErrorInfo } from '~/lib/admin/api-error'
import { adminStudentsFromResponse, type AdminStudent } from '~/lib/admin/students'
import { formatDateTime } from '~/lib/format'

definePageMeta({ layout: 'admin', middleware: 'admin' })

const PAGE_SIZE = 100

const { t, locale } = useI18n()
const { api } = useAdminApi()
const toast = useToast()
const queryClient = useQueryClient()
useSeoMeta({ title: () => t('admin.nav.students') })

const search = ref('')
const debounced = ref('')
let timer: ReturnType<typeof setTimeout> | null = null
watch(search, (v) => {
  if (timer !== null) clearTimeout(timer)
  timer = setTimeout(() => (debounced.value = v.trim()), 250)
})
onBeforeUnmount(() => {
  if (timer !== null) clearTimeout(timer)
})

const query = useInfiniteQuery({
  queryKey: computed(() => ['admin', 'students', debounced.value]),
  initialPageParam: 0,
  queryFn: async ({ pageParam }) =>
    adminStudentsFromResponse(await api('/api/admin/students', { query: { q: debounced.value || undefined, limit: PAGE_SIZE, offset: pageParam } })),
  getNextPageParam: (last, all) => (last.length === PAGE_SIZE ? all.length * PAGE_SIZE : undefined)
})

const students = computed(() => (query.data.value?.pages ?? []).flat())

const editingId = ref<string | null>(null)
const draft = ref('')
const unlinking = ref<AdminStudent | null>(null)

function startEdit(s: AdminStudent) {
  editingId.value = s.id
  draft.value = s.displayName ?? ''
}

async function patch(id: string, body: Record<string, unknown>): Promise<boolean> {
  try {
    await api(`/api/admin/students/${encodeURIComponent(id)}`, { method: 'PATCH', body })
    await queryClient.invalidateQueries({ queryKey: ['admin', 'students'] })
    return true
  } catch (e) {
    const info = apiErrorInfo(e)
    toast.error(info.code === 'STUDENT_NOT_FOUND' ? t('admin.students.notFound') : t('auth.errors.generic'))
    return false
  }
}

async function saveName(s: AdminStudent) {
  const name = draft.value.trim()
  if (name === '' || name === (s.displayName ?? '')) {
    editingId.value = null
    return
  }
  if (await patch(s.id, { display_name: name })) {
    editingId.value = null
    toast.success(t('admin.students.saved'), 2000)
  }
}

async function confirmUnlink() {
  const target = unlinking.value
  unlinking.value = null
  if (target && (await patch(target.id, { auth_user_id: null }))) toast.success(t('admin.students.unlinked'), 2500)
}

const fmt = (d: Date | null) => (d ? formatDateTime(d, locale.value) : '—')
</script>

<template>
  <div class="p-4 wide:p-6">
    <h1 class="mb-4 text-xl font-bold text-text-primary">{{ t('admin.nav.students') }}</h1>
    <label for="student-search" class="sr-only">{{ t('admin.students.search') }}</label>
    <input
      id="student-search"
      v-model="search"
      type="search"
      :placeholder="t('admin.students.search')"
      class="mb-4 h-11 w-full max-w-[420px] rounded-xl border border-border-subtle bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
    >
    <div v-if="query.isLoading.value" class="flex justify-center py-12"><AppSpinner :label="t('auth.loading')" /></div>
    <LoadError v-else-if="query.isError.value" :message="t('admin.students.loadFailed')" :retry-label="t('student.commonTryAgain')" @retry="query.refetch()" />
    <EmptyNote v-else-if="students.length === 0" :text="t('admin.students.empty')" />
    <template v-else>
      <div class="overflow-x-auto rounded-xl border border-header-border">
        <table class="w-full min-w-[760px] text-left text-sm">
          <thead class="bg-bg-secondary text-xs text-text-secondary uppercase">
            <tr>
              <th scope="col" class="px-3 py-2">{{ t('admin.students.colName') }}</th>
              <th scope="col" class="px-3 py-2">{{ t('auth.emailLabel') }}</th>
              <th scope="col" class="px-3 py-2">{{ t('admin.students.colAccount') }}</th>
              <th scope="col" class="px-3 py-2">{{ t('admin.students.colSessions') }}</th>
              <th scope="col" class="px-3 py-2">{{ t('admin.students.colLastSeen') }}</th>
              <th scope="col" class="px-3 py-2"><span class="sr-only">{{ t('admin.common.actions') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in students" :key="s.id" class="border-t border-header-border">
              <td class="px-3 py-2">
                <form v-if="editingId === s.id" class="flex gap-1" @submit.prevent="saveName(s)" @keydown.esc="editingId = null">
                  <input v-model="draft" :aria-label="t('admin.students.colName')" class="h-9 min-w-0 flex-1 rounded-lg border border-border-subtle px-2 text-sm focus-visible:outline-2 focus-visible:outline-primary">
                  <AuthButton type="submit" size="sm">{{ t('auth.save') }}</AuthButton>
                </form>
                <button v-else type="button" class="cursor-pointer text-left font-medium text-text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary" :aria-label="t('admin.students.editName', { name: s.displayName ?? s.email })" @click="startEdit(s)">
                  {{ s.displayName ?? '—' }}
                </button>
              </td>
              <td class="px-3 py-2 text-text-secondary">{{ s.email }}</td>
              <td class="px-3 py-2">
                <AppBadge v-if="s.authUserId" :label="t('admin.students.linked')" variant="success" :title="fmt(s.claimedAt)" />
                <AppBadge v-else :label="t('admin.students.notLinked')" />
              </td>
              <td class="px-3 py-2 text-text-secondary">{{ s.conversationsTotal }}</td>
              <td class="px-3 py-2 text-xs text-text-tertiary">{{ fmt(s.lastSeenAt) }}</td>
              <td class="px-3 py-2 text-right">
                <AuthButton v-if="s.authUserId" size="sm" variant="ghost" @click="unlinking = s">{{ t('admin.students.unlink') }}</AuthButton>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="query.hasNextPage.value" class="flex justify-center p-4">
        <AuthButton variant="secondary" size="sm" :loading="query.isFetchingNextPage.value" @click="query.fetchNextPage()">{{ t('auth.loadMore') }}</AuthButton>
      </div>
    </template>
    <ConfirmDialog
      :open="unlinking !== null"
      :title="t('admin.students.unlinkTitle', { name: unlinking?.displayName ?? unlinking?.email ?? '' })"
      :body="t('admin.students.unlinkBody')"
      :confirm-label="t('admin.students.unlink')"
      :cancel-label="t('auth.cancel')"
      @confirm="confirmUnlink"
      @cancel="unlinking = null"
    />
  </div>
</template>
