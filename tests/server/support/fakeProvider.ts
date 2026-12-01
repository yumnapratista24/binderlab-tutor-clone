import type { ChatParams, ChatResult, LlmProvider, StreamDelta } from '@/services/ai/types'

export class FakeLlmProvider implements LlmProvider {
  chatQueue: string[] = []
  replyQueue: string[][] = []
  chatCalls: ChatParams[] = []
  streamCalls: ChatParams[] = []
  replyDelayMs = 0

  queueJudge(verdict: 'pass' | 'fail', missing: string[] = [], confidence = 0.9): this {
    this.chatQueue.push(JSON.stringify({ verdict, missing_elements: missing, confidence }))
    return this
  }

  queueChat(text: string): this {
    this.chatQueue.push(text)
    return this
  }

  queueReply(...chunks: string[]): this {
    this.replyQueue.push(chunks)
    return this
  }

  async validateKey(): Promise<boolean> {
    return true
  }

  async chat(params: ChatParams): Promise<ChatResult> {
    this.chatCalls.push(params)
    const text = this.chatQueue.shift() ?? JSON.stringify({ verdict: 'fail', missing_elements: [], confidence: 0.9 })
    return { text, usage: { inputTokens: 100, outputTokens: 20, costUsd: 0.0001 } }
  }

  async *chatStream(params: ChatParams): AsyncIterable<StreamDelta> {
    this.streamCalls.push(params)
    const chunks = this.replyQueue.shift() ?? ['Ayo kita bahas. ', 'Menurutmu kenapa? ', 'Coba jelaskan?']
    for (const chunk of chunks) {
      if (this.replyDelayMs) await new Promise((r) => setTimeout(r, this.replyDelayMs))
      yield { type: 'reasoning', text: 'secret gap state' }
      yield { type: 'text', text: chunk }
    }
    yield { type: 'done', usage: { inputTokens: 1000, outputTokens: 50, costUsd: 0.001, upstreamProvider: 'DeepSeek' }, stopReason: 'stop' }
  }
}
