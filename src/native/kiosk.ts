import { Capacitor, registerPlugin } from '@capacitor/core'

export interface KioskStatus {
  native: boolean
  deviceOwner: boolean
  lockTask: 'none' | 'pinned' | 'locked'
  immersive: boolean
  autostart: boolean
}

interface KioskPlugin {
  getStatus(): Promise<KioskStatus>
  setImmersive(o: { on: boolean }): Promise<KioskStatus>
  startLock(): Promise<KioskStatus>
  stopLock(): Promise<KioskStatus>
  keepScreenOn(o: { on: boolean }): Promise<void>
  setBrightness(o: { value: number }): Promise<void>
  setAutostart(o: { on: boolean }): Promise<KioskStatus>
  clearDeviceOwner(): Promise<KioskStatus>
}

const native = Capacitor.isNativePlatform()
const Plugin = registerPlugin<KioskPlugin>('Kiosk')

/** Browser stand-in: records what would happen, so tests can check it. */
const web = {
  status: { native: false, deviceOwner: false, lockTask: 'none', immersive: true, autostart: false } as KioskStatus,
  screenOn: true,
  brightness: -1,
}
declare global {
  interface Window {
    __kiosk?: typeof web
  }
}
if (!native && typeof window !== 'undefined') window.__kiosk = web

export const kiosk = {
  status: (): Promise<KioskStatus> => (native ? Plugin.getStatus() : Promise.resolve({ ...web.status })),
  setImmersive: async (on: boolean) => (native ? Plugin.setImmersive({ on }) : ((web.status.immersive = on), { ...web.status })),
  lock: async () => (native ? Plugin.startLock() : ((web.status.lockTask = 'pinned'), { ...web.status })),
  unlock: async () => (native ? Plugin.stopLock() : ((web.status.lockTask = 'none'), { ...web.status })),
  keepScreenOn: async (on: boolean) => (native ? Plugin.keepScreenOn({ on }) : void (web.screenOn = on)),
  setBrightness: async (value: number) => (native ? Plugin.setBrightness({ value }) : void (web.brightness = value)),
  setAutostart: async (on: boolean) => (native ? Plugin.setAutostart({ on }) : ((web.status.autostart = on), { ...web.status })),
  clearDeviceOwner: async () => (native ? Plugin.clearDeviceOwner() : { ...web.status }),
}
