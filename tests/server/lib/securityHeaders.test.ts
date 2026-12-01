import { describe, expect, it } from 'vitest'
import { addScriptNonce, contentSecurityPolicy, originOf } from '@/lib/http/securityHeaders'

describe('security headers', () => {
  it('builds a nonce CSP without unsafe-eval, with framing denied and Supabase in connect-src', () => {
    const csp = contentSecurityPolicy('abc', [originOf('https://proj.supabase.co/'), null])
    expect(csp).toContain("script-src 'self' 'nonce-abc'")
    expect(csp).toContain("connect-src 'self' https://proj.supabase.co")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).not.toContain('unsafe-eval')
  })

  it('nonces every script tag of the SPA shell exactly once', () => {
    const shell = [
      '<script>window.__NUXT__={};window.__NUXT__.config={public:{}}</script>',
      '<script type="module" src="/_nuxt/entry.js" crossorigin></script>',
      '<script nonce="keep">x</script><noscript>no</noscript><link rel="modulepreload" href="/_nuxt/a.js">'
    ]
    const out = addScriptNonce(shell, 'n1')
    expect(out[0]).toBe('<script nonce="n1">window.__NUXT__={};window.__NUXT__.config={public:{}}</script>')
    expect(out[1]).toBe('<script nonce="n1" type="module" src="/_nuxt/entry.js" crossorigin></script>')
    expect(out[2]).toBe('<script nonce="keep">x</script><noscript>no</noscript><link rel="modulepreload" href="/_nuxt/a.js">')
  })

  it('ignores non-http origins', () => {
    expect(originOf('javascript:alert(1)')).toBeNull()
    expect(originOf('')).toBeNull()
  })
})
