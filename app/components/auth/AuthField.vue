<script setup lang="ts">
const props = withDefaults(defineProps<{
  modelValue: string
  label: string
  type?: 'text' | 'email' | 'password' | 'url' | 'search'
  error?: string | null
  hint?: string | null
  autocomplete?: string
  placeholder?: string
  required?: boolean
  multiline?: boolean
  mono?: boolean
  rows?: number
  showLabel?: string
  hideLabel?: string
}>(), {
  type: 'text',
  error: null,
  hint: null,
  autocomplete: undefined,
  placeholder: undefined,
  required: false,
  multiline: false,
  mono: false,
  rows: 6,
  showLabel: 'Show',
  hideLabel: 'Hide'
})

const emit = defineEmits<{ 'update:modelValue': [value: string], blur: [] }>()

const id = useId()
const revealed = ref(false)
const isPassword = computed(() => props.type === 'password')
const inputType = computed(() => (isPassword.value && revealed.value ? 'text' : props.type))
const describedBy = computed(() => (props.error ? `${id}-error` : props.hint ? `${id}-hint` : undefined))
const base = 'block w-full rounded-xl border bg-white px-3 text-base text-text-primary placeholder:text-text-tertiary focus-visible:outline-2 focus-visible:outline-primary'

function onInput(e: Event) {
  emit('update:modelValue', (e.target as HTMLInputElement | HTMLTextAreaElement).value)
}
</script>

<template>
  <div>
    <label :for="id" class="mb-1.5 block text-sm font-semibold text-text-primary">{{ props.label }}</label>
    <div class="relative">
      <textarea
        v-if="props.multiline"
        :id="id"
        :value="props.modelValue"
        :rows="props.rows"
        :placeholder="props.placeholder"
        :required="props.required"
        :aria-invalid="props.error ? 'true' : undefined"
        :aria-describedby="describedBy"
        :class="[base, 'py-2.5', props.mono ? 'font-mono text-sm' : '', props.error ? 'border-danger' : 'border-border-subtle']"
        @input="onInput"
        @blur="emit('blur')"
      />
      <input
        v-else
        :id="id"
        :value="props.modelValue"
        :type="inputType"
        :autocomplete="props.autocomplete"
        :placeholder="props.placeholder"
        :required="props.required"
        :aria-invalid="props.error ? 'true' : undefined"
        :aria-describedby="describedBy"
        :class="[base, 'h-12', isPassword ? 'pr-16' : '', props.error ? 'border-danger' : 'border-border-subtle']"
        @input="onInput"
        @blur="emit('blur')"
      >
      <button
        v-if="isPassword"
        type="button"
        class="absolute inset-y-0 right-0 min-w-11 cursor-pointer px-3 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-primary"
        :aria-pressed="revealed"
        @click="revealed = !revealed"
      >{{ revealed ? props.hideLabel : props.showLabel }}</button>
    </div>
    <p v-if="props.error" :id="`${id}-error`" role="alert" class="mt-1.5 text-sm text-danger">{{ props.error }}</p>
    <p v-else-if="props.hint" :id="`${id}-hint`" class="mt-1.5 text-sm text-text-secondary">{{ props.hint }}</p>
  </div>
</template>
