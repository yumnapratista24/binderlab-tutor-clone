import { describe, expect, it } from 'vitest'
import { resolveCredential } from '~~/app/lib/tutor/credential'

describe('resolveCredential', () => {
  it('a /t/ route uses the link token even when signed in', () => {
    expect(resolveCredential({ routePath: '/t/abc.def', routeParams: { token: 'abc.def' }, session: { access_token: 'jwt' } })).toEqual({
      kind: 'token',
      value: 'abc.def'
    })
  })

  it('any other route uses the session JWT', () => {
    expect(resolveCredential({ routePath: '/c/c1', routeParams: { cid: 'c1' }, session: { access_token: 'jwt' } })).toEqual({
      kind: 'jwt',
      value: 'jwt'
    })
  })

  it('no session (or no token param) → null', () => {
    expect(resolveCredential({ routePath: '/c/c1', routeParams: {}, session: null })).toBeNull()
    expect(resolveCredential({ routePath: '/t/', routeParams: {}, session: { access_token: 'jwt' } })).toBeNull()
  })
})
