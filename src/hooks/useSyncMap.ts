'use client'

import { fetchSyncMapAction } from '@/app/actions/syncMapActions'
import { hasTimedFragments, type SyncMap } from '@/lib/syncMap'
import { useEffect, useState } from 'react'

/** How long a fetched map is reused. The reader and the player ask for the same map, and a map is rarely replaced. */
const CACHE_MS = 60 * 1000

const cache = new Map<string, { at: number; promise: Promise<SyncMap | null> }>()

/** Forget a book's map, for after it was made or removed */
export function invalidateSyncMap(libraryItemId: string) {
  cache.delete(libraryItemId)
}

function loadSyncMap(libraryItemId: string): Promise<SyncMap | null> {
  const hit = cache.get(libraryItemId)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  const promise = fetchSyncMapAction(libraryItemId).catch((error) => {
    console.error('Failed to load the sync map', error)
    cache.delete(libraryItemId)
    return null
  })
  cache.set(libraryItemId, { at: Date.now(), promise })
  return promise
}

/**
 * The book's sync map, once loaded. `map` is null while loading and when the
 * book has none (or nothing in it is timed), so a caller only needs to check it.
 *
 * @param enabled false skips the request, for books that cannot have a map
 */
export function useSyncMap(libraryItemId: string | null | undefined, enabled = true): { map: SyncMap | null; isLoading: boolean } {
  const [state, setState] = useState<{ id: string; map: SyncMap | null } | null>(null)

  useEffect(() => {
    if (!libraryItemId || !enabled) return
    let cancelled = false
    void loadSyncMap(libraryItemId).then((map) => {
      if (!cancelled) setState({ id: libraryItemId, map })
    })
    return () => {
      cancelled = true
    }
  }, [libraryItemId, enabled])

  const current = state && state.id === libraryItemId && enabled ? state.map : null
  return {
    map: hasTimedFragments(current) ? current : null,
    isLoading: !!libraryItemId && enabled && !(state && state.id === libraryItemId)
  }
}
