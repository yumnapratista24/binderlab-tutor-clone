import { setResponseHeader } from 'h3'
import {
  HSTS_VALUE,
  addScriptNonce,
  contentSecurityPolicy,
  createNonce,
  originOf
} from '@/lib/http/securityHeaders'

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event) => {
    if (process.env.NODE_ENV === 'production') setResponseHeader(event, 'Strict-Transport-Security', HSTS_VALUE)
  })
  nitroApp.hooks.hook('render:html', (html, { event }) => {
    if (import.meta.dev) return
    const nonce = createNonce()
    for (const key of ['head', 'bodyPrepend', 'body', 'bodyAppend'] as const) {
      html[key] = addScriptNonce(html[key], nonce)
    }
    const supabase = originOf(useRuntimeConfig(event).public.supabaseUrl as string)
    setResponseHeader(event, 'Content-Security-Policy', contentSecurityPolicy(nonce, [supabase]))
    setResponseHeader(event, 'X-Frame-Options', 'DENY')
  })
})
