export interface RateLimitResult {
  ok: boolean
  retryAfterMs: number
}

export interface RateLimiter {
  hit(key: string, limit: number, windowMs: number): RateLimitResult
  size(): number
  reset(): void
}

export function createRateLimiter(now: () => number = Date.now, maxKeysPerBucket = 20_000): RateLimiter {
  const buckets = new Map<string, Map<string, number[]>>()

  function bucketFor(key: string, windowMs: number): Map<string, number[]> {
    const colon = key.indexOf(':')
    const id = `${colon === -1 ? key : key.slice(0, colon)}|${windowMs}`
    let bucket = buckets.get(id)
    if (!bucket) {
      bucket = new Map()
      buckets.set(id, bucket)
    }
    return bucket
  }

  function evict(bucket: Map<string, number[]>, since: number) {
    for (const [key, stamps] of bucket) {
      if (stamps[stamps.length - 1]! > since && bucket.size < maxKeysPerBucket) break
      bucket.delete(key)
    }
  }

  return {
    hit(key, limit, windowMs) {
      const at = now()
      const since = at - windowMs
      const bucket = bucketFor(key, windowMs)
      const current = bucket.get(key)
      const stamps = current ? current.filter((t) => t > since) : []
      if (stamps.length >= limit) {
        bucket.set(key, stamps)
        return { ok: false, retryAfterMs: Math.max(1, stamps[0]! + windowMs - at) }
      }
      stamps.push(at)
      bucket.delete(key)
      evict(bucket, since)
      bucket.set(key, stamps)
      return { ok: true, retryAfterMs: 0 }
    },
    size() {
      let total = 0
      for (const bucket of buckets.values()) total += bucket.size
      return total
    },
    reset() {
      buckets.clear()
    }
  }
}

export const rateLimiter: RateLimiter = createRateLimiter()

export function rateLimitAll(
  checks: Array<{ key: string; limit: number; windowMs: number }>,
  limiter: RateLimiter = rateLimiter
): RateLimitResult {
  let worst: RateLimitResult = { ok: true, retryAfterMs: 0 }
  for (const check of checks) {
    const result = limiter.hit(check.key, check.limit, check.windowMs)
    if (!result.ok && result.retryAfterMs >= worst.retryAfterMs) worst = result
  }
  return worst
}
