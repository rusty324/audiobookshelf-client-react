'use server'

import * as api from '@/lib/api'
import { apiPath } from '@/lib/backendPath'
import { ApiError } from '@/lib/apiErrors'
import type { Chapter, ShiftChaptersResponse } from '@/types/api'

export async function updateChaptersAction(libraryItemId: string, chapters: Chapter[]) {
  return api.updateChapters(libraryItemId, chapters)
}

export async function searchChaptersAction(asin: string, region: string) {
  return api.searchChapters(asin, region)
}

/**
 * Move one chapter's start to a new time; every later chapter moves by the
 * same amount and keeps its length (POST /api/items/:id/chapters/shift, a
 * fork endpoint). The response's previousChapters undo it through
 * updateChaptersAction.
 *
 * A refused move (the first chapter, a start before the previous chapter's,
 * past the end of the book) comes back as `error` rather than a throw:
 * production builds replace the message of an error thrown from a server
 * action, and the server's reason is what the user needs to see.
 */
export async function shiftChapterStartAction(libraryItemId: string, index: number, start: number): Promise<ShiftChaptersResponse | { error: string }> {
  try {
    return await api.apiRequest<ShiftChaptersResponse>(apiPath`/api/items/${libraryItemId}/chapters/shift`, {
      method: 'POST',
      body: JSON.stringify({ index, start })
    })
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) return { error: error.message }
    throw error
  }
}
