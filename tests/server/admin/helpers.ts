import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, createRouter, send, setResponseStatus, toNodeListener, type EventHandler, setHeader } from 'h3'

export interface TestServer {
  url: string
  close: () => Promise<void>
}

export async function serve(
  routes: { method: 'get' | 'post' | 'put' | 'patch' | 'delete'; path: string; handler: EventHandler }[]
): Promise<TestServer> {
  const app = createApp({
    onError: (error, event) => {
      setResponseStatus(event, error.statusCode)
      setHeader(event, 'content-type', 'application/json')
      const data = (error.data ?? {}) as Record<string, unknown>
      return send(event, JSON.stringify({ message: error.statusMessage, ...data }))
    }
  })
  const router = createRouter()
  for (const route of routes) router[route.method](route.path, route.handler)
  app.use(router)
  const server: Server = createServer(toNodeListener(app))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve()))
  }
}

export function cookieFrom(res: Response): string | undefined {
  const raw = res.headers.getSetCookie()[0]
  return raw?.split(';')[0]
}
