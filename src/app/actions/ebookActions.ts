'use server'

import * as api from '@/lib/api'
import { ApiError } from '@/lib/apiErrors'
import { apiPath } from '@/lib/backendPath'
import type { EBookFile, EbookFolder } from '@/types/api'

export async function updateEbookProgressAction(libraryItemId: string, payload: { ebookLocation?: string | number; ebookProgress?: number }) {
  return api.updateEbookProgress(libraryItemId, payload)
}

export async function updateEbookFileStatusAction(libraryItemId: string, fileIno: string) {
  return api.updateEbookFileStatus(libraryItemId, fileIno)
}

/** A refused request comes back as { error } with the server's reason, which server actions would otherwise hide */
async function withReason<T>(request: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await request()
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 404)) return { error: error.message }
    throw error
  }
}

/** Fork, admin only: a server folder's subfolders and ebook files. An empty path is the top. */
export async function getEbookFolderAction(path: string): Promise<EbookFolder | { error: string }> {
  return withReason(() => api.apiRequest<EbookFolder>(`/api/filesystem?ebooks=1&path=${encodeURIComponent(path)}`))
}

/** Fork, admin only: use an ebook file outside the book's folder as its primary ebook */
export async function linkEbookAction(libraryItemId: string, path: string): Promise<{ ebookFile: EBookFile } | { error: string }> {
  return withReason(() =>
    api.apiRequest<{ ebookFile: EBookFile }>(apiPath`/api/items/${libraryItemId}/linked-ebook`, { method: 'POST', body: JSON.stringify({ path }) })
  )
}

/** Fork, admin only: remove the link. The file is not touched. */
export async function unlinkEbookAction(libraryItemId: string): Promise<void> {
  await api.apiRequest<unknown>(apiPath`/api/items/${libraryItemId}/linked-ebook`, { method: 'DELETE' })
}
