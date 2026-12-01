import { isIP } from 'node:net'
import { getHeader, type H3Event } from 'h3'
import { env } from '@/lib/env'

function stripPort(raw: string): string {
  const value = raw.trim()
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value)
  if (bracketed) return bracketed[1]!
  const v4WithPort = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(value)
  if (v4WithPort) return v4WithPort[1]!
  return value
}

function expandV6(ip: string): string[] {
  const [head = '', tail] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const fill = tail === undefined ? [] : Array(8 - left.length - right.length).fill('0')
  return [...left, ...fill, ...right]
}

export function rateLimitIpKey(raw: string | undefined | null): string {
  if (!raw) return 'unknown'
  let ip = stripPort(raw).toLowerCase()
  if (ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4) ip = ip.slice(7)
  const zone = ip.indexOf('%')
  if (zone !== -1) ip = ip.slice(0, zone)
  const version = isIP(ip)
  if (version === 4) return ip
  if (version !== 6) return 'invalid'
  return `${expandV6(ip).slice(0, 4).map((h) => (parseInt(h, 16) || 0).toString(16)).join(':')}::/64`
}

export function clientIp(event: H3Event, hops: number = env().trustProxyHops): string {
  const peer = event.node.req.socket?.remoteAddress
  if (hops <= 0) return rateLimitIpKey(peer)
  const chain = (getHeader(event, 'x-forwarded-for') ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  if (chain.length === 0) return rateLimitIpKey(peer)
  return rateLimitIpKey(chain[Math.max(0, chain.length - hops)])
}
