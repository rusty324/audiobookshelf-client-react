'use client'

import { shiftChapterStartAction, updateChaptersAction } from '@/app/actions/chapterActions'
import Modal from '@/components/modals/Modal'
import ModalOuterContent from '@/components/modals/ModalOuterContent'
import Btn from '@/components/ui/Btn'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { secondsToTimestamp } from '@/lib/datefns'
import { mergeClasses } from '@/lib/merge-classes'
import type { Chapter } from '@/types/api'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'

interface SetChapterStartModalProps {
  isOpen: boolean
  libraryItemId: string
  chapters: Chapter[]
  currentChapter: Chapter | null
  /** Playback position in seconds when the button was pressed */
  capturedTime: number
  zIndexClass?: string
  onClose: () => void
}

interface LastChange {
  previousChapters: Chapter[]
  message: string
}

const roundMs = (seconds: number) => Math.round(seconds * 1000) / 1000

/** Time with milliseconds, so the time shown is the time saved */
function preciseTimestamp(seconds: number) {
  const whole = Math.floor(seconds)
  const ms = Math.round((seconds - whole) * 1000)
  return `${secondsToTimestamp(whole)}.${String(ms).padStart(3, '0')}`
}

function formatDelta(delta: number) {
  const sign = delta > 0 ? '+' : '-'
  const abs = Math.abs(delta)
  if (abs < 60) return `${sign}${abs.toFixed(abs < 10 ? 1 : 0)}s`
  return `${sign}${secondsToTimestamp(abs)}`
}

/**
 * Picks a chapter to start at the time the player's "set chapter start"
 * button was pressed. The server moves that chapter and every later one by
 * the same amount; the rules here only mirror the server's, to grey out the
 * choices it would refuse.
 */
export default function SetChapterStartModal({
  isOpen,
  libraryItemId,
  chapters,
  currentChapter,
  capturedTime,
  zIndexClass,
  onClose
}: SetChapterStartModalProps) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const listRef = useRef<HTMLDivElement>(null)
  const [isSaving, startSaving] = useTransition()
  const [lastChange, setLastChange] = useState<LastChange | null>(null)

  // Each opening is a new capture; an earlier change's Undo no longer applies
  useEffect(() => {
    if (!isOpen) return
    setLastChange(null)
    requestAnimationFrame(() => {
      listRef.current?.querySelector('[data-current="true"]')?.scrollIntoView({ behavior: 'instant', block: 'center' })
    })
  }, [isOpen])

  const rows = useMemo(() => {
    const last = chapters[chapters.length - 1]
    return chapters.map((chapter, index) => {
      const delta = roundMs(capturedTime - chapter.start)
      let disabledReason = ''
      if (index === 0) {
        disabledReason = t('MessageSetChapterStartFirst')
      } else if (capturedTime <= chapters[index - 1].start) {
        disabledReason = t('MessageSetChapterStartBeforePrevious', { 0: chapters[index - 1].title })
      } else if (last && last.start + delta >= last.end) {
        disabledReason = t('MessageSetChapterStartPastEnd')
      } else if (delta === 0) {
        disabledReason = t('MessageSetChapterStartAlready')
      }
      return { chapter, index, delta, disabledReason }
    })
  }, [capturedTime, chapters, t])

  const apply = (index: number, title: string) => {
    startSaving(async () => {
      try {
        const result = await shiftChapterStartAction(libraryItemId, index, capturedTime)
        if ('error' in result) {
          showToast(result.error, { type: 'error' })
          return
        }
        // The player's chapters update from the item_updated socket event
        setLastChange({
          previousChapters: result.previousChapters,
          message: t('ToastChapterStartSetWithLater', { 0: title, 1: preciseTimestamp(capturedTime), 2: formatDelta(result.delta) })
        })
      } catch (error) {
        console.error('Failed to set chapter start', error)
        showToast(t('ToastChapterStartSetFailed'), { type: 'error' })
      }
    })
  }

  const undo = () => {
    if (!lastChange) return
    const previousChapters = lastChange.previousChapters
    startSaving(async () => {
      try {
        await updateChaptersAction(libraryItemId, previousChapters)
        setLastChange(null)
        showToast(t('ToastChapterStartUndone'), { type: 'success' })
      } catch (error) {
        console.error('Failed to undo chapter change', error)
        showToast(t('ToastChapterStartSetFailed'), { type: 'error' })
      }
    })
  }

  const currentChapterId = currentChapter?.id ?? -1

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass={zIndexClass}
      outerContent={<ModalOuterContent>{t('HeaderSetChapterStart')}</ModalOuterContent>}
      className="overflow-hidden sm:max-w-lg md:max-w-lg lg:max-w-lg"
    >
      <div className="flex max-h-[80vh] flex-col" aria-busy={isSaving || undefined}>
        <div className="border-border shrink-0 border-b px-4 py-3">
          <p className="text-foreground-muted text-sm">{t('MessageSetChapterStartHelp', { 0: preciseTimestamp(capturedTime) })}</p>
          {lastChange && (
            <div className="bg-success/15 mt-3 flex items-center gap-3 rounded px-3 py-2">
              <p className="grow text-sm" role="status">
                {lastChange.message}
              </p>
              <Btn size="small" disabled={isSaving} onClick={undo}>
                {t('ButtonUndo')}
              </Btn>
            </div>
          )}
        </div>
        <div ref={listRef} className="h-full w-full overflow-x-hidden overflow-y-auto">
          {rows.map(({ chapter, index, delta, disabledReason }) => {
            const isCurrentChapter = chapter.id === currentChapterId
            return (
              <button
                key={chapter.id}
                type="button"
                disabled={!!disabledReason || isSaving}
                title={disabledReason || undefined}
                data-current={isCurrentChapter}
                onClick={() => apply(index, chapter.title)}
                className={mergeClasses(
                  'relative flex w-full items-center gap-3 px-4 py-3 text-left',
                  disabledReason ? 'cursor-not-allowed opacity-50' : 'hover:bg-bg-hover focus-visible:bg-bg-hover cursor-pointer focus:outline-none'
                )}
              >
                {isCurrentChapter && <div className="bg-success absolute inset-s-0 top-0 h-full w-1" />}
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="text-foreground truncate text-sm font-medium">
                    {chapter.title}
                  </p>
                  {disabledReason && <p className="text-foreground-muted truncate text-xs">{disabledReason}</p>}
                </div>
                <span className="text-foreground-muted shrink-0 font-mono text-xs sm:text-sm">{secondsToTimestamp(chapter.start)}</span>
                <span className={mergeClasses('w-16 shrink-0 text-end font-mono text-xs sm:text-sm', delta > 0 ? 'text-warning' : 'text-info')}>
                  {disabledReason ? '' : formatDelta(delta)}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}
