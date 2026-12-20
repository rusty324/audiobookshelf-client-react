'use client'

import IconBtn from '@/components/ui/IconBtn'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { getItemPageHref, ITEM_NAV_SEARCH_PARAM, loadItemNavigationList } from '@/lib/itemPageNavigation'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'

interface LibraryItemPrevNextNavProps {
  libraryId: string
  libraryItemId: string
}

/**
 * Prev/next buttons for the item page, within the list the item was opened from.
 * Renders nothing when the page was not reached from a list (no `?nav=` key) or the list is gone.
 */
export default function LibraryItemPrevNextNav({ libraryId, libraryItemId }: LibraryItemPrevNextNavProps) {
  const t = useTypeSafeTranslations()
  const navKey = useSearchParams().get(ITEM_NAV_SEARCH_PARAM)
  // sessionStorage is client-only: read it after mount so server and first client render match
  const [itemIds, setItemIds] = useState<string[] | null>(null)

  useEffect(() => {
    setItemIds(loadItemNavigationList(navKey))
  }, [navKey])

  const index = itemIds ? itemIds.indexOf(libraryItemId) : -1
  if (!itemIds || index < 0) return null

  const prevId = index > 0 ? itemIds[index - 1] : null
  const nextId = index < itemIds.length - 1 ? itemIds[index + 1] : null

  return (
    <nav cy-id="library-item-prev-next" className="mb-4 flex items-center justify-end gap-2" aria-label={`${t('ButtonPrevious')} / ${t('ButtonNext')}`}>
      <IconBtn
        size="small"
        ariaLabel={t('ButtonPrevious')}
        title={t('ButtonPrevious')}
        disabled={!prevId}
        to={prevId ? getItemPageHref(libraryId, prevId, navKey) : undefined}
      >
        chevron_left
      </IconBtn>
      <span className="text-foreground-muted min-w-12 text-center text-sm tabular-nums">
        {index + 1} / {itemIds.length}
      </span>
      <IconBtn
        size="small"
        ariaLabel={t('ButtonNext')}
        title={t('ButtonNext')}
        disabled={!nextId}
        to={nextId ? getItemPageHref(libraryId, nextId, navKey) : undefined}
      >
        chevron_right
      </IconBtn>
    </nav>
  )
}
