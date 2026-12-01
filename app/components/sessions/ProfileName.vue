<script setup lang="ts">
import { isValidName } from '~/lib/auth/validation'

const props = defineProps<{ name: string, save: (name: string) => Promise<void> }>()

const { t } = useI18n()
const editing = ref(false)
const draft = ref('')
const saving = ref(false)
const failed = ref(false)
const inputId = useId()
const valid = computed(() => isValidName(draft.value))
const showInvalid = computed(() => draft.value !== '' && !valid.value)

function start() {
  draft.value = props.name
  failed.value = false
  editing.value = true
}

async function submit() {
  if (!valid.value || saving.value) return
  saving.value = true
  failed.value = false
  try {
    await props.save(draft.value.trim())
    editing.value = false
  } catch {
    failed.value = true
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="min-w-0">
    <template v-if="editing">
      <form class="flex items-center gap-2" novalidate @submit.prevent="submit">
        <label :for="inputId" class="sr-only">{{ t('auth.nameLabel') }}</label>
        <input
          :id="inputId"
          v-model="draft"
          type="text"
          autocomplete="name"
          class="h-10 min-w-0 flex-1 rounded-lg border bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-primary"
          :class="showInvalid ? 'border-danger' : 'border-border-subtle'"
          :aria-invalid="showInvalid ? 'true' : undefined"
        >
        <button type="submit" :disabled="!valid || saving" class="h-10 cursor-pointer rounded-lg bg-primary px-3 text-sm font-bold text-white disabled:opacity-50">{{ t('auth.save') }}</button>
        <button type="button" class="h-10 cursor-pointer rounded-lg px-2 text-sm font-semibold text-soft-purple" @click="editing = false">{{ t('auth.cancel') }}</button>
      </form>
      <p v-if="showInvalid" role="alert" class="mt-1 text-xs text-danger">{{ t('auth.nameError') }}</p>
      <p v-else-if="failed" role="alert" class="mt-1 text-xs text-danger">{{ t('auth.errors.generic') }}</p>
    </template>
    <button
      v-else
      type="button"
      class="flex max-w-full cursor-pointer items-center gap-1 text-sm text-text-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-primary"
      :aria-label="t('auth.editName')"
      @click="start"
    >
      <span class="truncate">{{ t('student.standalone.sessions.signedInAs', { name: props.name }) }}</span>
      <Icon name="material-symbols:edit-outline" size="16" class="shrink-0" />
    </button>
  </div>
</template>
