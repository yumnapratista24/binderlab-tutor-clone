import DOMPurify from 'dompurify'
import MarkdownIt from 'markdown-it'

const md = new MarkdownIt({ html: false, linkify: true, breaks: false, typographer: false })

const defaultLinkOpen =
  md.renderer.rules.link_open ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]!
  token.attrSet('target', '_blank')
  token.attrSet('rel', 'noopener noreferrer')
  return defaultLinkOpen(tokens, idx, options, env, self)
}

let purifier: ReturnType<typeof DOMPurify> | null = null

function sanitize(html: string): string {
  if (typeof window === 'undefined') return md.utils.escapeHtml(html)
  if (!purifier) {
    purifier = DOMPurify(window)
    purifier.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A') {
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer')
      }
    })
  }
  return purifier.sanitize(html, { ADD_ATTR: ['target'] })
}

export function renderChatMarkdown(source: string): string {
  return sanitize(md.render(source))
}

export interface TextSegment {
  text: string
  href?: string
}

export function linkifyPlainText(text: string): TextSegment[] {
  const matches = md.linkify.match(text)
  if (!matches || matches.length === 0) return [{ text }]
  const out: TextSegment[] = []
  let last = 0
  for (const m of matches) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) })
    if (/^https?:|^mailto:/i.test(m.url)) out.push({ text: m.raw, href: m.url })
    else out.push({ text: m.raw })
    last = m.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}
