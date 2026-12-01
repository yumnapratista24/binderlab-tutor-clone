<script setup lang="ts">
import StudentSessions from '~/components/sessions/StudentSessions.vue'
import AppToastHost from '~/components/ui/AppToastHost.vue'
import PanelCard from '~/components/ui/PanelCard.vue'
import WebCanvas from '~/components/ui/WebCanvas.vue'

useSeoMeta({ robots: 'noindex, nofollow' })

const route = useRoute()
const wide = useIsWideWeb()
const { whenReady } = useSession()

const authed = ref(false)
const cid = computed(() => (route.params.cid ? String(route.params.cid) : ''))
const meta = useAgentConversationMeta(cid, computed(() => authed.value && wide.value && cid.value !== ''))
const preferredAgentId = computed(() => (cid.value ? meta.data.value?.botId ?? null : null))

onMounted(async () => {
  authed.value = (await whenReady()) !== null
})
</script>

<template>
  <WebCanvas v-if="wide">
    <PanelCard class="w-(--left-panel-width) flex-none" data-testid="left-panel">
      <StudentSessions v-if="authed" panel :selected-conversation-id="cid || null" :preferred-agent-id="preferredAgentId" />
    </PanelCard>
    <PanelCard class="flex-1" data-testid="right-panel">
      <slot />
    </PanelCard>
    <AppToastHost />
  </WebCanvas>
  <div v-else class="min-h-dvh bg-white">
    <slot />
    <AppToastHost />
  </div>
</template>
