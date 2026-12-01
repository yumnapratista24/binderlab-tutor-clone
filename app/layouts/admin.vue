<script setup lang="ts">
import AppToastHost from '~/components/ui/AppToastHost.vue'
import { ADMIN_NAV } from '~/lib/admin/nav'

useSeoMeta({ robots: 'noindex, nofollow' })

const { t } = useI18n()
const route = useRoute()
const { state, logout } = useAdminSession()

const active = (to: string) => route.path === to || route.path.startsWith(`${to}/`)

async function onLogout() {
  await logout()
  await navigateTo('/admin/login')
}
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-white wide:flex-row">
    <header class="flex flex-col border-b border-header-border bg-bg-secondary wide:min-h-dvh wide:w-56 wide:shrink-0 wide:border-r wide:border-b-0">
      <div class="flex items-center justify-between gap-2 px-4 py-3">
        <span class="text-base font-bold text-primary">{{ t('admin.title') }}</span>
        <span v-if="state" class="truncate text-xs text-text-tertiary wide:hidden">{{ state.username }}</span>
      </div>
      <nav :aria-label="t('admin.title')" class="flex gap-1 overflow-x-auto px-2 pb-2 wide:flex-1 wide:flex-col wide:overflow-visible wide:pb-0">
        <NuxtLink
          v-for="item in ADMIN_NAV"
          :key="item.to"
          :to="item.to"
          class="shrink-0 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap text-text-secondary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-primary"
          :class="active(item.to) ? 'bg-secondary font-semibold text-primary' : ''"
          :aria-current="active(item.to) ? 'page' : undefined"
        >{{ t(item.key) }}</NuxtLink>
      </nav>
      <div class="hidden flex-col gap-1 border-t border-header-border px-4 py-3 wide:flex">
        <span v-if="state" class="truncate text-xs text-text-tertiary">{{ state.username }}</span>
        <button type="button" class="cursor-pointer text-left text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-primary" @click="onLogout">{{ t('admin.logout') }}</button>
      </div>
    </header>
    <main class="min-w-0 flex-1">
      <slot />
      <div class="border-t border-header-border px-4 py-3 wide:hidden">
        <button type="button" class="cursor-pointer text-sm font-semibold text-primary" @click="onLogout">{{ t('admin.logout') }}</button>
      </div>
    </main>
    <AppToastHost />
  </div>
</template>
