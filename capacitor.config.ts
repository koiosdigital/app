/// <reference types="@capawesome/capacitor-live-update" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createPublicKey } from 'node:crypto'
import type { CapacitorConfig } from '@capacitor/cli'

// LAN live-reload: when set (see `pnpm dev:ios`), the native WebView loads the
// Vite dev server instead of the bundled web assets, and OTA live updates are
// switched off. Baked into the app bundle at `cap sync` time — run a plain
// `npx cap sync ios` to go back to normal.
const devServerUrl = process.env.CAP_DEV_SERVER_URL

const publicKey = (
  process.env.OTA_PUBLIC_KEY ?? readFileSync(join(__dirname, 'ota-public.pem'), 'utf8')
)
  .replace(/\\n/g, '\n')
  .replace(/\r/g, '')
  .trim()
if (
  publicKey &&
  (!publicKey.startsWith('-----BEGIN PUBLIC KEY-----') ||
    createPublicKey(publicKey).asymmetricKeyType !== 'rsa')
) {
  throw new Error('OTA_PUBLIC_KEY must be an RSA SPKI PEM')
}

const config: CapacitorConfig = {
  appId: 'net.koiosdigital.app',
  appName: 'Koios Digital',
  webDir: 'native-dist',
  server: devServerUrl
    ? { url: devServerUrl, cleartext: true }
    : {
        hostname: 'localhost',
        iosScheme: 'https',
        androidScheme: 'https',
        allowNavigation: ['app.koiosdigital.net'],
      },
  ios: {
    contentInset: 'never',
    backgroundColor: '#000000',
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    LiveUpdate: {
      // Self-hosted Koios App Updates server. `serverDomain` is the bare host —
      // no scheme, no path — and the plugin builds
      // https://{serverDomain}/v1/apps/{appId}/… itself. `appId` selects the app
      // on the update server (distinct from the native bundle id above).
      appId: 'dc8b2938-7719-4e32-aa65-8cc1215a3bd0',
      serverDomain: 'app-updates.api.koios.sh',
      defaultChannel:
        process.env.OTA_CHANNEL === 'staging' ? 'signed-staging' : 'signed-production',
      // 'background' = auto-sync on load + foreground; a new bundle is downloaded
      // in the background and applied on the next cold start. Requires
      // LiveUpdate.ready() at boot (see src/main.ts) or the bundle auto-rolls-back
      // after readyTimeout. Off in LAN dev mode; Xcode Debug builds additionally
      // force it off via ios/App/disable-live-update-debug.sh regardless of what
      // was last synced.
      autoUpdateStrategy: devServerUrl || !publicKey ? 'none' : 'background',
      readyTimeout: devServerUrl || !publicKey ? 0 : 10000,
      autoDeleteBundles: true,
      autoBlockRolledBackBundles: true,
      httpTimeout: 60000,
      publicKey,
    },
  },
}

export default config
