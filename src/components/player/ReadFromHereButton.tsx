'use client'

import IconBtn from '@/components/ui/IconBtn'
import Tooltip from '@/components/ui/Tooltip'
import { useEreader } from '@/contexts/EreaderContext'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useMediaContext } from '@/contexts/MediaContext'
import { useSyncMap } from '@/hooks/useSyncMap'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { getEbookFormat } from '@/lib/ereader/ereaderEbook'
import { mergeClasses } from '@/lib/merge-classes'
import { audioMsToPosition } from '@/lib/syncMap'
import { isBookMedia } from '@/types/api'
import { useCallback } from 'react'

interface ReadFromHereButtonProps {
  /** Current playback time on the whole audiobook's timeline, in seconds */
  getCurrentTime: () => number
  className?: string
  tooltipClassName?: string
}

/**
 * Opens the book's EPUB at the place being spoken. Shown only when the playing
 * book has an EPUB and a sync map. Does not follow playback afterwards.
 */
export default function ReadFromHereButton({ getCurrentTime, className, tooltipClassName }: ReadFromHereButtonProps) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const { streamLibraryItem } = useMediaContext()
  const { openEreader } = useEreader()

  const media = streamLibraryItem && isBookMedia(streamLibraryItem.media) ? streamLibraryItem.media : null
  const hasEpub = !!media && getEbookFormat(media)?.toLowerCase() === 'epub'
  const { map } = useSyncMap(streamLibraryItem?.id, hasEpub)

  const handleClick = useCallback(() => {
    if (!streamLibraryItem || !media || !map) return
    const position = audioMsToPosition(map, getCurrentTime() * 1000)
    if (!position) {
      showToast(t('ToastSyncPositionNotFound'), { type: 'error' })
      return
    }
    openEreader({
      libraryItemId: streamLibraryItem.id,
      title: media.metadata.title ?? '',
      ebookFormat: 'epub',
      startAt: { href: position.href, nsOffset: position.nsOffset }
    })
    if (map.status?.stale) showToast(t('ToastSyncMapStale'), { type: 'warning' })
  }, [getCurrentTime, map, media, openEreader, showToast, streamLibraryItem, t])

  if (!map) return null

  const stale = !!map.status?.stale
  const label = t('ButtonReadFromHere')
  return (
    <Tooltip text={stale ? t('LabelSyncMapStaleHint') : label} position="top" className={tooltipClassName}>
      <IconBtn
        size="custom"
        borderless
        className={mergeClasses('w-9 text-2xl sm:w-10', stale && 'text-warning', className)}
        onClick={handleClick}
        ariaLabel={label}
      >
        auto_stories
      </IconBtn>
    </Tooltip>
  )
}
