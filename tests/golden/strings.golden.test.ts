import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extract, readKeyList } from '~~/tools/extract-arb.mjs'

const root = resolve(__dirname, '../..')
const live = resolve(root, '../binder-flutter/lib/l10n')
const readJson = (p: string) => JSON.parse(readFileSync(resolve(root, p), 'utf8'))

describe.each(['id', 'en'] as const)('student strings (%s)', (locale) => {
  const vendored: Record<string, string> = readJson(`tests/golden/arb/app_${locale}.arb`)
  const bundle = readJson(`i18n/locales/${locale}/student.json`).student

  it('every ARB-derived string is byte-identical to the vendored ARB', () => {
    const { standalone: _standalone, ...fromArb } = bundle
    expect(fromArb).toEqual(vendored)
    for (const [key, value] of Object.entries(vendored)) expect(bundle[key]).toBe(value)
  })

  it('the vendored ARB is exactly the key list extracted from the ARB file', () => {
    expect(Object.keys(extract(readKeyList(), vendored))).toEqual(Object.keys(vendored))
  })

  it.runIf(existsSync(resolve(live, `app_${locale}.arb`)))('matches the live binder-flutter ARB', () => {
    const arb = JSON.parse(readFileSync(resolve(live, `app_${locale}.arb`), 'utf8'))
    expect(extract(readKeyList(), arb)).toEqual(vendored)
  })

  it('auth strings reused from the ARB are byte-identical', () => {
    const auth = readJson(`i18n/locales/${locale}/auth.json`).auth
    expect(auth.errors.generic).toBe(vendored.authErrorGeneric)
    expect(auth.loading).toBe(vendored.chatLoadingEllipsis)
  })

  it('has the same standalone keys in both locales', () => {
    const other = readJson(`i18n/locales/${locale === 'id' ? 'en' : 'id'}/student.json`).student.standalone
    const keys = (o: Record<string, unknown>, p = ''): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`]))
    expect(keys(bundle.standalone).sort()).toEqual(keys(other).sort())
  })
})
