'use client'

import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { secondsToTimestamp } from '@/lib/datefns'
import { mergeClasses } from '@/lib/merge-classes'
import type { SeriesReadingOrderEntry, SeriesReadingOrderRef } from '@/types/api'
import Link from 'next/link'

interface SeriesReadingOrderProps {
  libraryId: string
  /** The series' entries, in the order the page is showing */
  entries: SeriesReadingOrderEntry[]
  /** Whether any anthology story is placed in the series */
  hasStories: boolean
}

export const seriesReadingOrderEntryKey = (entry: SeriesReadingOrderEntry) =>
  entry.type === 'book' ? `book-${entry.libraryItemId}` : `${entry.type}-${entry.id}`

/** How a saved order refers to an entry: a book by its library item id. */
export const seriesReadingOrderEntryRef = (entry: SeriesReadingOrderEntry): SeriesReadingOrderRef => ({
  type: entry.type,
  id: entry.type === 'book' ? entry.libraryItemId : entry.id
})

export const seriesReadingOrderEntryIcon: Record<SeriesReadingOrderEntry['type'], string> = {
  book: 'book',
  story: 'auto_stories',
  placeholder: 'help_outline'
}

/**
 * The series in the page's chosen order, with anthology stories at their own
 * positions between the books.
 *
 * Shown only when the series has stories: the book grid above already shows
 * books in order, and the grid cannot hold stories, since its shelves are
 * virtualized and stories are not library items.
 */
export default function SeriesReadingOrder({ libraryId, entries, hasStories }: SeriesReadingOrderProps) {
  const t = useTypeSafeTranslations()

  if (!hasStories) return null

  return (
    <div className="w-full px-4 pt-8 sm:px-8">
      <div className="mb-4 flex items-center">
        <p className="text-lg font-semibold">{t('HeaderReadingOrder')}</p>
        <p className="ps-3 text-sm text-gray-400">{entries.length}</p>
      </div>
      <p className="mb-4 text-sm text-gray-400">{t('MessageReadingOrderHelp')}</p>

      <ol>
        {entries.map((entry) => {
          const isPlaceholder = entry.type === 'placeholder'
          return (
            <li
              key={seriesReadingOrderEntryKey(entry)}
              className={mergeClasses(
                'mb-2 flex w-full items-center rounded border px-3 py-2',
                isPlaceholder ? 'border-dashed border-white/20 opacity-60' : 'border-white/10'
              )}
            >
              <div className="w-12 shrink-0 text-center">
                <p className="font-mono text-sm">{entry.sequence ? `#${entry.sequence}` : '-'}</p>
              </div>
              <span className="material-symbols shrink-0 px-1 text-lg text-gray-400" aria-hidden="true">
                {seriesReadingOrderEntryIcon[entry.type]}
              </span>
              <div className="min-w-0 grow px-2">
                {entry.type === 'book' && (
                  <Link href={`/library/${libraryId}/item/${entry.libraryItemId}`} className="link-underline block truncate">
                    {entry.title}
                  </Link>
                )}
                {entry.type === 'story' && (
                  <>
                    <Link href={`/library/${libraryId}/item/${entry.libraryItemId}`} className="link-underline block truncate">
                      {entry.title}
                    </Link>
                    <p className="truncate text-xs text-gray-400">
                      {t(entry.kind === 'boxSet' ? 'LabelBookInBoxSet' : 'LabelStoryInBook', { 0: entry.bookTitle, 1: secondsToTimestamp(entry.startTime) })}
                    </p>
                    {entry.author && <p className="truncate text-xs text-gray-400">{t('LabelByAuthor', { 0: entry.author })}</p>}
                  </>
                )}
                {entry.type === 'placeholder' && (
                  <>
                    <p className="truncate">{entry.title}</p>
                    {entry.authorName && <p className="truncate text-xs text-gray-400">{entry.authorName}</p>}
                  </>
                )}
              </div>
              <p className="hidden shrink-0 px-2 text-xs tracking-wide text-gray-400 uppercase sm:block">
                {entry.type === 'story'
                  ? t(entry.kind === 'boxSet' ? 'LabelBoxSetBook' : 'LabelStory')
                  : entry.type === 'placeholder'
                    ? t('LabelNotInLibrary')
                    : ''}
              </p>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
