import { agentMessagesFromJson, copyMessage, isFailed, isPending, type AgentMessage } from '~/lib/tutor/agent-message'
import { applyStreamChunk, isTurnInFlight, startChatTurn, type ChatTurn } from '~/lib/tutor/chat-turn'
import {
  hasPendingAssistant,
  mergeServerHistory,
  retryableTurn,
  serverPageLooksStale,
  upsertAgentMessage,
  withStreamingTurn
} from '~/lib/tutor/chat-updates'
import type { Translate } from '~/lib/tutor/dart'
import { tutorTurnSettled } from '~/lib/tutor/gap-tracker'
import { firstSettledMessageId, mergeOlderAgentMessages, openingReportCard, scanOlderForReportCard } from '~/lib/tutor/message-paging'
import type { TutorReportCard } from '~/lib/tutor/report-card'
import { agentSendErrorMessage, errorStatus, NetworkError } from '~/lib/tutor/send-error'

export const TUTOR_CHAT_PAGE_SIZE = 50
export const TUTOR_CHAT_POLL_INTERVAL_MS = 2_500
export const TUTOR_CHAT_POLL_TIMEOUT_MS = 180_000
export const TUTOR_CHAT_MAX_PAGE_SIZE = 100
export const TUTOR_CHAT_REPORT_CARD_MAX_PAGES = 20

export type TutorSendResult = 'sent' | 'ignored' | 'in-flight'

export interface TutorChatOptions {
  pollIntervalMs?: number
  pollTimeoutMs?: number
  idleTimeoutMs?: number
}

export function useTutorChat(conversationId: string, options: TutorChatOptions = {}) {
  const { api, authorization, onUnauthorized, credential } = useApi()
  const { t: i18nT } = useI18n()
  const t: Translate = (key, params) => i18nT(key, params ?? {})
  const pollInterval = options.pollIntervalMs ?? TUTOR_CHAT_POLL_INTERVAL_MS
  const pollTimeout = options.pollTimeoutMs ?? TUTOR_CHAT_POLL_TIMEOUT_MS
  const base = `/api/v3/ai-agents/conversations/${encodeURIComponent(conversationId)}`

  const messages = shallowRef<AgentMessage[]>([])
  const loading = ref(true)
  const loadError = shallowRef<unknown>(null)
  const hasMore = ref(false)
  const sending = ref(false)
  const loadingMore = ref(false)
  const turnSettled = ref(0)
  const olderReportCard = shallowRef<TutorReportCard | null>(null)
  const reportCard = computed(() => openingReportCard(messages.value) ?? olderReportCard.value)
  const pendingReply = computed(() => hasPendingAssistant(messages.value))
  const busy = computed(() => sending.value || pendingReply.value)
  const canRetry = computed(() => !busy.value && retryableTurn(messages.value) !== null)

  let loaded = false
  let disposed = false
  let seq = 0
  let streamAbort: AbortController | null = null
  let pollTimer: ReturnType<typeof setInterval> | null = null
  let pollDeadline = 0

  function setMessages(next: AgentMessage[]) {
    if (disposed) return
    const previous = loaded ? messages.value : null
    messages.value = next
    if (tutorTurnSettled(previous, next)) turnSettled.value++
  }

  async function fetchPage(query: { limit?: number, before?: string | null, cursor?: string | null } = {}) {
    const params: Record<string, string | number> = { limit: query.limit ?? TUTOR_CHAT_PAGE_SIZE }
    if (query.before) params.before = query.before
    if (query.cursor) params.cursor = query.cursor
    return agentMessagesFromJson(await api(`${base}/messages`, { query: params }))
  }

  const oldestServerId = () => firstSettledMessageId(messages.value)
  const newestServerId = () => firstSettledMessageId([...messages.value].reverse())

  async function load() {
    loading.value = true
    loadError.value = null
    try {
      const page = await fetchPage()
      if (disposed) return
      hasMore.value = page.length >= TUTOR_CHAT_PAGE_SIZE
      messages.value = page
      loaded = true
      if (hasPendingAssistant(page)) armPoll()
      if (hasMore.value && openingReportCard(page) === null) void findOlderReportCard()
    } catch (e) {
      loadError.value = e
    } finally {
      loading.value = false
    }
  }

  async function findOlderReportCard() {
    const before = oldestServerId()
    if (before === null || olderReportCard.value !== null) return
    try {
      const card = await scanOlderForReportCard(
        cursor => fetchPage({ before: cursor, limit: TUTOR_CHAT_MAX_PAGE_SIZE }),
        before,
        TUTOR_CHAT_MAX_PAGE_SIZE,
        TUTOR_CHAT_REPORT_CARD_MAX_PAGES
      )
      if (!disposed && card) olderReportCard.value = card
    } catch {
      return
    }
  }

  async function loadMore() {
    if (loadingMore.value || sending.value || !hasMore.value) return
    const cursor = oldestServerId()
    if (cursor === null) return
    loadingMore.value = true
    try {
      const older = await fetchPage({ before: cursor })
      if (disposed) return
      if (older.length < TUTOR_CHAT_PAGE_SIZE) hasMore.value = false
      if (older.length === 0) return
      setMessages(mergeOlderAgentMessages(messages.value, older))
    } catch {
      return
    } finally {
      loadingMore.value = false
    }
  }

  async function reconcileFromServer() {
    try {
      const server = await fetchPage()
      if (disposed) return
      if (!serverPageLooksStale(messages.value, server)) setMessages(mergeServerHistory(messages.value, server))
    } catch {
      return
    }
  }

  function stopPoll() {
    if (pollTimer !== null) clearInterval(pollTimer)
    pollTimer = null
  }

  function armPoll() {
    stopPoll()
    if (disposed) return
    pollDeadline = Date.now() + pollTimeout
    pollTimer = setInterval(() => void pollPending(), pollInterval)
  }

  function failOutstanding() {
    setMessages(
      messages.value.map(m =>
        m.role === 'ASSISTANT' && isPending(m)
          ? copyMessage(m, { status: 'FAILED', content: m.content !== '' ? m.content : t('student.agentSendTransient') })
          : m
      )
    )
  }

  async function pollPending() {
    if (disposed) return stopPoll()
    if (sending.value || loadingMore.value) return
    if (!hasPendingAssistant(messages.value)) return stopPoll()
    if (Date.now() >= pollDeadline) {
      stopPoll()
      await reconcileFromServer()
      if (hasPendingAssistant(messages.value)) failOutstanding()
      return
    }
    try {
      const page = await fetchPage({ cursor: newestServerId() })
      if (disposed || page.length === 0) return
      let merged = messages.value
      for (const m of page) merged = upsertAgentMessage(merged, m)
      setMessages(merged)
      if (!hasPendingAssistant(merged)) stopPoll()
    } catch {
      return
    }
  }

  async function send(text: string): Promise<TutorSendResult> {
    const content = text.trim()
    if (content === '' || busy.value) return 'ignored'
    const now = new Date()
    const tag = `${now.getTime() * 1000}-${seq++}`
    let turn: ChatTurn = startChatTurn(conversationId, content, now, tag)
    let shown: AgentMessage[] = []
    const publish = () => {
      const rows = [turn.user, turn.assistant]
      setMessages(withStreamingTurn(messages.value, shown, rows))
      shown = rows
    }

    sending.value = true
    publish()
    const abort = new AbortController()
    streamAbort = abort
    let keepPolling = false
    let inFlight = false
    try {
      const stream = streamNdjson(`${base}/messages`, {
        body: { content },
        headers: await authorization(),
        signal: abort.signal,
        idleTimeoutMs: options.idleTimeoutMs
      })
      for await (const chunk of stream) {
        const result = applyStreamChunk(turn, chunk, t)
        turn = result.turn
        if (result.changed) publish()
      }
      if (isPending(turn.assistant)) {
        turn = { ...turn, assistant: copyMessage(turn.assistant, { status: 'COMPLETE' }) }
        publish()
      }
      if (!isFailed(turn.assistant)) await reconcileFromServer()
    } catch (e) {
      if (abort.signal.aborted && disposed) return 'sent'
      if (errorStatus(e) === 401) void onUnauthorized()
      const persisted = !turn.assistant.id.startsWith('temp-')
      if (!persisted && isTurnInFlight(e)) {
        inFlight = true
        setMessages(withStreamingTurn(messages.value, shown, []))
        shown = []
      } else if (persisted && e instanceof NetworkError) {
        keepPolling = true
      } else {
        turn = {
          ...turn,
          assistant: copyMessage(turn.assistant, {
            status: 'FAILED',
            content: turn.buf === '' ? agentSendErrorMessage(e, t) : turn.buf
          })
        }
        publish()
      }
    } finally {
      if (streamAbort === abort) streamAbort = null
      sending.value = false
    }
    if (inFlight) {
      await reconcileFromServer()
      if (hasPendingAssistant(messages.value)) armPoll()
      return 'in-flight'
    }
    if (keepPolling) armPoll()
    return 'sent'
  }

  async function retryLast() {
    if (busy.value) return
    const target = retryableTurn(messages.value)
    if (target === null) return
    setMessages(messages.value.slice(0, -2))
    await send(target.content)
  }

  async function refreshNewest() {
    if (sending.value || !loaded) return
    await reconcileFromServer()
    turnSettled.value++
    if (hasPendingAssistant(messages.value) && pollTimer === null) armPoll()
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') void refreshNewest()
  }

  if (import.meta.client) document.addEventListener('visibilitychange', onVisibility)

  onScopeDispose(() => {
    disposed = true
    stopPoll()
    streamAbort?.abort()
    if (import.meta.client) document.removeEventListener('visibilitychange', onVisibility)
  })

  return {
    messages,
    loading,
    loadError,
    hasMore,
    sending,
    loadingMore,
    turnSettled,
    reportCard,
    pendingReply,
    busy,
    canRetry,
    credentialKind: credential.kind,
    load,
    loadMore,
    send,
    retryLast,
    refreshNewest
  }
}
