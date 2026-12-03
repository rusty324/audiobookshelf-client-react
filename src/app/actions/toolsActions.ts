'use server'

import type { ItemSplitsResponse, M4bEncodeOptions, MetadataObject, SplitOptions, SplitPlanResponse, Task } from '@/types/api'
import * as api from '@/lib/api'
import { ApiError } from '@/lib/apiErrors'

/**
 * Server Action: Quick embed metadata into audio files for a library item
 */
export async function embedMetadataQuickAction(libraryItemId: string) {
  return api.embedMetadataQuick(libraryItemId)
}

/**
 * Server Action: Get all tasks with queue data
 */
export async function getTasksAction() {
  return api.getTasks()
}

/**
 * Server Action: Get metadata object for embedding preview
 */
export async function getMetadataObjectAction(libraryItemId: string): Promise<MetadataObject> {
  return api.getMetadataObject(libraryItemId)
}

/**
 * Server Action: Embed metadata into audio files with optional backup
 */
export async function embedMetadataAction(libraryItemId: string, backup: boolean) {
  return api.embedMetadata(libraryItemId, backup)
}

/**
 * Server Action: Start M4B encode for a library item
 */
export async function encodeM4bAction(libraryItemId: string, options: M4bEncodeOptions) {
  return api.encodeM4b(libraryItemId, options)
}

/**
 * Server Action: Cancel an in-progress M4B encode
 */
export async function cancelM4bEncodeAction(libraryItemId: string) {
  return api.cancelM4bEncode(libraryItemId)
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

/**
 * Fork server action: whether the item can be split, its running split, and its zips
 */
export async function getItemSplitsAction(libraryItemId: string): Promise<ItemSplitsResponse> {
  return api.getItemSplits(libraryItemId)
}

/**
 * Fork server action: where a split would cut
 */
export async function planSplitAction(libraryItemId: string, options: SplitOptions): Promise<SplitPlanResponse> {
  return withReason(() => api.planSplit(libraryItemId, options)) as Promise<SplitPlanResponse>
}

/**
 * Fork server action: start splitting the item
 */
export async function startSplitAction(libraryItemId: string, options: SplitOptions): Promise<{ task: Task } | { error: string }> {
  return withReason(() => api.startSplit(libraryItemId, options))
}

/**
 * Fork server action: cancel the item's running split
 */
export async function cancelSplitAction(libraryItemId: string): Promise<void | { error: string }> {
  return withReason(() => api.cancelSplit(libraryItemId))
}

/**
 * Fork server action: delete a split's zip
 */
export async function deleteSplitAction(splitId: string): Promise<void | { error: string }> {
  return withReason(() => api.deleteSplit(splitId))
}
