export interface ThinkingSplit {
  reasoning: string
  answer: string
  thinking: boolean
}

export function splitThinking(c: string): ThinkingSplit {
  const open = '<think>'
  const close = '</think>'
  const openIdx = c.indexOf(open)
  if (openIdx === -1) return { reasoning: '', answer: c, thinking: false }

  const before = c.substring(0, openIdx)
  const afterOpen = c.substring(openIdx + open.length)
  const closeIdx = afterOpen.indexOf(close)
  if (closeIdx === -1) {
    return { reasoning: afterOpen.trim(), answer: before.replace(/^\s+/, ''), thinking: true }
  }
  const reasoning = afterOpen.substring(0, closeIdx).trim()
  const afterClose = afterOpen.substring(closeIdx + close.length)
  return { reasoning, answer: (before + afterClose).replace(/^\s+/, ''), thinking: false }
}
