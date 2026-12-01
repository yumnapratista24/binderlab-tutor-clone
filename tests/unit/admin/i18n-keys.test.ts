import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(__dirname, '../../..')

function flatten(obj: unknown, prefix = '', out = new Set<string>()): Set<string> {
  if (typeof obj === 'object' && obj !== null) {
    for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? `${prefix}.${k}` : k, out)
  } else out.add(prefix)
  return out
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

const load = (locale: string, ns: string) => JSON.parse(readFileSync(join(root, `i18n/locales/${locale}/${ns}.json`), 'utf8'))

describe('auth/admin i18n', () => {
  const keys = (locale: string) => new Set([...flatten(load(locale, 'auth')), ...flatten(load(locale, 'admin')), ...flatten(load(locale, 'student'))])

  it('id and en have identical key sets', () => {
    for (const ns of ['auth', 'admin']) {
      expect([...flatten(load('en', ns))].sort()).toEqual([...flatten(load('id', ns))].sort())
    }
  })

  it('every literal auth./admin. key used by pages, components and libs exists', () => {
    const dirs = ['app/pages', 'app/components', 'app/layouts', 'app/lib/admin', 'app/lib/auth', 'app/composables']
    const used = new Set<string>()
    for (const d of dirs) {
      for (const f of files(join(root, d))) {
        const src = readFileSync(f, 'utf8')
        for (const m of src.matchAll(/['"`]((?:auth|admin)\.[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*)['"`]/g)) used.add(m[1]!)
      }
    }
    for (const kind of ['invalidCredentials', 'emailNotConfirmed', 'emailTaken', 'linkExpired', 'weakPassword', 'generic']) used.add(`auth.errors.${kind}`)
    for (const tab of ['transcript', 'status', 'events', 'calls']) used.add(`admin.tabs.${tab}`)
    const have = keys('id')
    expect([...used].filter(k => !have.has(k))).toEqual([])
    expect(used.size).toBeGreaterThan(100)
  })
})
