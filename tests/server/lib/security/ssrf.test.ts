import type { Mock } from 'vitest';
import { assertUrlIsSafe, isUrlSafe, SsrfValidationError } from '@/lib/security/ssrf';

// Control DNS resolution so tests are deterministic and offline.
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));
import { lookup } from 'node:dns/promises';
const mockLookup = lookup as Mock;

const resolvesTo = (...ips: string[]) =>
  mockLookup.mockResolvedValue(ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));

beforeEach(() => mockLookup.mockReset());

describe('assertUrlIsSafe — scheme & format', () => {
  it('rejects non-https schemes by default', async () => {
    await expect(assertUrlIsSafe('http://8.8.8.8')).rejects.toBeInstanceOf(SsrfValidationError);
  });
  it('rejects malformed URLs', async () => {
    await expect(assertUrlIsSafe('not a url')).rejects.toBeInstanceOf(SsrfValidationError);
  });
  it('rejects embedded credentials', async () => {
    await expect(assertUrlIsSafe('https://user:pass@8.8.8.8')).rejects.toBeInstanceOf(SsrfValidationError);
  });
  it('honors a custom allowedProtocols list', async () => {
    resolvesTo('8.8.8.8');
    await expect(isUrlSafe('http://example.com', { allowedProtocols: ['http:', 'https:'] })).resolves.toBe(true);
  });
});

describe('assertUrlIsSafe — literal IPs (no DNS)', () => {
  const blocked = [
    'https://127.0.0.1', // loopback
    'https://169.254.169.254/latest/meta-data/', // cloud metadata
    'https://10.0.0.5', // private
    'https://172.16.0.1', // private
    'https://192.168.1.1', // private
    'https://100.64.0.1', // CGNAT
    'https://0.0.0.0', // this-network
    'https://[::1]', // IPv6 loopback
    'https://[fc00::1]', // IPv6 ULA
    'https://[fe80::1]', // IPv6 link-local
    'https://[::ffff:127.0.0.1]', // IPv4-mapped loopback
    'https://[::ffff:169.254.169.254]', // IPv4-mapped metadata
  ];
  it.each(blocked)('blocks %s', async (url) => {
    await expect(isUrlSafe(url)).resolves.toBe(false);
    expect(mockLookup).not.toHaveBeenCalled(); // literal IP → no resolution
  });

  const allowed = ['https://1.1.1.1', 'https://8.8.8.8', 'https://[2606:4700:4700::1111]'];
  it.each(allowed)('allows public %s', async (url) => {
    await expect(isUrlSafe(url)).resolves.toBe(true);
  });
});

describe('assertUrlIsSafe — hostname resolution', () => {
  it('allows a host that resolves to a public IP', async () => {
    resolvesTo('93.184.216.34');
    await expect(isUrlSafe('https://example.com')).resolves.toBe(true);
  });
  it('blocks a host that resolves to a private IP (DNS rebinding shape)', async () => {
    resolvesTo('10.1.2.3');
    await expect(isUrlSafe('https://internal.attacker.test')).resolves.toBe(false);
  });
  it('blocks if ANY resolved address is internal', async () => {
    resolvesTo('8.8.8.8', '127.0.0.1');
    await expect(isUrlSafe('https://mixed.attacker.test')).resolves.toBe(false);
  });
  it('blocks when the host does not resolve', async () => {
    mockLookup.mockResolvedValue([]);
    await expect(isUrlSafe('https://nonexistent.attacker.test')).resolves.toBe(false);
  });
});
