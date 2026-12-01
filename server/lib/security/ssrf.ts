/**
 * SSRF guard: validate that a user-supplied URL is safe to fetch server-side.
 *
 * Posture is a DENY-LIST (per product decision): any public host is allowed,
 * but the URL scheme is restricted and the resolved IP(s) must not fall in a
 * private, loopback, link-local, or otherwise-reserved range (notably the
 * cloud metadata address 169.254.169.254).
 *
 * NOTE on DNS rebinding: this function resolves the hostname and checks the
 * result, but a connection made afterwards resolves again, so a low-TTL
 * attacker-controlled record could answer with a public IP here and a private
 * IP at connect time. Outbound requests therefore go through
 * `pinned-fetch.ts` (`pinnedFetch`, `pinnedLookup`), which runs the same
 * address check inside the socket's own DNS lookup: the IP that is checked is
 * the IP that is dialled, on every connection and every redirect hop. TLS SNI
 * and certificate checks still use the hostname. This function stays as the
 * early, friendly check that runs before a request is attempted.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export class SsrfValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfValidationError';
  }
}

function ipv4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

// IPv4 ranges that must never be reachable from a user-supplied URL.
const BLOCKED_V4_CIDRS: [string, number][] = [
  ['0.0.0.0', 8], // "this" network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (incl. 169.254.169.254 metadata)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1
  ['192.88.99.0', 24], // 6to4 relay anycast
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24], // TEST-NET-3
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved (incl. 255.255.255.255 broadcast)
];

function isBlockedV4(ip: string): boolean {
  const addr = ipv4ToInt(ip);
  return BLOCKED_V4_CIDRS.some(([net, bits]) => {
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (addr & mask) === (ipv4ToInt(net) & mask);
  });
}

// BigInt(...) constructors (not `123n` literals) so this compiles under a
// pre-ES2020 tsconfig target while still using native bigint at runtime.
const B0 = BigInt(0);
const B1 = BigInt(1);
const B16 = BigInt(16);
const B32 = BigInt(32);
const B128 = BigInt(128);
const V6_FULL_MASK = (B1 << B128) - B1;
const V4_LOW_MASK = (B1 << B32) - B1;

function ipv6ToBigInt(ip: string): bigint {
  let s = ip;
  const zone = s.indexOf('%'); // strip scope id (e.g. fe80::1%eth0)
  if (zone >= 0) s = s.slice(0, zone);

  // Expand a trailing embedded IPv4 (e.g. ::ffff:1.2.3.4) into two hex groups.
  const v4 = s.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]!);
    s = s.slice(0, v4.index) + ((n >>> 16) & 0xffff).toString(16) + ':' + (n & 0xffff).toString(16);
  }

  const halves = s.split('::');
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - (head.length + tail.length);
  const groups = [...head, ...Array(Math.max(missing, 0)).fill('0'), ...tail];

  let result = B0;
  for (const g of groups) {
    result = (result << B16) + BigInt(parseInt(g || '0', 16));
  }
  return result & V6_FULL_MASK;
}

const BLOCKED_V6_CIDRS: [bigint, number][] = [
  [ipv6ToBigInt('::1'), 128], // loopback
  [ipv6ToBigInt('::'), 128], // unspecified
  [ipv6ToBigInt('fc00::'), 7], // unique local
  [ipv6ToBigInt('fe80::'), 10], // link-local
  [ipv6ToBigInt('ff00::'), 8], // multicast
  [ipv6ToBigInt('2001:db8::'), 32], // documentation
  [ipv6ToBigInt('64:ff9b::'), 96], // NAT64 well-known prefix
];

const V4_MAPPED_PREFIX = ipv6ToBigInt('::ffff:0:0'); // ::ffff:0:0/96

function isBlockedV6(ip: string): boolean {
  const addr = ipv6ToBigInt(ip);

  // IPv4-mapped (::ffff:a.b.c.d) — decide based on the embedded IPv4 address.
  const mask96 = V6_FULL_MASK ^ V4_LOW_MASK;
  if ((addr & mask96) === V4_MAPPED_PREFIX) {
    const v4 = Number(addr & V4_LOW_MASK);
    const dotted = [(v4 >>> 24) & 255, (v4 >>> 16) & 255, (v4 >>> 8) & 255, v4 & 255].join('.');
    return isBlockedV4(dotted);
  }

  return BLOCKED_V6_CIDRS.some(([net, bits]) => {
    const mask = bits === 0 ? B0 : V6_FULL_MASK ^ ((B1 << BigInt(128 - bits)) - B1);
    return (addr & mask) === (net & mask);
  });
}

export interface UrlSafetyOptions {
  /** Allowed URL schemes. Defaults to https only. */
  allowedProtocols?: string[];
}

/**
 * Throw SsrfValidationError if `rawUrl` is malformed, uses a disallowed scheme,
 * carries embedded credentials, or resolves to a blocked (internal) address.
 */
export async function assertUrlIsSafe(rawUrl: string, options: UrlSafetyOptions = {}): Promise<void> {
  const allowedProtocols = options.allowedProtocols ?? ['https:'];

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfValidationError('Invalid URL');
  }

  if (!allowedProtocols.includes(url.protocol)) {
    throw new SsrfValidationError(
      `URL scheme "${url.protocol}" is not allowed (expected ${allowedProtocols.join(', ')})`,
    );
  }
  if (url.username || url.password) {
    throw new SsrfValidationError('URL must not contain embedded credentials');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, ''); // unwrap [::1] form

  let addresses: string[];
  if (isIP(hostname)) {
    addresses = [hostname];
  } else {
    let resolved;
    try {
      resolved = await lookup(hostname, { all: true });
    } catch {
      throw new SsrfValidationError(`Unable to resolve host "${hostname}"`);
    }
    if (resolved.length === 0) {
      throw new SsrfValidationError(`Host "${hostname}" did not resolve to any address`);
    }
    addresses = resolved.map((r) => r.address);
  }

  for (const address of addresses) {
    if (isBlockedAddress(address)) {
      throw new SsrfValidationError('URL resolves to a private or reserved address');
    }
  }
}

/**
 * True when a literal IP address (v4 or v6, optional zone id) is in a blocked
 * range. Non-IP input returns true so a caller can never mistake garbage for a
 * safe address.
 */
export function isBlockedAddress(address: string): boolean {
  const bare = address.replace(/^\[|\]$/g, '');
  const family = isIP(bare.split('%')[0]!);
  if (family === 4) return isBlockedV4(bare);
  if (family === 6) return isBlockedV6(bare);
  return true;
}

/** Boolean convenience wrapper around {@link assertUrlIsSafe}. */
export async function isUrlSafe(rawUrl: string, options?: UrlSafetyOptions): Promise<boolean> {
  try {
    await assertUrlIsSafe(rawUrl, options);
    return true;
  } catch {
    return false;
  }
}
