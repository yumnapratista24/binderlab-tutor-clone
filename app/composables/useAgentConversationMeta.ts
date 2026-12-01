import { useQuery } from '@tanstack/vue-query'
import { isMap, pick, str } from '~/lib/tutor/dart'

export function useAgentConversationMeta(cid: Ref<string>, enabled: Ref<boolean>) {
  const { api } = useApi()
  return useQuery({
    queryKey: computed(() => ['agent-conversation', cid.value]),
    queryFn: async () => {
      const data: unknown = await api(`/api/v3/ai-agents/conversations/${encodeURIComponent(cid.value)}`)
      const body = isMap(data) ? data : {}
      return { botId: str(pick(body, ['bot_id', 'botId'])), title: str(body.title) }
    },
    enabled
  })
}
