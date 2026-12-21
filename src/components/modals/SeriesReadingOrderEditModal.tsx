'use client'

import { deleteSeriesReadingOrderAction, fetchSeriesReadingOrderAction, saveSeriesReadingOrderAction } from '@/app/actions/anthologyStoryActions'
import Modal from '@/components/modals/Modal'
import ModalFooter from '@/components/modals/ModalFooter'
import ModalOuterContent from '@/components/modals/ModalOuterContent'
import Btn from '@/components/ui/Btn'
import ConfirmDialog from '@/components/widgets/ConfirmDialog'
import SortableList from '@/components/widgets/SortableList'
import { seriesReadingOrderEntryIcon, seriesReadingOrderEntryKey, seriesReadingOrderEntryRef } from '@/components/widgets/SeriesReadingOrder'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { secondsToTimestamp } from '@/lib/datefns'
import { DRAG_HANDLE_COARSE_POINTER_MIN_TOUCH, DRAG_HANDLE_GRAB_CURSOR } from '@/lib/dragHandleClasses'
import { mergeClasses } from '@/lib/merge-classes'
import type { SeriesReadingOrderEntry, SeriesReadingOrderType, StoredSeriesReadingOrderType } from '@/types/api'
import { useCallback, useEffect, useState, useTransition } from 'react'

interface SeriesReadingOrderEditModalProps {
  isOpen: boolean
  onClose: () => void
  seriesId: string
  orderType: StoredSeriesReadingOrderType
  /** Whether this order has been saved before, which offers clearing it */
  isStored: boolean
  /** After a save or clear */
  onChanged: () => void
}

type SortableEntry = SeriesReadingOrderEntry & { id: string }

const toSortable = (entries: SeriesReadingOrderEntry[]): SortableEntry[] => entries.map((entry) => ({ ...entry, id: seriesReadingOrderEntryKey(entry) }))

/**
 * Arrange a series' chronological or custom order by dragging. Holds every
 * entry the series has, books, anthology stories and missing-book
 * placeholders, so a novella can sit between two books even though the book
 * grid only shows the books.
 */
export default function SeriesReadingOrderEditModal({ isOpen, onClose, seriesId, orderType, isStored, onChanged }: SeriesReadingOrderEditModalProps) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const [entries, setEntries] = useState<SortableEntry[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  const loadOrder = useCallback(
    async (order: SeriesReadingOrderType) => {
      setIsLoading(true)
      try {
        const data = await fetchSeriesReadingOrderAction(seriesId, order)
        setEntries(toSortable(data.entries ?? []))
      } catch (error) {
        console.error('Failed to load series reading order', error)
        showToast(t('MessageFailedToLoadData'), { type: 'error' })
      } finally {
        setIsLoading(false)
      }
    },
    [seriesId, showToast, t]
  )

  // Open on the saved order, or series order when there is none yet
  useEffect(() => {
    if (!isOpen) return
    setIsDirty(false)
    void loadOrder(orderType)
  }, [isOpen, orderType, loadOrder])

  const startFrom = (order: SeriesReadingOrderType) => {
    setIsDirty(true)
    void loadOrder(order)
  }

  const handleSave = () => {
    startTransition(async () => {
      try {
        await saveSeriesReadingOrderAction(seriesId, orderType, entries.map(seriesReadingOrderEntryRef))
        showToast(t('ToastReadingOrderSaved'), { type: 'success' })
        onChanged()
        onClose()
      } catch (error) {
        console.error('Failed to save series reading order', error)
        showToast(t('ToastReadingOrderSaveFailed'), { type: 'error' })
      }
    })
  }

  const handleClear = () => {
    startTransition(async () => {
      try {
        await deleteSeriesReadingOrderAction(seriesId, orderType)
        setConfirmClearOpen(false)
        onChanged()
        onClose()
      } catch (error) {
        console.error('Failed to clear series reading order', error)
        showToast(t('ToastReadingOrderSaveFailed'), { type: 'error' })
      }
    })
  }

  const title = t(orderType === 'chronological' ? 'HeaderEditChronologicalOrder' : 'HeaderEditCustomOrder')
  const busy = isPending || isLoading

  return (
    <>
      <Modal isOpen={isOpen} onClose={onClose} processing={isPending} outerContent={<ModalOuterContent>{title}</ModalOuterContent>} className="max-w-2xl">
        <div className="flex max-h-[85vh] flex-col">
          <div className="space-y-3 px-4 pt-4 sm:px-6">
            <p className="text-foreground-muted text-sm">{t('MessageReadingOrderEditHelp')}</p>
            <div className="flex flex-wrap gap-2">
              <Btn size="small" disabled={busy} onClick={() => startFrom('series')}>
                {t('ButtonStartFromSeriesOrder')}
              </Btn>
              <Btn size="small" disabled={busy} onClick={() => startFrom('publication')}>
                {t('ButtonStartFromPublicationOrder')}
              </Btn>
            </div>
          </div>

          <div className="min-h-0 overflow-x-hidden overflow-y-auto px-4 py-4 sm:px-6">
            <SortableList
              items={entries}
              disabled={busy}
              itemClassName="border border-border first:rounded-t-md last:rounded-b-md"
              onSortEnd={(sorted) => {
                setEntries(sorted)
                setIsDirty(true)
              }}
              renderItem={(entry, index, dragHandle) => (
                <div className={mergeClasses('flex w-full items-center py-1.5 pe-3', entry.type === 'placeholder' && 'opacity-60')}>
                  <div
                    ref={dragHandle.setActivatorNodeRef}
                    className={mergeClasses('flex w-10 shrink-0 items-center justify-center', DRAG_HANDLE_GRAB_CURSOR, DRAG_HANDLE_COARSE_POINTER_MIN_TOUCH)}
                    {...dragHandle.attributes}
                    {...dragHandle.listeners}
                  >
                    <span className="material-symbols text-foreground-subdued hover:text-foreground text-lg leading-none">menu</span>
                  </div>
                  <p className="text-foreground-muted w-8 shrink-0 text-center font-mono text-sm">{index + 1}</p>
                  <span className="material-symbols text-foreground-muted shrink-0 px-1 text-lg" aria-hidden="true">
                    {seriesReadingOrderEntryIcon[entry.type]}
                  </span>
                  <div className="min-w-0 grow px-2">
                    <p className="truncate">{entry.title}</p>
                    {entry.type === 'story' && (
                      <p className="text-foreground-muted truncate text-xs">
                        {t(entry.kind === 'boxSet' ? 'LabelBookInBoxSet' : 'LabelStoryInBook', { 0: entry.bookTitle, 1: secondsToTimestamp(entry.startTime) })}
                      </p>
                    )}
                    {entry.type === 'placeholder' && <p className="text-foreground-muted truncate text-xs">{t('LabelNotInLibrary')}</p>}
                  </div>
                  <p className="text-foreground-muted shrink-0 font-mono text-xs">{entry.sequence ? `#${entry.sequence}` : ''}</p>
                </div>
              )}
            />
          </div>

          <ModalFooter
            shadow
            destructive={isStored ? { label: t('ButtonClearOrder'), onClick: () => setConfirmClearOpen(true), disabled: busy } : undefined}
            secondary={{ label: t('ButtonCancel'), onClick: onClose, disabled: isPending }}
            primary={{ label: t('ButtonSave'), onClick: handleSave, disabled: busy || (isStored && !isDirty) || entries.length === 0 }}
          />
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={confirmClearOpen}
        message={t('MessageConfirmClearReadingOrder')}
        yesButtonText={t('ButtonClearOrder')}
        yesButtonClassName="bg-error text-error-foreground"
        processing={isPending}
        onClose={() => setConfirmClearOpen(false)}
        onConfirm={handleClear}
      />
    </>
  )
}
