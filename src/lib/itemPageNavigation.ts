/**
 * Prev/next navigation between library item pages, scoped to the list the item was opened from
 * (library bookshelf, home shelf row, series, collection, playlist, author, search).
 *
 * The ordered item ids are kept in sessionStorage under a short key, and the key travels in the
 * item page URL (`?nav=<key>`). Keeping it in the URL means browser back/forward and refresh keep
 * the buttons, while reaching an item page any other way (search bar, author link, player) shows none.
 */

export const ITEM_NAV_SEARCH_PARAM = 'nav'

const STORAGE_PREFIX = 'abs-item-nav:'
const STORAGE_INDEX_KEY = 'abs-item-nav-keys'
/** Older lists are dropped so sessionStorage does not grow without bound in a long session. */
const MAX_STORED_LISTS = 20

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

function createKey(): string {
  return Math.random().toString(36).slice(2, 10)
}

/**
 * Stores an ordered list of library item ids and returns its key, or null when there is
 * nothing to navigate between or storage is unavailable.
 */
export function saveItemNavigationList(itemIds: string[]): string | null {
  const ids = Array.from(new Set(itemIds))
  if (ids.length < 2) return null

  const storage = getStorage()
  if (!storage) return null

  try {
    const key = createKey()
    storage.setItem(STORAGE_PREFIX + key, JSON.stringify(ids))

    const keys = readKeyIndex(storage).filter((k) => k !== key)
    keys.push(key)
    while (keys.length > MAX_STORED_LISTS) {
      const oldKey = keys.shift()
      if (oldKey) storage.removeItem(STORAGE_PREFIX + oldKey)
    }
    storage.setItem(STORAGE_INDEX_KEY, JSON.stringify(keys))
    return key
  } catch {
    return null
  }
}

function readKeyIndex(storage: Storage): string[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_INDEX_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function loadItemNavigationList(key: string | null | undefined): string[] | null {
  if (!key) return null
  const storage = getStorage()
  if (!storage) return null
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_PREFIX + key) ?? 'null')
    if (!Array.isArray(parsed)) return null
    const ids = parsed.filter((id): id is string => typeof id === 'string')
    return ids.length > 1 ? ids : null
  } catch {
    return null
  }
}

export function getItemPageHref(libraryId: string, libraryItemId: string, navKey?: string | null): string {
  const base = `/library/${libraryId}/item/${libraryItemId}`
  return navKey ? `${base}?${ITEM_NAV_SEARCH_PARAM}=${encodeURIComponent(navKey)}` : base
}
