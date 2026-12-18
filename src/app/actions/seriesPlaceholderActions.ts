'use server'

import * as api from '@/lib/api'
import { ApiError } from '@/lib/apiErrors'
import { apiPath } from '@/lib/backendPath'
import type {
  SeriesPlaceholder,
  SeriesPlaceholderBulkResult,
  SeriesPlaceholderInput,
  SeriesPlaceholderSuggestionsResponse,
  SeriesPlaceholdersResponse
} from '@/types/api'

/**
 * Placeholders recorded for a series - books that belong to it but are not in
 * the library.
 *
 * Entries the library already covers are filtered out server side rather than
 * deleted, so a placeholder resolves itself once the real book is scanned in.
 */
/**
 * A refused request comes back as { error } with the server's reason.
 *
 * Thrown from a server action, the reason never reaches the browser: a
 * production Next build replaces it with "Minified React error #441", which
 * is what a user saw when adding a placeholder the server turned down.
 */
async function withReason<T>(request: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await request()
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 404 || error.status === 409)) return { error: error.message }
    throw error
  }
}

export async function fetchSeriesPlaceholdersAction(seriesId: string): Promise<SeriesPlaceholdersResponse> {
  return api.apiRequest<SeriesPlaceholdersResponse>(apiPath`/api/series/${seriesId}/placeholders`)
}

export async function createSeriesPlaceholderAction(seriesId: string, payload: SeriesPlaceholderInput): Promise<SeriesPlaceholder | { error: string }> {
  return withReason(() =>
    api.apiRequest<SeriesPlaceholder>(apiPath`/api/series/${seriesId}/placeholders`, {
      method: 'POST',
      body: JSON.stringify(payload)
    })
  )
}

export async function updateSeriesPlaceholderAction(
  seriesId: string,
  placeholderId: string,
  payload: SeriesPlaceholderInput
): Promise<SeriesPlaceholder | { error: string }> {
  return withReason(() =>
    api.apiRequest<SeriesPlaceholder>(apiPath`/api/series/${seriesId}/placeholders/${placeholderId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    })
  )
}

export async function deleteSeriesPlaceholderAction(seriesId: string, placeholderId: string): Promise<void> {
  await api.apiRequest(apiPath`/api/series/${seriesId}/placeholders/${placeholderId}`, {
    method: 'DELETE'
  })
}

/**
 * Ask Hardcover what is in this series. Read-only: the data is third party and
 * imperfect, so nothing is written until the user picks from the result.
 */
export async function fetchSeriesPlaceholderSuggestionsAction(seriesId: string): Promise<SeriesPlaceholderSuggestionsResponse> {
  return api.apiRequest<SeriesPlaceholderSuggestionsResponse>(apiPath`/api/series/${seriesId}/placeholder-suggestions`)
}

/**
 * Add several placeholders at once. Entries the library already covers, and
 * duplicates, are skipped server side rather than failing the request.
 */
export async function createSeriesPlaceholdersBulkAction(seriesId: string, placeholders: SeriesPlaceholderInput[]): Promise<SeriesPlaceholderBulkResult> {
  return api.apiRequest<SeriesPlaceholderBulkResult>(apiPath`/api/series/${seriesId}/placeholders/bulk`, {
    method: 'POST',
    body: JSON.stringify({ placeholders })
  })
}

/**
 * Turn a placeholder into a real library item with no files behind it, so it
 * appears wherever books appear rather than only in the series panel.
 */
export async function promoteSeriesPlaceholderAction(seriesId: string, placeholderId: string): Promise<{ libraryItemId: string } | { error: string }> {
  return withReason(() =>
    api.apiRequest<{ libraryItemId: string }>(apiPath`/api/series/${seriesId}/placeholders/${placeholderId}/promote`, {
      method: 'POST'
    })
  )
}
