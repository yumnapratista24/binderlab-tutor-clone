import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { tutorConversationFromJson, type TutorConversation } from '~/lib/tutor/conversation'
import { isMap } from '~/lib/tutor/dart'
import { tutorGapActionOutcome, type TutorGapActionOutcome } from '~/lib/tutor/gap-tracker'
import { errorStatus } from '~/lib/tutor/send-error'

export function tutorConversationQueryKey(conversationId: string) {
  return ['tutor-conversation', conversationId] as const
}

export function useTutorConversation(conversationId: string, turnSettled?: Ref<number>) {
  const { api } = useApi()
  const queryClient = useQueryClient()
  const key = tutorConversationQueryKey(conversationId)
  const base = `/api/tutoring/tutor-conversation/${encodeURIComponent(conversationId)}`

  const parse = (data: unknown) => tutorConversationFromJson(isMap(data) ? data : {})

  const query = useQuery({
    queryKey: key,
    queryFn: async () => parse(await api(base))
  })

  async function refreshQuietly() {
    try {
      queryClient.setQueryData(key, parse(await api(base)))
    } catch {
      return
    }
  }

  if (turnSettled) watch(turnSettled, () => void refreshQuietly())

  async function apply(action: 'skip' | 'dispute', gapId: string): Promise<TutorGapActionOutcome> {
    try {
      const updated = parse(
        await api(`${base}/gaps/${encodeURIComponent(gapId)}/${action}`, { method: 'POST', body: {} })
      )
      queryClient.setQueryData(key, updated)
      return 'success'
    } catch (error) {
      const outcome = tutorGapActionOutcome(errorStatus(error))
      if (outcome === 'conflict') await refreshQuietly()
      return outcome
    }
  }

  const conversation = computed<TutorConversation | null>(() => query.data.value ?? null)

  return {
    conversation,
    query,
    refresh: refreshQuietly,
    skip: (gapId: string) => apply('skip', gapId),
    dispute: (gapId: string) => apply('dispute', gapId)
  }
}
