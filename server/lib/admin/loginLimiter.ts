interface Entry {
  attempts: number[]
  failures: number
  lockedUntil: number
  touchedAt: number
}

export interface LimiterVerdict {
  allowed: boolean
  retryAfterMs: number
}

export function createLoginLimiter(options: {
  windowMs?: number
  maxAttempts?: number
  lockoutAfterFailures?: number
  lockoutMs?: number
  accountFailureLimit?: number
  globalFailureLimit?: number
  failureWindowMs?: number
  maxEntries?: number
  now?: () => number
} = {}) {
  const windowMs = options.windowMs ?? 60_000
  const maxAttempts = options.maxAttempts ?? 5
  const lockoutAfterFailures = options.lockoutAfterFailures ?? 10
  const lockoutMs = options.lockoutMs ?? 15 * 60_000
  const accountFailureLimit = options.accountFailureLimit ?? 20
  const globalFailureLimit = options.globalFailureLimit ?? 50
  const failureWindowMs = options.failureWindowMs ?? 15 * 60_000
  const maxEntries = options.maxEntries ?? 10_000
  const now = options.now ?? Date.now
  const entries = new Map<string, Entry>()
  const accountFailures = new Map<string, number[]>()
  const globalFailures: number[] = []
  const knownIps = new Map<string, number>()

  function evict(t: number) {
    for (const [key, entry] of entries) {
      const idle = entry.lockedUntil <= t && t - entry.touchedAt >= lockoutMs
      if (!idle && entries.size < maxEntries) break
      entries.delete(key)
    }
  }

  function recent(stamps: number[], t: number): number[] {
    while (stamps.length > 0 && t - stamps[0]! >= failureWindowMs) stamps.shift()
    return stamps
  }

  function touch(key: string, t: number): Entry {
    const entry = entries.get(key) ?? { attempts: [], failures: 0, lockedUntil: 0, touchedAt: t }
    entry.touchedAt = t
    entries.delete(key)
    evict(t)
    entries.set(key, entry)
    return entry
  }

  function sharedLock(account: string | undefined, t: number): number {
    const own = account ? recent(accountFailures.get(account) ?? [], t) : []
    let wait = 0
    if (own.length >= accountFailureLimit) wait = own[own.length - accountFailureLimit]! + failureWindowMs - t
    const all = recent(globalFailures, t)
    if (all.length >= globalFailureLimit) {
      wait = Math.max(wait, all[all.length - globalFailureLimit]! + failureWindowMs - t)
    }
    return wait
  }

  return {
    check(ip: string, account?: string): LimiterVerdict {
      const t = now()
      const existing = entries.get(ip)
      if (existing && existing.lockedUntil > t) return { allowed: false, retryAfterMs: existing.lockedUntil - t }
      const known = (knownIps.get(ip) ?? 0) > t
      const shared = known ? 0 : sharedLock(account, t)
      if (shared > 0) return { allowed: false, retryAfterMs: shared }
      const entry = touch(ip, t)
      entry.attempts = entry.attempts.filter((a) => t - a < windowMs)
      if (entry.attempts.length >= maxAttempts) {
        return { allowed: false, retryAfterMs: entry.attempts[0]! + windowMs - t }
      }
      entry.attempts.push(t)
      return { allowed: true, retryAfterMs: 0 }
    },
    recordFailure(ip: string, account?: string) {
      const t = now()
      const entry = touch(ip, t)
      entry.failures += 1
      if (entry.failures >= lockoutAfterFailures) {
        entry.lockedUntil = t + lockoutMs
        entry.failures = 0
      }
      globalFailures.push(t)
      if (globalFailures.length > globalFailureLimit) globalFailures.shift()
      if (account) {
        const stamps = recent(accountFailures.get(account) ?? [], t)
        stamps.push(t)
        if (stamps.length > accountFailureLimit) stamps.shift()
        accountFailures.delete(account)
        accountFailures.set(account, stamps)
        if (accountFailures.size > maxEntries) accountFailures.delete(accountFailures.keys().next().value!)
      }
    },
    recordSuccess(ip: string, account?: string) {
      entries.delete(ip)
      if (account) accountFailures.delete(account)
      knownIps.delete(ip)
      knownIps.set(ip, now() + 30 * 24 * 60 * 60_000)
      if (knownIps.size > 100) knownIps.delete(knownIps.keys().next().value!)
    },
    reset() {
      entries.clear()
      accountFailures.clear()
      globalFailures.length = 0
      knownIps.clear()
    }
  }
}

export type LoginLimiter = ReturnType<typeof createLoginLimiter>
