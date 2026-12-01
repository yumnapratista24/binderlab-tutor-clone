/**
 * Outbound HTTP with the SSRF address check pinned into the connection.
 *
 * `assertUrlIsSafe` (ssrf.ts) resolves a hostname and checks the addresses,
 * but a request made afterwards resolves the name again. A hostile DNS server
 * with a short TTL can answer "public" to the check and "127.0.0.1" /
 * "169.254.169.254" to the connection (DNS rebinding). This module closes that
 * gap by doing the check inside the socket's own lookup, so the address that
 * is checked is the address that is dialled:
 *
 *   - `pinnedLookup`: a drop-in for `dns.lookup`. It resolves, rejects the
 *     connection if ANY resolved address is blocked, and hands the checked
 *     addresses to the socket. Pass it as the `lookup` option to `ws`,
 *     `net.connect`, `tls.connect` or `http(s).request`.
 *   - `pinnedFetch`: a `fetch` whose every connection (including each redirect
 *     hop) goes through `pinnedLookup`. Literal-IP hosts never reach a lookup,
 *     so the connector checks those directly.
 *
 * TLS still verifies the certificate against the hostname (SNI is unchanged),
 * because only the resolution step is replaced.
 *
 * `pinnedFetch` uses undici's own `fetch` and `Agent` (one package version)
 * rather than Node's global fetch with an undici dispatcher, so it does not
 * depend on which undici version the Node runtime bundles.
 *
 * Tests: jest.setup.after.js maps `pinnedFetch` to `globalThis.fetch` so suites
 * that stub global fetch keep working; this module's own test unmocks it.
 */
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import { isIP } from 'node:net';
import { Agent, buildConnector, fetch as undiciFetch } from 'undici';

import { isBlockedAddress, SsrfValidationError } from './ssrf';

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

export type LookupFunction = (
  hostname: string,
  options: LookupOptions | number | LookupCallback,
  callback?: LookupCallback,
) => void;

/** Resolver seam for tests: returns every address for `hostname`. */
export type ResolveAll = (hostname: string, family: number | undefined) => Promise<LookupAddress[]>;

const resolveWithDns: ResolveAll = (hostname, family) =>
  new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true, family: family ?? 0 }, (err, addresses) => {
      if (err) reject(err);
      else resolve(addresses);
    });
  });

/**
 * Build a `dns.lookup`-compatible function that refuses blocked addresses.
 * `isBlocked` is injectable only so tests can exercise the pinning against a
 * local server; production code uses the default.
 */
export function createPinnedLookup(
  resolveAll: ResolveAll = resolveWithDns,
  isBlocked: (address: string) => boolean = isBlockedAddress,
): LookupFunction {
  return (hostname, options, callback) => {
    let cb = callback;
    let opts: LookupOptions = {};
    if (typeof options === 'function') cb = options;
    else if (typeof options === 'number') opts = { family: options };
    else if (options) opts = options;
    if (!cb) throw new TypeError('lookup callback is required');
    const done = cb;

    const family = typeof opts.family === 'number' ? opts.family : undefined;
    resolveAll(hostname, family).then(
      (addresses) => {
        if (addresses.length === 0) {
          done(new SsrfValidationError(`Host "${hostname}" did not resolve to any address`), []);
          return;
        }
        // Same rule as assertUrlIsSafe: one blocked answer refuses the host,
        // so a mixed public/private record set cannot be raced.
        if (addresses.some((a) => isBlocked(a.address))) {
          done(new SsrfValidationError('URL resolves to a private or reserved address'), []);
          return;
        }
        if (opts.all) done(null, addresses);
        else done(null, addresses[0]!.address, addresses[0]!.family);
      },
      () => done(new SsrfValidationError(`Unable to resolve host "${hostname}"`), []),
    );
  };
}

export const pinnedLookup: LookupFunction = createPinnedLookup();

type Connector = ReturnType<typeof buildConnector>;

function createPinnedConnector(
  lookup: LookupFunction,
  isBlocked: (address: string) => boolean,
): Connector {
  const connect = buildConnector({ lookup: lookup as never });
  return (options, callback) => {
    const host = options.hostname.replace(/^\[|\]$/g, '');
    // net.connect skips `lookup` for a literal IP, so check it here.
    if (isIP(host.split('%')[0]!) && isBlocked(host)) {
      callback(new SsrfValidationError('URL resolves to a private or reserved address'), null);
      return;
    }
    return connect(options, callback);
  };
}

/** Build a pinned fetch. Parameters exist for tests; use `pinnedFetch`. */
export function createPinnedFetch(
  resolveAll: ResolveAll = resolveWithDns,
  isBlocked: (address: string) => boolean = isBlockedAddress,
): typeof fetch {
  const dispatcher = new Agent({
    connect: createPinnedConnector(createPinnedLookup(resolveAll, isBlocked), isBlocked),
  });
  // undici's Request/Response are the WHATWG types at runtime; the casts only
  // bridge undici's own .d.ts to the DOM lib types callers compile against.
  return ((input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    undiciFetch(input as never, { ...(init as object), dispatcher } as never)) as unknown as typeof fetch;
}

export const pinnedFetch: typeof fetch = createPinnedFetch();
