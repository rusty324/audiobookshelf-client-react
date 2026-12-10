'use client'

import { fetchLibraryAction } from '@/app/actions/syncMapActions'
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
import { useCallback, useState } from 'react'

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
  const [isOpening, setIsOpening] = useState(false)

  const media = streamLibraryItem && isBookMedia(streamLibraryItem.media) ? streamLibraryItem.media : null
  const hasEpub = !!media && getEbookFormat(media)?.toLowerCase() === 'epub'
  const { map } = useSyncMap(streamLibraryItem?.id, hasEpub)

  const handleClick = useCallback(async () => {
    if (!streamLibraryItem || !media || !map || isOpening) return
    const position = audioMsToPosition(map, getCurrentTime() * 1000)
    if (!position) {
      showToast(t('ToastSyncPositionNotFound'), { type: 'error' })
      return
    }
    setIsOpening(true)
    try {
      // The reader's scripted-content setting belongs to the book's library, which may not be the one on screen
      const library = await fetchLibraryAction(streamLibraryItem.libraryId)
      openEreader({
        libraryItemId: streamLibraryItem.id,
        title: media.metadata.title ?? '',
        ebookFormat: 'epub',
        epubsAllowScriptedContent: !!library.settings?.epubsAllowScriptedContent,
        startAt: { href: position.href, nsOffset: position.nsOffset }
      })
      if (map.status?.stale) showToast(t('ToastSyncMapStale'), { type: 'warning' })
    } catch (error) {
      console.error('Failed to open the ebook at the playback position', error)
      showToast(t('ToastFailedToLoadData'), { type: 'error' })
    } finally {
      setIsOpening(false)
    }
  }, [getCurrentTime, isOpening, map, media, openEreader, showToast, streamLibraryItem, t])

  if (!map) return null

  const stale = !!map.status?.stale
  const label = t('ButtonReadFromHere')
  return (
    <Tooltip text={stale ? t('LabelSyncMapStaleHint') : label} position="top" className={tooltipClassName}>
      <IconBtn
        size="custom"
        borderless
        className={mergeClasses('w-9 text-2xl sm:w-10', stale && 'text-warning', className)}
        onClick={() => void handleClick()}
        ariaLabel={label}
      >
        auto_stories
      </IconBtn>
    </Tooltip>
  )
}
