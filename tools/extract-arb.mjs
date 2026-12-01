import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export function arbKeys(keyList, arb) {
  const all = Object.keys(arb).filter(k => !k.startsWith('@'))
  const out = []
  for (const pattern of keyList) {
    const matches = pattern.endsWith('*') ? all.filter(k => k.startsWith(pattern.slice(0, -1))) : [pattern]
    for (const k of matches) {
      if (!(k in arb)) throw new Error(`missing ARB key ${k}`)
      if (!out.includes(k)) out.push(k)
    }
  }
  return out
}

export function extract(keyList, arb) {
  const out = {}
  for (const k of arbKeys(keyList, arb)) out[k] = String(arb[k])
  return out
}

export function readKeyList(file = resolve(root, 'tools/arb-keys.txt')) {
  return readFileSync(file, 'utf8').split('\n').map(l => l.trim()).filter(Boolean)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = process.argv[2] ?? resolve(root, '../binder-flutter/lib/l10n')
  const keys = readKeyList()
  for (const locale of ['id', 'en']) {
    const arb = JSON.parse(readFileSync(resolve(source, `app_${locale}.arb`), 'utf8'))
    const subset = extract(keys, arb)
    const vendored = resolve(root, `tests/golden/arb/app_${locale}.arb`)
    mkdirSync(dirname(vendored), { recursive: true })
    writeFileSync(vendored, JSON.stringify(subset, null, 2) + '\n')
    const localeFile = resolve(root, `i18n/locales/${locale}/student.json`)
    const current = JSON.parse(readFileSync(localeFile, 'utf8'))
    const student = current.student ?? {}
    const standalone = student.standalone
    const next = { student: { ...subset, ...(standalone ? { standalone } : {}) } }
    writeFileSync(localeFile, JSON.stringify(next, null, 2) + '\n')
  }
}
