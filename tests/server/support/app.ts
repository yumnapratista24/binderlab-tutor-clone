import { createServer, type Server } from 'node:http'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { createApp, createRouter, toNodeListener, type EventHandler } from 'h3'

const API_DIR = join(__dirname, '../../../server/api')

type Method = 'get' | 'post' | 'put' | 'patch'

const ROUTES: Array<[Method, string, string]> = [
  ['post', '/api/integrations/binderlab/tutor-conversations', 'integrations/binderlab/tutor-conversations.post'],
  ['put', '/api/integrations/binderlab/class-tutors/:botId/:externalClassId', 'integrations/binderlab/class-tutors/[botId]/[externalClassId].put'],
  ['post', '/api/integrations/binderlab/class-tutors/:botId/:externalClassId/unassign', 'integrations/binderlab/class-tutors/[botId]/[externalClassId]/unassign.post'],
  ['get', '/api/integrations/binderlab/agents', 'integrations/binderlab/agents.get'],
  ['post', '/api/integrations/binderlab/user-lookup', 'integrations/binderlab/user-lookup.post'],
  ['get', '/api/t/:token', 't/[token].get'],
  ['get', '/api/me', 'me.get'],
  ['patch', '/api/me', 'me.patch'],
  ['get', '/api/v3/tutors', 'v3/tutors.get'],
  ['get', '/api/v3/ai-agents/conversations/:cid', 'v3/ai-agents/conversations/[cid].get'],
  ['get', '/api/v3/ai-agents/conversations/:cid/messages', 'v3/ai-agents/conversations/[cid]/messages.get'],
  ['post', '/api/v3/ai-agents/conversations/:cid/messages', 'v3/ai-agents/conversations/[cid]/messages.post'],
  ['put', '/api/v3/ai-agents/conversations/:cid/read', 'v3/ai-agents/conversations/[cid]/read.put'],
  ['get', '/api/v3/ai-agents/conversations/:cid/tutor-url', 'v3/ai-agents/conversations/[cid]/tutor-url.get'],
  ['get', '/api/v3/ai-agents/:id/conversations', 'v3/ai-agents/[id]/conversations.get'],
  ['get', '/api/tutoring/tutor-conversation/:conversationId', 'tutoring/tutor-conversation/[conversationId].get'],
  ['post', '/api/tutoring/tutor-conversation/:conversationId/gaps/:gapId/skip', 'tutoring/tutor-conversation/[conversationId]/gaps/[gapId]/skip.post'],
  ['post', '/api/tutoring/tutor-conversation/:conversationId/gaps/:gapId/dispute', 'tutoring/tutor-conversation/[conversationId]/gaps/[gapId]/dispute.post']
]

export interface TestServer {
  url: string
  close: () => Promise<void>
}

export async function startTestServer(): Promise<TestServer> {
  const app = createApp()
  const middleware = (await import('@/middleware/01.request-id')).default as EventHandler
  app.use(middleware)
  const router = createRouter()
  for (const [method, path, file] of ROUTES) {
    const mod = (await import(/* @vite-ignore */ join(API_DIR, `${file}.ts`))) as { default: EventHandler }
    router[method](path, mod.default)
  }
  app.use(router)
  const server: Server = createServer(toNodeListener(app))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

export async function readNdjson(res: Response): Promise<Array<Record<string, unknown>>> {
  const text = await res.text()
  return text
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Record<string, unknown>)
}
