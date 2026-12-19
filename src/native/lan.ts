import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

/**
 * Talking to other tablets on the restaurant's Wi-Fi (see LanPlugin.java).
 * In the browser, tests plug in `window.__lanBridge` to connect two pages.
 */
export const LAN_PORT = 8723

export class LanError extends Error {
  readonly code: 'unreachable' | 'timeout' | 'unavailable'
  constructor(code: LanError['code'], message: string) {
    super(message)
    this.code = code
  }
}

interface LanPlugin {
  startServer(o: { port: number; info: string }): Promise<void>
  stopServer(): Promise<void>
  respond(o: { id: string; body: string }): Promise<void>
  send(o: { host: string; port: number; body: string; timeoutMs: number }): Promise<{ body: string }>
  discover(o: { port: number; timeoutMs: number }): Promise<{ servers: { host: string; info: string }[] }>
  getAddresses(): Promise<{ addresses: string[] }>
  addListener(event: 'request', fn: (e: { id: string; body: string; from: string }) => void): Promise<PluginListenerHandle>
}

interface LanBridge {
  listen(port: number, info: string): Promise<void>
  unlisten(): Promise<void>
  send(host: string, port: number, body: string): Promise<string>
  discover(): Promise<{ host: string; info: string }[]>
  addresses(): Promise<string[]>
}
declare global {
  interface Window {
    __lanBridge?: LanBridge
    __lanDeliver?: (body: string, from: string) => Promise<string>
  }
}

const native = Capacitor.isNativePlatform()
const Plugin = registerPlugin<LanPlugin>('Lan')
let listener: PluginListenerHandle | null = null

export type LanHandler = (body: string, from: string) => Promise<string>

export const lan = {
  get available() {
    return native || !!window.__lanBridge
  },

  async startServer(info: object, handler: LanHandler, port = LAN_PORT) {
    const infoText = JSON.stringify(info)
    if (native) {
      await listener?.remove()
      listener = await Plugin.addListener('request', (e) => {
        handler(e.body, e.from)
          .catch(() => JSON.stringify({ ok: false, error: 'server' }))
          .then((body) => Plugin.respond({ id: e.id, body }))
      })
      await Plugin.startServer({ port, info: infoText })
    } else if (window.__lanBridge) {
      window.__lanDeliver = handler
      await window.__lanBridge.listen(port, infoText)
    } else throw new LanError('unavailable', 'Wi-Fi ordering works on the tablet app only.')
  },

  async stopServer() {
    if (native) {
      await listener?.remove()
      listener = null
      await Plugin.stopServer()
    } else if (window.__lanBridge) {
      window.__lanDeliver = undefined
      await window.__lanBridge.unlisten()
    }
  },

  async send(host: string, body: string, port = LAN_PORT, timeoutMs = 8000): Promise<string> {
    if (native) {
      try {
        return (await Plugin.send({ host, port, body, timeoutMs })).body
      } catch (err) {
        const code = (err as { code?: string }).code === 'TIMEOUT' ? 'timeout' : 'unreachable'
        throw new LanError(code, code === 'timeout' ? 'The kitchen tablet did not answer.' : 'The kitchen tablet cannot be reached.')
      }
    }
    if (!window.__lanBridge) throw new LanError('unavailable', 'Wi-Fi ordering works on the tablet app only.')
    try {
      return await window.__lanBridge.send(host, port, body)
    } catch {
      throw new LanError('unreachable', 'The kitchen tablet cannot be reached.')
    }
  },

  async discover(port = LAN_PORT, timeoutMs = 2500): Promise<{ host: string; info: Record<string, unknown> }[]> {
    const raw = native ? (await Plugin.discover({ port, timeoutMs })).servers : window.__lanBridge ? await window.__lanBridge.discover() : []
    return raw.flatMap((s) => {
      try {
        return [{ host: s.host, info: JSON.parse(s.info) as Record<string, unknown> }]
      } catch {
        return []
      }
    })
  },

  async addresses(): Promise<string[]> {
    if (native) return (await Plugin.getAddresses()).addresses
    return window.__lanBridge ? window.__lanBridge.addresses() : []
  },
}
