<script setup lang="ts">
import AppToastHost from '~/components/ui/AppToastHost.vue'

useSeoMeta({ robots: 'noindex, nofollow' })
</script>

<template>
  <div class="min-h-dvh bg-white">
    <slot />
    <AppToastHost />
  </div>
</template>
