<script setup lang="ts">
import AdminDialog from './AdminDialog.vue'
import ModelPicker from './ModelPicker.vue'
import AuthButton from '~/components/auth/AuthButton.vue'
import AuthField from '~/components/auth/AuthField.vue'
import { apiErrorInfo } from '~/lib/admin/api-error'
import {
  REASONING_EFFORTS,
  buildProfilePayload,
  emptyProfileForm,
  formFromProfile,
  mapProfileError,
  validateProfileForm,
  type Catalog,
  type FieldErrors,
  type LlmProfile,
  type ProfileForm
} from '~/lib/admin/llm-profile'

const props = defineProps<{ open: boolean, profile: LlmProfile | null, catalog: Catalog | null, catalogLoading: boolean }>()
const emit = defineEmits<{ close: [], saved: [] }>()

const { t } = useI18n()
const { api } = useAdminApi()
const toast = useToast()

const form = reactive<ProfileForm>(emptyProfileForm())
const errors = ref<FieldErrors>({})
const saving = ref(false)
const effortReset = ref(false)
const effortId = useId()

const models = computed(() => props.catalog?.models ?? [])
const replyModel = computed(() => models.value.find(m => m.id === form.replyModel.trim()) ?? null)
const showEffort = computed(() => replyModel.value?.supportsReasoning === true || (replyModel.value === null && form.replyEffort !== ''))
const stale = computed(() => props.catalog?.stale === true)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    Object.assign(form, props.profile ? formFromProfile(props.profile) : emptyProfileForm())
    errors.value = {}
    effortReset.value = false
  },
  { immediate: true }
)

watch(replyModel, (model) => {
  if (!model) return
  if (!model.supportsReasoning && form.replyEffort !== '') {
    form.replyEffort = ''
    effortReset.value = true
  } else if (model.supportsReasoning) {
    effortReset.value = false
  }
})

const err = (field: keyof FieldErrors) => (errors.value[field] ? t(errors.value[field]!) : null)

async function submit() {
  errors.value = validateProfileForm(form)
  if (Object.keys(errors.value).length > 0) return
  saving.value = true
  try {
    const body = buildProfilePayload(form)
    if (props.profile) await api(`/api/admin/llm-profiles/${encodeURIComponent(props.profile.id)}`, { method: 'PATCH', body })
    else await api('/api/admin/llm-profiles', { method: 'POST', body })
    toast.success(t('admin.llm.saved'), 2500)
    emit('saved')
  } catch (e) {
    const mapped = mapProfileError(apiErrorInfo(e), form)
    errors.value = mapped.fieldErrors
    if (mapped.toast) toast.error(t(mapped.toast))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AdminDialog :open="props.open" :title="props.profile ? t('admin.llm.editTitle') : t('admin.llm.newTitle')" :close-label="t('admin.common.close')" @close="emit('close')">
    <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
      <p v-if="stale" role="status" class="rounded-lg bg-bg-tertiary px-3 py-2 text-sm text-text-secondary">{{ t('admin.llm.catalogStale') }}</p>
      <AuthField v-model="form.name" :label="t('admin.llm.name')" :error="err('name')" required />
      <ModelPicker v-model="form.replyModel" :models="models" :label="t('admin.llm.replyModel')" :error="err('replyModel')" :stale="stale" :loading="props.catalogLoading" />
      <div v-if="showEffort">
        <label :for="effortId" class="mb-1.5 block text-sm font-semibold text-text-primary">{{ t('admin.llm.reasoningEffort') }}</label>
        <select
          :id="effortId"
          v-model="form.replyEffort"
          class="block h-11 w-full rounded-xl border bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
          :class="errors.replyEffort ? 'border-danger' : 'border-border-subtle'"
          :aria-invalid="errors.replyEffort ? 'true' : undefined"
        >
          <option value="">{{ t('admin.llm.effortNone') }}</option>
          <option v-for="e in REASONING_EFFORTS" :key="e" :value="e">{{ e }}</option>
        </select>
      </div>
      <p v-if="err('replyEffort')" role="alert" class="-mt-2 text-sm text-danger">{{ err('replyEffort') }}</p>
      <p v-else-if="effortReset" role="status" class="-mt-2 text-sm text-text-secondary">{{ t('admin.llm.reasoningUnsupported') }}</p>

      <fieldset class="flex flex-col gap-2">
        <label class="flex cursor-pointer items-center gap-2 text-sm font-semibold text-text-primary">
          <input v-model="form.judgeAuto" type="checkbox" class="size-5 accent-primary">
          {{ t('admin.llm.judgeModel') }} · {{ t('admin.llm.auto') }}
        </label>
        <ModelPicker v-if="!form.judgeAuto" v-model="form.judgeModel" :models="models" :label="t('admin.llm.judgeModel')" :error="err('judgeModel')" :stale="stale" :loading="props.catalogLoading" />
      </fieldset>
      <fieldset class="flex flex-col gap-2">
        <label class="flex cursor-pointer items-center gap-2 text-sm font-semibold text-text-primary">
          <input v-model="form.verifyAuto" type="checkbox" class="size-5 accent-primary">
          {{ t('admin.llm.verifyModel') }} · {{ t('admin.llm.auto') }}
        </label>
        <ModelPicker v-if="!form.verifyAuto" v-model="form.verifyModel" :models="models" :label="t('admin.llm.verifyModel')" :error="err('verifyModel')" :stale="stale" :loading="props.catalogLoading" />
      </fieldset>

      <div class="mt-2 flex justify-end gap-2">
        <AuthButton variant="ghost" @click="emit('close')">{{ t('auth.cancel') }}</AuthButton>
        <AuthButton type="submit" :loading="saving">{{ t('auth.save') }}</AuthButton>
      </div>
    </form>
  </AdminDialog>
</template>
