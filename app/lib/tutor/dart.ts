export type Json = Record<string, unknown>

export function pick(j: Json, keys: readonly string[]): unknown {
  for (const k of keys) {
    const v = j[k]
    if (v !== null && v !== undefined) return v
  }
  return null
}

export function isMap(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function asMap(v: unknown): Json | null {
  return isMap(v) ? v : null
}

export function asList(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

export function maps(v: unknown): Json[] {
  return asList(v).filter(isMap)
}

export function dartToString(v: unknown): string {
  if (typeof v === 'string') return v
  if (Array.isArray(v)) return `[${v.map(dartToString).join(', ')}]`
  if (isMap(v)) return `{${Object.entries(v).map(([k, x]) => `${k}: ${dartToString(x)}`).join(', ')}}`
  return String(v)
}

export function str(v: unknown): string | null {
  return v === null || v === undefined ? null : dartToString(v)
}

const intPattern = /^\s*[+-]?\d+\s*$/
const hexPattern = /^\s*([+-]?)0x([0-9a-f]+)\s*$/i
const numPattern = /^\s*[+-]?(\d+\.?\d*([eE][+-]?\d+)?|\.\d+([eE][+-]?\d+)?|Infinity|NaN)\s*$/

export function intTryParse(s: string): number | null {
  if (intPattern.test(s)) return Number.parseInt(s.trim(), 10)
  const hex = hexPattern.exec(s)
  if (hex) {
    const n = Number.parseInt(hex[2]!, 16)
    return hex[1] === '-' ? -n : n
  }
  return null
}

export function numTryParse(s: string): number | null {
  const asInt = intTryParse(s)
  if (asInt !== null) return asInt
  if (numPattern.test(s)) return Number(s.trim())
  return null
}

export function toInt(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : null
  if (typeof v === 'string') return intTryParse(v)
  return null
}

export function toNum(v: unknown): number | null {
  if (typeof v === 'number') return v
  if (typeof v === 'string') return numTryParse(v)
  return null
}

export function tryParseDate(v: unknown): Date | null {
  const s = v === null || v === undefined ? '' : dartToString(v)
  if (s.trim() === '') return null
  const t = Date.parse(s)
  return Number.isNaN(t) ? null : new Date(t)
}

export function nonBlank(raw: string | null | undefined): string | null {
  const s = raw?.trim()
  return s === undefined || s === '' ? null : s
}

export type Translate = (key: string, params?: Record<string, unknown>) => string
