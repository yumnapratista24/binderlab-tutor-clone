export interface FieldIssue {
  path: string
  message: string
}

export interface ApiErrorInfo {
  status: number | null
  code: string | null
  message: string | null
  fields: FieldIssue[]
  retryAfterMs: number | null
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null
}

export function apiErrorInfo(error: unknown): ApiErrorInfo {
  const e = asRecord(error)
  const data = asRecord(e?.data)
  const status = typeof e?.statusCode === 'number'
    ? e.statusCode
    : typeof e?.status === 'number'
      ? e.status
      : null
  const rawFields = Array.isArray(data?.fields) ? data.fields : []
  const fields: FieldIssue[] = []
  for (const f of rawFields) {
    const r = asRecord(f)
    if (r && typeof r.path === 'string') fields.push({ path: r.path, message: typeof r.message === 'string' ? r.message : '' })
  }
  const message = typeof data?.message === 'string' ? data.message : typeof data?.error === 'string' ? data.error : null
  return {
    status,
    code: typeof data?.code === 'string' ? data.code : null,
    message,
    fields,
    retryAfterMs: typeof data?.retry_after_ms === 'number' ? data.retry_after_ms : null
  }
}
