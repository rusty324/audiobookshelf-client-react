'use server'

import * as api from '@/lib/api'
import { apiPath } from '@/lib/backendPath'
import { ApiError } from '@/lib/apiErrors'
import type {
  AnthologyKind,
  AnthologyStoriesResponse,
  AnthologyStoryInput,
  SeriesReadingOrderRef,
  SeriesReadingOrderResponse,
  SeriesReadingOrderType,
  StoredSeriesReadingOrderType
} from '@/types/api'

/** The stories in an anthology book, in playback order. Empty for a book that is not an anthology. */
export async function fetchAnthologyStoriesAction(libraryItemId: string): Promise<AnthologyStoriesResponse> {
  return api.apiRequest<AnthologyStoriesResponse>(apiPath`/api/items/${libraryItemId}/stories`)
}

/**
 * Replace a book's stories. An empty list stops the book being an anthology.
 * Series are matched by name, and created when new. `kind` marks the book as
 * an anthology or a box set (its stories are whole books).
 *
 * A rejected list (overlapping stories, a missing title) comes back as
 * `error` rather than a throw: production builds replace the message of an
 * error thrown from a server action, and the server's reason is the useful part.
 */
export async function saveAnthologyStoriesAction(
  libraryItemId: string,
  stories: AnthologyStoryInput[],
  kind: AnthologyKind = 'anthology'
): Promise<AnthologyStoriesResponse | { error: string }> {
  try {
    return await api.apiRequest<AnthologyStoriesResponse>(apiPath`/api/items/${libraryItemId}/stories`, {
      method: 'PATCH',
      body: JSON.stringify({ stories, kind })
    })
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) return { error: error.message }
    throw error
  }
}

/** A series' books, anthology stories and missing-book placeholders, merged in the given order (series order by default). */
export async function fetchSeriesReadingOrderAction(seriesId: string, order: SeriesReadingOrderType = 'series'): Promise<SeriesReadingOrderResponse> {
  return api.apiRequest<SeriesReadingOrderResponse>(`${apiPath`/api/series/${seriesId}/reading-order`}?order=${encodeURIComponent(order)}`)
}

/** Save a series' chronological or custom order, replacing the one saved before. */
export async function saveSeriesReadingOrderAction(seriesId: string, orderType: StoredSeriesReadingOrderType, entries: SeriesReadingOrderRef[]): Promise<void> {
  await api.apiRequest(apiPath`/api/series/${seriesId}/reading-order/${orderType}`, {
    method: 'PUT',
    body: JSON.stringify({ entries })
  })
}

/** Forget a series' chronological or custom order; the series then shows in series order. */
export async function deleteSeriesReadingOrderAction(seriesId: string, orderType: StoredSeriesReadingOrderType): Promise<void> {
  await api.apiRequest(apiPath`/api/series/${seriesId}/reading-order/${orderType}`, { method: 'DELETE' })
}
