import id from '~~/i18n/locales/id/student.json'
import en from '~~/i18n/locales/en/student.json'
import type { Translate } from '~~/app/lib/tutor/dart'

const bundles = { id, en } as const

function lookup(bundle: unknown, key: string): string {
  let node: unknown = bundle
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) throw new Error(`missing i18n key ${key}`)
    node = (node as Record<string, unknown>)[part]
  }
  if (typeof node !== 'string') throw new Error(`not a message ${key}`)
  return node
}

export function makeT(locale: keyof typeof bundles = 'en'): Translate {
  return (key, params = {}) =>
    lookup(bundles[locale], key).replace(/\{(\w+)\}/g, (_, name: string) => String(params[name]))
}
