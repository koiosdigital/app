/**
 * Centralized environment configuration
 */

const isDev = import.meta.env.DEV
const local = isDev && import.meta.env.VITE_USE_PRODUCTION !== 'true'
function target(override: string | undefined, port: number, production: string) {
  if (!local) return production
  const origin = new URL(override || 'http://localhost:' + port)
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    /(^|\.)koiosdigital\.net$|(^|\.)koios\.sh$/i.test(origin.hostname.replace(/\.$/, ''))
  ) {
    throw new Error('Choose a local service origin or explicitly enable VITE_USE_PRODUCTION')
  }
  return origin.origin
}
const auth = target(import.meta.env.VITE_AUTH_ORIGIN, 3000, 'https://auth.koiosdigital.net')
const app = local ? window.location.origin : 'https://app.koiosdigital.net'

export const ENV = {
  /** App URLs */
  appUrl: app,
  appNativeUrl: app,

  /** API Configuration */
  apiBaseUrl: target(import.meta.env.VITE_API_ORIGIN, 8787, 'https://api.koiosdigital.net'),
  provisioningUrl: target(
    import.meta.env.VITE_PROVISIONING_ORIGIN,
    8788,
    'https://provisioning.api.koiosdigital.net',
  ),
  devTarget: isDev ? (local ? 'Local · ' + auth : 'Production services') : '',

  /** External URLs */
  accountPortalUrl: auth + '/dashboard/profile',
  supportUrl: 'https://koiosdigital.net/support',
  supportEmail: 'support@koiosdigital.net',

  /** App Metadata */
  appChannel: isDev ? 'dev' : 'prod',
  appVersion: '1.0.0',

  /** Google Maps */
  googleMapsApiKey: 'AIzaSyD1H49aKouJALZoue_XG0SfnPdHMonUL4s',

  /** OAuth/OIDC Configuration */
  oauth: {
    authority: auth,
    clientId: local
      ? import.meta.env.VITE_OAUTH_CLIENT_ID || 'koios-local'
      : '5e073f3e-89d1-4f43-89a4-bd555a1eca88',
    redirectPath: '/login/callback',
    postLogoutRedirectPath: '/login',
    /**
     * Redirect URLs used by ASWebAuthenticationSession (iOS) / Chrome Custom
     * Tabs (Android) on native. Must be registered as valid redirect URIs on
     * the Keycloak client.
     *
     * iOS uses HTTPS callbacks (ASWebAuthenticationSession.Callback.https,
     * iOS 17.4+): the session intercepts the redirect itself — no universal
     * link or custom scheme involved. Requires app.koiosdigital.net to be a
     * `webcredentials` associated domain with a matching AASA file.
     *
     * Android keeps the custom scheme, declared in its intent filters.
     */
    nativeRedirectUrl: app + '/login/callback',
    nativePostLogoutRedirectUrl: app + '/login',
    scope: 'openid profile email offline_access',
  },
} as const
