import { intTryParse, isMap, str, type Translate } from './dart'

export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    readonly data: unknown
  ) {
    super(`HTTP ${status}`)
    this.name = 'HttpStatusError'
  }
}

export class NetworkError extends Error {
  constructor(message = 'network error') {
    super(message)
    this.name = 'NetworkError'
  }
}

export function errorStatus(error: unknown): number | null {
  if (error instanceof HttpStatusError) return error.status
  if (isMap(error)) {
    const s = error.status ?? error.statusCode
    if (typeof s === 'number') return s
    const res = error.response
    if (isMap(res) && typeof res.status === 'number') return res.status
  }
  return null
}

export function apiErrorMessage(body: unknown): string | null {
  if (!isMap(body)) return typeof body === 'string' && body.trim() !== '' ? body : null
  return str(body.message) ?? str(body.error)
}

const CREDIT_GATE_CODES = ['credits_exhausted', 'member_daily_limit', 'members_no_ai']

function bodyCode(data: unknown): string | null {
  if (!isMap(data)) return null
  const nested = isMap(data.data) ? str(data.data.code) : null
  return nested ?? str(data.code)
}

function errorBody(error: unknown): unknown {
  if (error instanceof HttpStatusError) return error.data
  if (isMap(error)) {
    if (error.data !== undefined) return error.data
    if (isMap(error.response)) return error.response._data ?? error.response.data
  }
  return undefined
}

export function agentSendErrorMessage(error: unknown, t: Translate): string {
  const status = errorStatus(error)
  if (status === null) return t('student.agentSendUnreachable')
  switch (status) {
    case 422:
      return t('student.agentSendBadKey')
    case 403:
      return t('student.agentSendAccessEnded')
    case 429:
      return t('student.agentSendRateLimited')
    case 402:
      switch (bodyCode(errorBody(error))) {
        case 'credits_exhausted':
          return t('student.agentSendCreditsExhausted')
        case 'member_daily_limit':
          return t('student.agentSendMemberDailyLimit')
        case 'members_no_ai':
          return t('student.agentSendMembersNoAi')
      }
      return t('student.agentSendOutOfCredit')
    case 404:
      return t('student.agentSendGone')
    default:
      return t('student.agentSendTransient')
  }
}

export function streamErrorAsStatusError(chunk: Record<string, unknown>): HttpStatusError | null {
  const rawStatus = chunk.status
  const code = str(chunk.code)
  const parsed = typeof rawStatus === 'number' ? Math.trunc(rawStatus) : intTryParse(String(rawStatus ?? ''))
  const status = parsed ?? (code !== null && CREDIT_GATE_CODES.includes(code) ? 402 : null)
  if (status === null) return null
  return new HttpStatusError(status, { ...(code !== null ? { code, data: { code } } : {}), message: chunk.message })
}

export function streamErrorMessage(chunk: Record<string, unknown>, buffered: string, t: Translate): string {
  if (buffered !== '') return buffered
  const refused = streamErrorAsStatusError(chunk)
  if (refused !== null) return agentSendErrorMessage(refused, t)
  return t('student.agentStreamFailed')
}

function requestId(error: unknown): string | null {
  if (!isMap(error) || !isMap(error.response)) return null
  const headers = error.response.headers
  const value = headers instanceof Headers ? headers.get('x-request-id') : isMap(headers) ? headers['x-request-id'] : null
  return typeof value === 'string' && value !== '' ? value : null
}

function causeName(error: unknown): string | null {
  if (error instanceof DOMException) return error.name
  if (isMap(error) && error.cause instanceof Error) return error.cause.name
  return null
}

export function networkErrorMessage(error: unknown, fallback: string, t: Translate): string {
  const status = errorStatus(error)
  if (status === null) {
    if (error instanceof NetworkError) return t('student.networkErrorConnection')
    const name = causeName(error)
    if (name === 'TimeoutError' || name === 'AbortError') return t('student.networkErrorTimeout')
    if (error instanceof Error && error.name === 'FetchError') return t('student.networkErrorConnection')
    return fallback
  }
  if (status === 401) return t('student.networkErrorSessionExpired')
  if (status === 403) return t('student.networkErrorForbidden')
  if (status >= 500) {
    const id = requestId(error)
    return id === null ? t('student.networkErrorServer') : t('student.networkErrorServerWithReference', { requestId: id })
  }
  return fallback
}
