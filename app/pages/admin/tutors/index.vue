<script setup lang="ts">
import EmptyNote from '~/components/ui/EmptyNote.vue'

definePageMeta({ layout: 'admin' })
const { t } = useI18n()
</script>

<template>
  <div class="flex flex-1 items-center justify-center">
    <EmptyNote :text="t('admin.observer.selectAssessment')" />
  </div>
</template>
