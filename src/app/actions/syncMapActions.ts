'use server'

import * as api from '@/lib/api'
import { apiPath } from '@/lib/backendPath'
import { ApiError } from '@/lib/apiErrors'
import type { SyncMap, SyncMapStatus } from '@/lib/syncMap'
import type { Library, SyncMapStatusResponse, Task } from '@/types/api'

/** The item's sync map, or null when it has none */
export async function fetchSyncMapAction(libraryItemId: string): Promise<SyncMap | null> {
  try {
    return await api.apiRequest<SyncMap>(apiPath`/api/items/${libraryItemId}/sync-map`)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}

export async function fetchSyncMapStatusAction(libraryItemId: string): Promise<SyncMapStatusResponse> {
  return api.apiRequest<SyncMapStatusResponse>(apiPath`/api/items/${libraryItemId}/sync-map/status`)
}

/** A refused request comes back as { error } with the server's reason, which server actions would otherwise hide */
async function withReason<T>(request: () => Promise<T>): Promise<T | { error: string }> {
  try {
    return await request()
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 404 || error.status === 409)) return { error: error.message }
    throw error
  }
}

/** Admin only: start making the item's sync map on the server */
export async function generateSyncMapAction(libraryItemId: string): Promise<{ task: Task } | { error: string }> {
  return withReason(() => api.apiRequest<{ task: Task }>(apiPath`/api/items/${libraryItemId}/sync-map/generate`, { method: 'POST', body: JSON.stringify({}) }))
}

/** Admin only: store a sync map made elsewhere (the desktop tool). The server validates it against the ebook and audio. */
export async function uploadSyncMapAction(libraryItemId: string, mapJson: string): Promise<SyncMapStatus | { error: string }> {
  return withReason(() => api.apiRequest<SyncMapStatus>(apiPath`/api/items/${libraryItemId}/sync-map`, { method: 'PUT', body: mapJson }))
}

/** Admin only: cancel the item's queued or running job */
export async function cancelSyncMapAction(libraryItemId: string): Promise<{ error: string } | null> {
  const result = await withReason(() => api.apiRequest<unknown>(apiPath`/api/items/${libraryItemId}/sync-map/generate`, { method: 'DELETE' }))
  return result && typeof result === 'object' && 'error' in result ? (result as { error: string }) : null
}

/** Admin only: remove the item's sync map */
export async function deleteSyncMapAction(libraryItemId: string): Promise<{ error: string } | null> {
  const result = await withReason(() => api.apiRequest<unknown>(apiPath`/api/items/${libraryItemId}/sync-map`, { method: 'DELETE' }))
  return result && typeof result === 'object' && 'error' in result ? (result as { error: string }) : null
}

/** A library with its settings, for the e-reader's scripted-content setting when opening a book from the player */
export async function fetchLibraryAction(libraryId: string): Promise<Library> {
  return api.apiRequest<Library>(apiPath`/api/libraries/${libraryId}`)
}
