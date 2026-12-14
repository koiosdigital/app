import { ref, watch, onUnmounted, type Ref } from 'vue'
import { getErrorMessage } from '@/lib/api/errors'
import { authenticatedFetch } from '@/lib/api/client'
import { useAuthStore } from '@/stores/auth/auth'

type Download = { status: number; ok: boolean; blob: Blob | null }
type Pending = { controller: AbortController; users: number; result: Promise<Download> }
const pending = new Map<string, Pending>()

// Share only the current transfer. Each view owns its own blob URL and may
// cancel independently. No image data survives in a cache across sessions.
function acquire(url: string, revision: number, signal: AbortSignal) {
  const key = revision + ':' + url
  let job = pending.get(key)
  if (!job) {
    const controller = new AbortController()
    const result = authenticatedFetch(url, { signal: controller.signal })
      .then(async (response) => ({
        ok: response.ok,
        status: response.status,
        blob: response.ok ? await response.blob() : null,
      }))
      .finally(() => {
        if (pending.get(key)?.controller === controller) pending.delete(key)
      })
    job = { controller, users: 0, result }
    pending.set(key, job)
  }
  const current = job
  current.users++
  function release() {
    if (--current.users === 0 && pending.get(key) === current) {
      pending.delete(key)
      current.controller.abort()
    }
  }
  signal.addEventListener('abort', release, { once: true })
  return current.result.finally(() => signal.removeEventListener('abort', release))
}

export type ImageErrorType = 'http' | 'empty' | null

/**
 * Composable for fetching images that require authentication
 * Returns a blob URL that can be used as img src
 */
export function useAuthenticatedImage(url: Ref<string | null | undefined>) {
  const auth = useAuthStore()
  const blobUrl = ref<string | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  /** Type of error: 'http' for non-200 responses, 'empty' for 200 with no/empty data */
  const errorType = ref<ImageErrorType>(null)

  let currentBlobUrl: string | null = null
  // Generation counter. Two fetches can be in flight at once (the url ref
  // changes faster than the network answers), and the old code let whichever
  // finished last win: the loser's blob was never revoked — it just lost its
  // only reference — and an out-of-order pair displayed the wrong image.
  let generation = 0
  let active: AbortController | undefined

  async function fetchImage() {
    const request = ++generation
    active?.abort()
    active = new AbortController()

    // Clean up previous blob URL
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl)
      currentBlobUrl = null
      blobUrl.value = null
    }

    if (!url.value || !auth.isLoggedIn) {
      loading.value = false
      error.value = null
      errorType.value = null
      return
    }

    loading.value = true
    error.value = null
    errorType.value = null

    try {
      const response = await acquire(url.value, auth.sessionRevision, active.signal)
      if (request !== generation) return
      if (!response.ok) {
        errorType.value = 'http'
        error.value = `HTTP ${response.status}`
        return
      }

      const blob = response.blob

      // Check for empty response (200 but no image data)
      if (!blob || blob.size === 0) {
        errorType.value = 'empty'
        error.value = 'Nothing to show'
        return
      }

      const objectUrl = URL.createObjectURL(blob)

      // A newer request started while this one was in flight: this blob is
      // already stale, so hand it back rather than stranding it.
      if (request !== generation) {
        URL.revokeObjectURL(objectUrl)
        return
      }

      currentBlobUrl = objectUrl
      blobUrl.value = objectUrl
    } catch (err) {
      if (request !== generation) return
      errorType.value = 'http'
      error.value = getErrorMessage(err, 'Failed to load image')
      console.error('Failed to fetch authenticated image:', err)
    } finally {
      if (request === generation) loading.value = false
    }
  }

  // Watch for URL changes and refetch
  watch(
    [url, () => auth.sessionRevision],
    () => {
      fetchImage()
    },
    { immediate: true },
  )

  // Cleanup on unmount
  onUnmounted(() => {
    // Also invalidates anything still in flight, so a response that lands after
    // teardown revokes its own blob instead of creating one nobody frees.
    generation++
    active?.abort()
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl)
      currentBlobUrl = null
    }
  })

  return {
    blobUrl,
    loading,
    error,
    errorType,
    refresh: fetchImage,
  }
}
