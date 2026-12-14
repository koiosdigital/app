import { Capacitor, registerPlugin } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'

type Key = { key: string }
interface Vault {
  get(options: Key): Promise<{ value: string | null }>
  set(options: Key & { value: string }): Promise<void>
  remove(options: Key): Promise<void>
  updatesEnabled(): Promise<{ enabled: boolean }>
}
const native = registerPlugin<Vault>('KoiosVault')
export async function updatesEnabled() {
  return Capacitor.getPlatform() === 'ios' && (await native.updatesEnabled()).enabled
}

// Web credentials expire with this tab. Never silently fall back to plaintext
// preferences on a native build missing the bridge.
const storage: Omit<Vault, 'updatesEnabled'> = Capacitor.isNativePlatform()
  ? native
  : {
      async get({ key }) {
        return { value: sessionStorage.getItem(key) }
      },
      async set({ key, value }) {
        sessionStorage.setItem(key, value)
      },
      async remove({ key }) {
        sessionStorage.removeItem(key)
      },
    }

export const credentials = {
  async get(options: Key) {
    const current = await storage.get(options)
    if (import.meta.env.DEV) return current
    const legacy = await Preferences.get(options)
    if (legacy.value === null) return current
    if (!current.value) await storage.set({ ...options, value: legacy.value })
    await Preferences.remove(options)
    return current.value ? current : legacy
  },
  async set(options: Key & { value: string }) {
    await storage.set(options)
    if (!import.meta.env.DEV) await Preferences.remove({ key: options.key })
  },
  async remove(options: Key) {
    if (!import.meta.env.DEV) await Preferences.remove(options)
    await storage.remove(options)
  },
}
