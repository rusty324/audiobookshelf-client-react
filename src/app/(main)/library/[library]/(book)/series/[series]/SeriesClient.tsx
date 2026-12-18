'use client'

import BookshelfClient from '@/app/(main)/library/[library]/[entityType]/BookshelfClient'
import { fetchSeriesReadingOrderAction } from '@/app/actions/anthologyStoryActions'
import { markSeriesFinishedAction, readdSeriesToContinueListeningAction } from '@/app/actions/mediaActions'
import RssFeedOpenCloseModal from '@/components/modals/RssFeedOpenCloseModal'
import SeriesReadingOrderEditModal from '@/components/modals/SeriesReadingOrderEditModal'
import ConfirmDialog from '@/components/widgets/ConfirmDialog'
import SeriesPlaceholders from '@/components/widgets/SeriesPlaceholders'
import SeriesReadingOrder from '@/components/widgets/SeriesReadingOrder'
import SeriesReadingOrderHeader from '@/components/widgets/SeriesReadingOrderHeader'
import { useLibrary } from '@/contexts/LibraryContext'
import { useSocketEvent } from '@/contexts/SocketContext'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useUser } from '@/contexts/UserContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { filterEncode } from '@/lib/filterUtils'
import { RssFeed, Series, SeriesReadingOrderResponse, SeriesReadingOrderType, StoredSeriesReadingOrderType } from '@/types/api'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useTransition } from 'react'

interface SeriesClientProps {
  series: Series
}

const readingOrderTypes: SeriesReadingOrderType[] = ['series', 'publication', 'chronological', 'custom']

/** The server's book grid sort for each order; series order is the grid's default. */
const gridSortForOrder: Record<SeriesReadingOrderType, string | null> = {
  series: null,
  publication: 'seriesOrder.publication',
  chronological: 'seriesOrder.chronological',
  custom: 'seriesOrder.custom'
}

/** The chosen order is remembered per series, on this device. */
const readingOrderStorageKey = (seriesId: string) => `series-reading-order-${seriesId}`

function readStoredReadingOrder(seriesId: string): SeriesReadingOrderType {
  try {
    const value = localStorage.getItem(readingOrderStorageKey(seriesId))
    return readingOrderTypes.includes(value as SeriesReadingOrderType) ? (value as SeriesReadingOrderType) : 'series'
  } catch {
    return 'series'
  }
}

export default function SeriesClient({ series: seriesProp }: SeriesClientProps) {
  const router = useRouter()
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const { library, collapseBookSeries, showSubtitles, updateSetting, setDetailToolbarTitle, setContextMenuItems, setContextMenuActionHandler } = useLibrary()
  const { user, userMediaProgress, userIsAdminOrUp, userCanUpdate } = useUser()

  // Null until read from storage after mount, so the grid loads once, in the right order
  const [readingOrder, setReadingOrder] = useState<SeriesReadingOrderType | null>(null)

  useEffect(() => {
    setReadingOrder(readStoredReadingOrder(seriesProp.id))
  }, [seriesProp.id])

  const changeReadingOrder = useCallback(
    (order: SeriesReadingOrderType) => {
      setReadingOrder(order)
      try {
        localStorage.setItem(readingOrderStorageKey(seriesProp.id), order)
      } catch {
        // Storage unavailable: the choice lasts for this visit only
      }
    },
    [seriesProp.id]
  )

  const seriesBooksQuery = useMemo(() => {
    const params = new URLSearchParams()
    params.set('filter', `series.${filterEncode(seriesProp.id)}`)
    if (collapseBookSeries) {
      params.set('collapseseries', '1')
    }
    const sort = readingOrder ? gridSortForOrder[readingOrder] : null
    if (sort) {
      params.set('sort', sort)
    }

    return params.toString()
  }, [seriesProp.id, collapseBookSeries, readingOrder])

  const [series, setSeries] = useState(seriesProp)
  const [readingOrderReloadKey, setReadingOrderReloadKey] = useState(0)
  // Bumped when a saved order changes, to reload the grid under the same query
  const [gridVersion, setGridVersion] = useState(0)
  const [readingOrderData, setReadingOrderData] = useState<SeriesReadingOrderResponse | null>(null)
  const [editOrderOpen, setEditOrderOpen] = useState(false)

  useEffect(() => {
    if (!readingOrder) return
    let cancelled = false
    fetchSeriesReadingOrderAction(seriesProp.id, readingOrder)
      .then((data) => {
        if (!cancelled) setReadingOrderData(data)
      })
      .catch((error) => {
        console.error('Failed to load series reading order', error)
      })
    return () => {
      cancelled = true
    }
  }, [seriesProp.id, readingOrder, readingOrderReloadKey])

  const editableOrder: StoredSeriesReadingOrderType | null = readingOrder === 'chronological' || readingOrder === 'custom' ? readingOrder : null
  const [markSeriesConfirmOpen, setMarkSeriesConfirmOpen] = useState(false)

  useEffect(() => {
    setSeries(seriesProp)
  }, [seriesProp])

  const [isReaddingSeries, startReaddSeriesTransition] = useTransition()
  const [isMarkingSeriesFinished, startMarkSeriesFinishedTransition] = useTransition()
  const isSeriesRemovedFromContinueListening = user.seriesHideFromContinueListening.includes(series.id)

  const seriesLibraryItemIds = useMemo(() => series.progress?.libraryItemIds ?? [], [series.progress?.libraryItemIds])
  const isSeriesFinished = useMemo(() => userMediaProgress.isSeriesFinished(seriesLibraryItemIds), [userMediaProgress, seriesLibraryItemIds])

  const [rssFeed, setRssFeed] = useState<RssFeed | null>(series.rssFeed ?? null)
  const [rssFeedModalOpen, setRssFeedModalOpen] = useState(false)

  useEffect(() => {
    setRssFeed(series.rssFeed ?? null)
  }, [series.rssFeed])

  const handleRssFeedOpen = useCallback(
    (data: RssFeed) => {
      if (data.entityId === series.id) setRssFeed(data)
    },
    [series.id]
  )

  const handleRssFeedClosed = useCallback(
    (data: RssFeed) => {
      if (data.entityId === series.id) setRssFeed(null)
    },
    [series.id]
  )

  useSocketEvent<RssFeed>('rss_feed_open', handleRssFeedOpen, [series.id])
  useSocketEvent<RssFeed>('rss_feed_closed', handleRssFeedClosed, [series.id])

  useLayoutEffect(() => {
    setDetailToolbarTitle(series.name)

    return () => {
      setDetailToolbarTitle(null)
      setContextMenuItems([])
    }
  }, [series.name, setContextMenuItems, setDetailToolbarTitle])

  const openRssModal = useCallback(() => {
    setRssFeedModalOpen(true)
  }, [])

  const reAddSeriesToContinueListening = useCallback(() => {
    if (isReaddingSeries) return

    startReaddSeriesTransition(async () => {
      try {
        await readdSeriesToContinueListeningAction(series.id)
        showToast(t('ToastItemUpdateSuccess'), { type: 'success' })
      } catch (error) {
        console.error('Failed to re-add series to continue listening', error)
        showToast(t('ToastFailedToUpdate'), { type: 'error' })
      }
    })
  }, [isReaddingSeries, series.id, showToast, t])

  const openMarkSeriesFinishedConfirm = useCallback(() => {
    if (isMarkingSeriesFinished || seriesLibraryItemIds.length === 0) return
    setMarkSeriesConfirmOpen(true)
  }, [isMarkingSeriesFinished, seriesLibraryItemIds.length])

  const confirmMarkSeriesFinished = useCallback(() => {
    if (isMarkingSeriesFinished || seriesLibraryItemIds.length === 0) return

    const newIsFinished = !isSeriesFinished

    startMarkSeriesFinishedTransition(async () => {
      try {
        await markSeriesFinishedAction(
          library.id,
          series.id,
          seriesLibraryItemIds.map((libraryItemId) => ({
            libraryItemId,
            isFinished: newIsFinished
          }))
        )

        showToast(t('ToastSeriesUpdateSuccess'), { type: 'success' })
        setMarkSeriesConfirmOpen(false)
      } catch (error) {
        console.error('Failed to batch update series finished state', error)
        showToast(t('ToastSeriesUpdateFailed'), { type: 'error' })
      }
    })
  }, [isMarkingSeriesFinished, isSeriesFinished, library.id, series.id, seriesLibraryItemIds, showToast, t])

  const handleToolbarMenuAction = useCallback(
    (action: string) => {
      if (action === 'openRssFeed') {
        openRssModal()
      } else if (action === 'reAddSeriesToContinueListening') {
        reAddSeriesToContinueListening()
      } else if (action === 'show-subtitles') {
        updateSetting('showSubtitles', true)
      } else if (action === 'hide-subtitles') {
        updateSetting('showSubtitles', false)
      } else if (action === 'collapse-sub-series') {
        updateSetting('collapseBookSeries', true)
      } else if (action === 'expand-sub-series') {
        updateSetting('collapseBookSeries', false)
      } else if (action === 'mark-series-finished') {
        openMarkSeriesFinishedConfirm()
      }
    },
    [openMarkSeriesFinishedConfirm, openRssModal, reAddSeriesToContinueListening, updateSetting]
  )

  useEffect(() => {
    const menuItems: { text: string; action: string }[] = []

    if (seriesLibraryItemIds.length > 0) {
      menuItems.push({
        text: t(isSeriesFinished ? 'MessageMarkAsNotFinished' : 'MessageMarkAsFinished'),
        action: 'mark-series-finished'
      })
    }

    if (userIsAdminOrUp || rssFeed) {
      menuItems.push({ text: t('LabelOpenRSSFeed'), action: 'openRssFeed' })
    }

    if (isSeriesRemovedFromContinueListening) {
      menuItems.push({ text: t('LabelReAddSeriesToContinueListening'), action: 'reAddSeriesToContinueListening' })
    }

    if (library.mediaType === 'book') {
      menuItems.push({
        text: t(showSubtitles ? 'LabelHideSubtitles' : 'LabelShowSubtitles'),
        action: showSubtitles ? 'hide-subtitles' : 'show-subtitles'
      })
      menuItems.push({
        text: t(collapseBookSeries ? 'LabelExpandSubSeries' : 'LabelCollapseSubSeries'),
        action: collapseBookSeries ? 'expand-sub-series' : 'collapse-sub-series'
      })
    }

    setContextMenuItems(menuItems)
  }, [
    collapseBookSeries,
    isSeriesFinished,
    isSeriesRemovedFromContinueListening,
    library.mediaType,
    rssFeed,
    seriesLibraryItemIds.length,
    setContextMenuItems,
    showSubtitles,
    t,
    userIsAdminOrUp
  ])

  useEffect(() => {
    setContextMenuActionHandler(handleToolbarMenuAction)
    return () => setContextMenuActionHandler(() => {})
  }, [handleToolbarMenuAction, setContextMenuActionHandler])

  const rssModalEntity = useMemo(
    () => ({
      id: series.id,
      name: series.name,
      type: 'series' as const,
      feed: rssFeed
    }),
    [rssFeed, series.id, series.name]
  )

  return (
    <div className="h-full w-full">
      {/* The reading order and placeholder panels go in the bookshelf's footer
          slot rather than after it: the bookshelf owns the scroll container,
          and its shelves are virtualized and absolutely positioned, so entries
          cannot be interleaved with the books. */}
      {readingOrder && (
        <BookshelfClient
          key={gridVersion}
          entityType="items"
          queryOverride={seriesBooksQuery}
          registerToolbar={false}
          header={
            <SeriesReadingOrderHeader
              seriesName={series.name}
              order={readingOrder}
              onOrderChange={changeReadingOrder}
              storedOrders={readingOrderData?.storedOrders ?? null}
              canEdit={userCanUpdate}
              onEdit={() => setEditOrderOpen(true)}
            />
          }
          footer={
            <>
              <SeriesReadingOrder libraryId={library.id} entries={readingOrderData?.entries ?? []} hasStories={!!readingOrderData?.hasStories} />
              <SeriesPlaceholders seriesId={series.id} onPromoted={() => router.refresh()} onChanged={() => setReadingOrderReloadKey((key) => key + 1)} />
            </>
          }
        />
      )}

      {editableOrder && (
        <SeriesReadingOrderEditModal
          isOpen={editOrderOpen}
          onClose={() => setEditOrderOpen(false)}
          seriesId={series.id}
          orderType={editableOrder}
          isStored={!!readingOrderData?.storedOrders?.includes(editableOrder)}
          onChanged={() => {
            setReadingOrderReloadKey((key) => key + 1)
            setGridVersion((version) => version + 1)
          }}
        />
      )}

      <RssFeedOpenCloseModal
        isOpen={rssFeedModalOpen}
        onClose={() => setRssFeedModalOpen(false)}
        entity={rssModalEntity}
        onFeedChange={(feed) => {
          setRssFeed(feed)
          router.refresh()
        }}
      />

      <ConfirmDialog
        isOpen={markSeriesConfirmOpen}
        message={t(isSeriesFinished ? 'MessageConfirmMarkSeriesNotFinished' : 'MessageConfirmMarkSeriesFinished')}
        processing={isMarkingSeriesFinished}
        onClose={() => setMarkSeriesConfirmOpen(false)}
        onConfirm={confirmMarkSeriesFinished}
      />
    </div>
  )
}
