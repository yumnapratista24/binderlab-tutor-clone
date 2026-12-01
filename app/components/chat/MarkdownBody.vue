<script setup lang="ts">
import { renderChatMarkdown } from '~/lib/chat/markdown'

const props = withDefaults(defineProps<{ source: string, streaming?: boolean }>(), { streaming: false })

const html = ref(renderChatMarkdown(props.source))
let frame: number | null = null

watch(
  () => props.source,
  (source) => {
    if (!props.streaming || typeof requestAnimationFrame === 'undefined') {
      html.value = renderChatMarkdown(source)
      return
    }
    if (frame !== null) return
    frame = requestAnimationFrame(() => {
      frame = null
      html.value = renderChatMarkdown(props.source)
    })
  }
)

watch(
  () => props.streaming,
  (streaming) => {
    if (!streaming) html.value = renderChatMarkdown(props.source)
  }
)

onBeforeUnmount(() => {
  if (frame !== null) cancelAnimationFrame(frame)
})
</script>

<template>
  <div class="md-body" v-html="html" />
</template>
