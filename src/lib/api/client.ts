import createClient, { type Middleware } from 'openapi-fetch'
import type { paths } from '@/types/api'
import { ENV } from '@/config/environment'
import { useAuthStore } from '@/stores/auth/auth'
import router from '@/router'

/**
 * Redirect to login with current path preserved
 */
function redirectToLogin() {
  const currentPath = window.location.pathname + window.location.search
  router.replace({
    path: '/login',
    query: currentPath !== '/' ? { redirect: currentPath } : undefined,
  })
}

// Older native WebViews lack one or both of these AbortSignal methods.
function fallbackDeadline() {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), 15000)
  return controller.signal
}

function combineSignals(source: AbortSignal, deadline: AbortSignal) {
  const controller = new AbortController()
  const abort = () => {
    controller.abort()
    source.removeEventListener('abort', abort)
    deadline.removeEventListener('abort', abort)
  }
  if (source.aborted) abort()
  else {
    source.addEventListener('abort', abort)
    deadline.addEventListener('abort', abort)
  }
  return controller.signal
}

// Save a copy before fetch consumes the body. Streaming/binary writes and
// transport failures are never automatically replayed.
export async function authenticatedFetch(input: RequestInfo | URL, init?: RequestInit) {
  const original = new Request(input, init)
  const deadline =
    typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : fallbackDeadline()
  const signal = AbortSignal.any
    ? AbortSignal.any([original.signal, deadline])
    : combineSignals(original.signal, deadline)
  const request = new Request(original, { signal })
  const url = new URL(request.url)
  const license = url.origin === ENV.provisioningUrl && url.pathname.startsWith('/v1/license/')
  if (!license && url.origin !== ENV.apiBaseUrl && url.origin !== ENV.oauth.authority) {
    throw new Error('Unexpected API origin')
  }
  const auth = useAuthStore()
  const revision = auth.sessionRevision
  const token = await auth.getAccessToken()
  if (revision !== auth.sessionRevision) throw new Error('Session changed')
  if (token) request.headers.set('Authorization', 'Bearer ' + token)
  const copy =
    !request.body || request.headers.get('Content-Type')?.startsWith('application/json')
      ? request.clone()
      : null
  const response = await fetch(request)
  if (
    response.status !== 401 ||
    !copy ||
    !token ||
    copy.signal.aborted ||
    revision !== auth.sessionRevision
  )
    return response

  // Another request may have already finished the shared refresh.
  const fresh = await auth.refreshRejectedToken(token)
  if (!fresh) {
    if (!auth.isLoggedIn) redirectToLogin()
    return response
  }
  if (fresh === token || revision !== auth.sessionRevision) return response
  copy.headers.set('Authorization', 'Bearer ' + fresh)
  return fetch(copy)
}

/**
 * Error handling middleware
 */
const errorMiddleware: Middleware = {
  async onResponse({ response }) {
    if (!response.ok && response.status !== 401) {
      // Log errors (skip 401 since auth middleware handles it)
      console.error('API Error:', {
        origin: new URL(response.url).origin,
        status: response.status,
        statusText: response.statusText,
      })
    }
    return response
  },
}

/**
 * Main API client instance
 * Configured with base URL based on environment and automatic authentication
 */
export const apiClient = createClient<paths>({
  baseUrl: ENV.apiBaseUrl,
  fetch: authenticatedFetch,
})

// Register middleware
apiClient.use(errorMiddleware)

/**
 * Authenticated fetch against the API for callers that map responses by hand
 * (the Tranquil cloud client). Same contract as the typed client: bearer
 * token attached, one shared refresh + retry on 401, login redirect on a
 * terminal auth failure. `path` is relative to the API base URL.
 */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  return authenticatedFetch(ENV.apiBaseUrl + path, { ...init, headers })
}
