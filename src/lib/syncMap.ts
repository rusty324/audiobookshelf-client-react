/**
 * Ebook <-> audiobook sync map lookups (fork feature; format and rationale in
 * tools/epub-audio-sync/INTEGRATION_PLAN.md in the server repository).
 *
 * Pure functions, no DOM. A map is split per EPUB section. Each fragment is
 * `[nsStart, nsEnd, startMs, endMs]`: a sentence's range in non-whitespace
 * characters within its section, and its time on the whole audiobook's timeline.
 * Fragments are in reading order, and their times never go backwards.
 */

export type SyncFragment = [nsStart: number, nsEnd: number, startMs: number, endMs: number]

export interface SyncMapSection {
  /** Path of the section's file inside the EPUB; equals the reader's section id */
  href: string
  /** Number of non-whitespace characters in the section */
  nsLength: number
  fragments: SyncFragment[]
}

export interface SyncMapStatus {
  stale: boolean
  /** `ebook` when the ebook file was replaced, `audio` when the audiobook's length changed */
  staleReasons: ('ebook' | 'audio')[]
  coverage: number
  createdAt: number | null
  generator: Record<string, string | number>
  audioDurationMs: number
}

/** The body of GET /api/items/:id/sync-map */
export interface SyncMap {
  version: 1
  sections: SyncMapSection[]
  audio: { durationMs: number; files: { name: string; offsetMs: number; durationMs: number }[] }
  coverage: number
  status?: SyncMapStatus
}

/** A place in the ebook */
export interface SyncPosition {
  href: string
  /** Non-whitespace characters before the place, counted from the start of the section */
  nsOffset: number
}

export interface AudioMsResult extends SyncPosition {
  /** True when the time is inside a timed sentence, false when it fell in a gap and the nearest sentence was used */
  exact: boolean
  /** How far the time was from the sentence used (0 when exact) */
  distanceMs: number
}

export interface PositionMsResult {
  ms: number
  /** True when the position is inside a timed sentence, false when the nearest timed one was used */
  exact: boolean
}

interface FlatFragment {
  href: string
  nsStart: number
  nsEnd: number
  startMs: number
  endMs: number
}

const flatCache = new WeakMap<SyncMap, FlatFragment[]>()

/** Every fragment in reading order, which is also time order. Built once per map. */
function flatten(map: SyncMap): FlatFragment[] {
  let flat = flatCache.get(map)
  if (!flat) {
    flat = []
    for (const section of map.sections) {
      for (const [nsStart, nsEnd, startMs, endMs] of section.fragments) {
        flat.push({ href: section.href, nsStart, nsEnd, startMs, endMs })
      }
    }
    flatCache.set(map, flat)
  }
  return flat
}

/** Index of the last element whose key is <= value, or -1 */
function lastAtOrBefore<T>(items: readonly T[], key: (item: T) => number, value: number): number {
  let lo = 0
  let hi = items.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (key(items[mid]) <= value) {
      found = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return found
}

/** Whether the map has anything to look up */
export function hasTimedFragments(map: SyncMap | null | undefined): map is SyncMap {
  return !!map && flatten(map).length > 0
}

/**
 * Where in the ebook an audio time is. The result is the start of the sentence
 * being spoken. A time in a gap between sentences (or before the first, or
 * after the last) uses whichever neighbouring sentence is closer in time.
 *
 * @returns null when the map has no timed sentences
 */
export function audioMsToPosition(map: SyncMap, ms: number): AudioMsResult | null {
  const flat = flatten(map)
  if (!flat.length || !Number.isFinite(ms)) return null

  const i = lastAtOrBefore(flat, (f) => f.startMs, ms)
  if (i < 0) {
    return { href: flat[0].href, nsOffset: flat[0].nsStart, exact: false, distanceMs: flat[0].startMs - ms }
  }
  // Times are non-decreasing, so a sentence that started earlier can still be playing only if it is the one just found
  const current = flat[i]
  if (ms <= current.endMs) {
    return { href: current.href, nsOffset: current.nsStart, exact: true, distanceMs: 0 }
  }
  const next = flat[i + 1]
  const behind = ms - current.endMs
  if (next && next.startMs - ms < behind) {
    return { href: next.href, nsOffset: next.nsStart, exact: false, distanceMs: next.startMs - ms }
  }
  return { href: current.href, nsOffset: current.nsStart, exact: false, distanceMs: behind }
}

/**
 * The audio time of a place in the ebook: the start of the sentence it is in.
 * A place in a stretch with no timed sentence (untimed sentences, or the
 * front matter) uses the nearest timed one in the same section, else the
 * closest section that has any: the end of the last sentence before it, or
 * the start of the first one after it.
 *
 * @returns null when the section is not in the map or the map has no timed sentences
 */
export function positionToAudioMs(map: SyncMap, position: SyncPosition): PositionMsResult | null {
  const index = map.sections.findIndex((s) => s.href === position.href)
  if (index < 0) return null
  const { fragments } = map.sections[index]
  const offset = position.nsOffset

  if (fragments.length) {
    const i = lastAtOrBefore(fragments, (f) => f[0], offset)
    if (i < 0) return { ms: fragments[0][2], exact: false }
    const [, nsEnd, startMs, endMs] = fragments[i]
    if (offset < nsEnd) return { ms: startMs, exact: true }
    const next = fragments[i + 1]
    // In a gap: whichever neighbour is closer in characters, the earlier one winning ties
    if (next && next[0] - offset < offset - nsEnd) return { ms: next[2], exact: false }
    return { ms: endMs, exact: false }
  }

  // This section has no timed sentences: look backwards, then forwards
  for (let k = index - 1; k >= 0; k--) {
    const frags = map.sections[k].fragments
    if (frags.length) return { ms: frags[frags.length - 1][3], exact: false }
  }
  for (let k = index + 1; k < map.sections.length; k++) {
    const frags = map.sections[k].fragments
    if (frags.length) return { ms: frags[0][2], exact: false }
  }
  return null
}
