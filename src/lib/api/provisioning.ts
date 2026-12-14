import createClient from 'openapi-fetch'
import type { paths, components } from '@/types/provisioning-api'
import { ENV } from '@/config/environment'
import { authenticatedFetch } from './client'

/**
 * Provisioning API client
 * Used for DS params backup/restore and license operations
 * - DS params endpoints use x-device-id header
 * - License checkout endpoints require Bearer token auth
 */
export const provisioningClient = createClient<paths>({
  baseUrl: ENV.provisioningUrl,
  fetch: (request) =>
    new URL(request.url).pathname.startsWith('/v1/license/')
      ? authenticatedFetch(request)
      : fetch(request),
})

/**
 * Type exports for convenience
 */
export type DsParams = components['schemas']['DsParams']
export type CheckoutRequest = components['schemas']['CheckoutRequest']
export type CheckoutResponse = components['schemas']['CheckoutResponse']
export type RedeemRequest = components['schemas']['RedeemRequest']
