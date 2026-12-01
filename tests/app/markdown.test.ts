import { describe, expect, it, vi } from 'vitest'
import { linkifyPlainText, renderChatMarkdown } from '~/lib/chat/markdown'

describe('chat markdown', () => {
  it('renders markdown with safe external links', () => {
    const html = renderChatMarkdown('**tebal** dan [tautan](https://binderlab.app)')
    expect(html).toContain('<strong>tebal</strong>')
    expect(html).toContain('href="https://binderlab.app"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('escapes raw html and drops javascript: links', () => {
    const html = renderChatMarkdown('<img src=x onerror=alert(1)> [x](javascript:alert(1))')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('href="javascript')
    expect(html).toContain('&lt;img')
  })

  it('linkifies bare urls and renders tables', () => {
    expect(renderChatMarkdown('lihat https://example.com')).toContain('<a href="https://example.com"')
    expect(renderChatMarkdown('| a | b |\n|---|---|\n| 1 | 2 |')).toContain('<th>a</th>')
  })

  it('splits plain user text into text and link segments', () => {
    expect(linkifyPlainText('buka https://x.dev ya')).toEqual([
      { text: 'buka ' },
      { text: 'https://x.dev', href: 'https://x.dev' },
      { text: ' ya' }
    ])
    expect(linkifyPlainText('tanpa tautan')).toEqual([{ text: 'tanpa tautan' }])
  })
})

describe('renderChatMarkdown without a DOM', () => {
  it('escapes instead of returning unsanitized HTML', async () => {
    vi.stubGlobal('window', undefined)
    try {
      const html = renderChatMarkdown('**x** <img src=x onerror=alert(1)>')
      expect(html).not.toContain('<img')
      expect(html).toContain('&lt;')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
