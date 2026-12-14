// Register icons FIRST - before any UI components are imported
import '@/icons'

import '@/assets/css/main.css'

import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createHead } from '@unhead/vue/client'
import { App as CapacitorApp } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'

import App from './App.vue'
import router from './router'

import ui from '@nuxt/ui/vue-plugin'

const app = createApp(App)

// A render/setup error used to leave the RouterView empty with nothing in the
// UI and nothing in the console on device. Log it; the page transition and
// the router recover on the next navigation.
let bootFailed = false
app.config.errorHandler = (err, _instance, info) => {
  bootFailed = true
  console.error(`[app] ${info}:`, err)
}

// Lazy route chunks can 404 after a live-update swaps the bundle underneath a
// running app. Reload once to pick up the new asset names instead of leaving
// the user on a page that will never load.
router.onError((err, to) => {
  const text = String(err)
  const chunkFailure =
    /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(
      text,
    )
  if (chunkFailure && !sessionStorage.getItem('chunk-reload')) {
    sessionStorage.setItem('chunk-reload', '1')
    window.location.assign(to.fullPath)
    return
  }
  console.error('[router] navigation failed', err)
})
window.addEventListener('load', () => sessionStorage.removeItem('chunk-reload'))

// Install unhead BEFORE Nuxt UI: @nuxt/ui also sets up unhead, but its head
// plugin skips when `usehead` is already provided. Providing ours first makes it
// the single head instance (avoiding the "already provides usehead" overwrite
// warning) and keeps every view's useHead() on the same instance.
const head = createHead()
app.use(head)

app.use(ui)
app.use(createPinia())
app.use(router)

if (Capacitor.isNativePlatform()) {
  CapacitorApp.addListener('appUrlOpen', ({ url }) => {
    if (!url) {
      return
    }
    try {
      const parsed = new URL(url)
      const universal = parsed.origin === 'https://app.koiosdigital.net'
      if (!universal && parsed.protocol !== 'net.koiosdigital.app:') return
      if (
        parsed.username ||
        parsed.password ||
        parsed.port ||
        /^(?:\/\/)|\\|%2f|%5c/i.test(parsed.pathname)
      )
        return
      if (!universal && parsed.host && !/^[a-z0-9-]+$/i.test(parsed.host)) return

      // OAuth flows (main login and app-install) run entirely inside
      // ASWebAuthenticationSession and never reach this listener. What
      // arrives here: license-checkout returns from the Stripe flow's
      // SFSafariViewController, kc_action redirects, and external
      // universal-link taps — dismiss the in-app browser either way.
      Browser.close().catch(() => {})

      // kc_action results (delete_account etc.) bypass the OAuth callback
      // views and go straight to /settings, where SettingsView consumes the
      // banner.
      const kcAction = parsed.searchParams.get('kc_action')
      const kcStatus = parsed.searchParams.get('kc_action_status')
      if (kcAction && kcStatus) {
        router.replace({
          path: '/settings',
          query: { kc_action: kcAction, kc_action_status: kcStatus },
        })
        return
      }

      // Custom-scheme deep links (net.koiosdigital.app://oauth/callback) get
      // their first path segment parsed as the URL "host" — so pathname is only
      // "/callback" and "oauth" lives in parsed.host. Fold the host back into
      // the path so it resolves to the real route (/oauth/callback). Universal
      // links (https://app.koiosdigital.net/...) carry the real domain in the
      // host and must keep dropping it.
      const pathname =
        !universal && parsed.host ? `/${parsed.host}${parsed.pathname}` : parsed.pathname

      const path = `${pathname}${parsed.search}${parsed.hash}`
      if (path) {
        router.push(path)
      }
    } catch (error) {
      console.warn('Failed to handle incoming universal link', error)
    }
  })
}

app.mount('#app')

if (Capacitor.isNativePlatform()) {
  // Keep the watchdog armed on chunk failures, failed renders or a blank route.
  router
    .isReady()
    .then(async () => {
      await nextTick()
      await new Promise(requestAnimationFrame)
      const screen = document.querySelector('[data-route-screen]')
      if (bootFailed || !screen?.getClientRects().length || !screen.textContent?.trim()) return
      const { LiveUpdate } = await import('@capawesome/capacitor-live-update')
      await LiveUpdate.ready()
    })
    .catch((err) => console.warn('Live update boot check failed', err))
}
