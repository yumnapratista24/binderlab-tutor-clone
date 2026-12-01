import { snakeCase } from 'lodash-es'

export function toSnakeCase(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toSnakeCase)
  if (value !== null && typeof value === 'object' && !(value instanceof Date) && !isDecimal(value)) {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value)) {
      out[snakeCase(key)] = toSnakeCase((value as Record<string, unknown>)[key])
    }
    return out
  }
  if (isDecimal(value)) return Number(String(value))
  return value
}

function isDecimal(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    typeof (value as { toFixed?: unknown }).toFixed === 'function' &&
    typeof (value as { isZero?: unknown }).isZero === 'function'
  )
}
