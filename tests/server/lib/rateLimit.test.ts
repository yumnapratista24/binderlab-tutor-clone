import { describe, expect, it } from 'vitest'
import type { H3Event } from 'h3'
import { createRateLimiter } from '@/lib/rate-limit'
import { clientIp, rateLimitIpKey } from '@/lib/http/clientIp'

describe('createRateLimiter', () => {
  it('limits per key within the window and recovers', () => {
    let t = 0
    const limiter = createRateLimiter(() => t)
    expect(limiter.hit('a:1', 2, 1000).ok).toBe(true)
    expect(limiter.hit('a:1', 2, 1000).ok).toBe(true)
    const blocked = limiter.hit('a:1', 2, 1000)
    expect(blocked).toEqual({ ok: false, retryAfterMs: 1000 })
    t = 1001
    expect(limiter.hit('a:1', 2, 1000).ok).toBe(true)
  })

  it('evicts keys as soon as their own window has passed', () => {
    let t = 0
    const limiter = createRateLimiter(() => t)
    for (let i = 0; i < 1000; i++) limiter.hit(`ip:${i}`, 5, 60_000)
    limiter.hit('turn-day:x', 5, 86_400_000)
    expect(limiter.size()).toBe(1001)
    t = 60_001
    limiter.hit('ip:new', 5, 60_000)
    expect(limiter.size()).toBe(2)
  })

  it('caps each bucket and keeps other buckets untouched under a flood', () => {
    let t = 0
    const limiter = createRateLimiter(() => t, 100)
    limiter.hit('turn-day:victim', 1, 86_400_000)
    for (let i = 0; i < 10_000; i++) {
      t += 1
      limiter.hit(`token-ip:${i}`, 5, 60_000)
    }
    expect(limiter.size()).toBe(101)
    expect(limiter.hit('turn-day:victim', 1, 86_400_000).ok).toBe(false)
  })
})

function fakeEvent(peer: string, xff?: string): H3Event {
  return {
    node: { req: { socket: { remoteAddress: peer }, headers: xff ? { 'x-forwarded-for': xff } : {} } }
  } as unknown as H3Event
}

describe('clientIp', () => {
  it('ignores X-Forwarded-For when no proxy is trusted', () => {
    expect(clientIp(fakeEvent('10.0.0.1', '1.1.1.1'), 0)).toBe('10.0.0.1')
  })

  it('takes the hop appended by the trusted proxy, not the client-controlled leftmost', () => {
    expect(clientIp(fakeEvent('10.0.0.1', '6.6.6.6, 203.0.113.9'), 1)).toBe('203.0.113.9')
    expect(clientIp(fakeEvent('10.0.0.1', '6.6.6.6, 203.0.113.9, 10.0.0.2'), 2)).toBe('203.0.113.9')
    expect(clientIp(fakeEvent('10.0.0.1', '203.0.113.9'), 2)).toBe('203.0.113.9')
    expect(clientIp(fakeEvent('10.0.0.1'), 1)).toBe('10.0.0.1')
  })

  it('keys IPv6 by /64 and normalizes mapped IPv4 and ports', () => {
    expect(rateLimitIpKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64')
    expect(rateLimitIpKey('2001:DB8:1:2:bbbb:cccc:dddd:eeee')).toBe('2001:db8:1:2::/64')
    expect(rateLimitIpKey('::ffff:192.0.2.1')).toBe('192.0.2.1')
    expect(rateLimitIpKey('192.0.2.1:4433')).toBe('192.0.2.1')
    expect(rateLimitIpKey('[2001:db8::1]:443')).toBe('2001:db8:0:0::/64')
    expect(rateLimitIpKey('not-an-ip')).toBe('invalid')
    expect(rateLimitIpKey(undefined)).toBe('unknown')
  })
})
