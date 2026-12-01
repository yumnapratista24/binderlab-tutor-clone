<script setup lang="ts">
definePageMeta({
  layout: 'admin',
  middleware: ['admin', () => navigateTo('/admin/tutors', { replace: true })]
})
</script>

<template>
  <div />
</template>
