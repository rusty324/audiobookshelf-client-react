'use client'

import { useGlobalToast } from '@/contexts/ToastContext'
import { useMediaContext } from '@/contexts/MediaContext'
import { useUser } from '@/contexts/UserContext'
import type { PlayerHandler } from '@/hooks/usePlayerHandler'
import { usePlayerChapterQueueNavigation } from '@/hooks/usePlayerChapterQueueNavigation'
import { useSleepTimer } from '@/hooks/useSleepTimer'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { LibraryItem, PlayerState } from '@/types/api'
import { useCallback, useMemo, useState } from 'react'
import { getAutoRewindTarget } from '@/lib/player/sleepTimerUtils'

export function usePlayerControlsState(playerHandler: PlayerHandler, streamLibraryItem: LibraryItem) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const { getBookmarksForLibraryItem, userCanUpdate } = useUser()
  const { playerQueueItems } = useMediaContext()
  const {
    handleNext: handleNextChapter,
    handlePrevious: handlePreviousChapter,
    hasNextItemInQueue,
    hasPreviousItemInQueue,
    isPodcast,
    chapters
  } = usePlayerChapterQueueNavigation(playerHandler, streamLibraryItem)

  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false)
  const [isChaptersModalOpen, setIsChaptersModalOpen] = useState(false)
  const [isBookmarksModalOpen, setIsBookmarksModalOpen] = useState(false)
  const [isSleepTimerModalOpen, setIsSleepTimerModalOpen] = useState(false)
  const [isQueueModalOpen, setIsQueueModalOpen] = useState(false)
  const [bookmarkCurrentTime, setBookmarkCurrentTime] = useState(0)
  const [isSetChapterStartModalOpen, setIsSetChapterStartModalOpen] = useState(false)
  const [setChapterStartTime, setSetChapterStartTime] = useState(0)

  const { jumpBackward, jumpForward, playPause, seek, pause, getCurrentTime } = playerHandler.controls
  const { nextChapter, previousChapter, currentChapter, playerState, settings } = playerHandler.state

  const handleSleepTimerEnd = useCallback(() => {
    // The timer usually expires after you have already drifted off, so back up
    // a little rather than resuming exactly where playback stopped. Runs after
    // useSleepTimer has paused the player.
    const rewindAmount = settings.sleepTimerAutoRewindAmount
    const rewindTarget = getAutoRewindTarget(getCurrentTime(), rewindAmount)
    if (rewindTarget !== null) {
      seek(rewindTarget)
      showToast(t('ToastSleepTimerDoneRewound', { seconds: rewindAmount }), { type: 'info' })
      return
    }

    showToast(t('ToastSleepTimerDone'), { type: 'info' })
  }, [getCurrentTime, seek, settings.sleepTimerAutoRewindAmount, showToast, t])

  const sleepTimer = useSleepTimer({
    pause,
    currentChapter,
    playbackRate: settings.playbackRate,
    onTimerEnd: handleSleepTimerEnd
  })

  const libraryItemId = streamLibraryItem.id
  const bookmarks = useMemo(() => getBookmarksForLibraryItem(libraryItemId), [libraryItemId, getBookmarksForLibraryItem])

  const isPlaying = playerState === PlayerState.PLAYING
  const isLoading = playerState === PlayerState.LOADING

  const getJumpTooltipText = (prefix: string, jumpTime: number) => {
    const timeText = jumpTime <= 60 ? t('LabelTimeDurationXSeconds', { 0: jumpTime }) : t('LabelTimeDurationXMinutes', { 0: jumpTime / 60 })
    return `${prefix} - ${timeText}`
  }

  const jumpBackwardTooltipText = getJumpTooltipText(t('ButtonJumpBackward'), settings.jumpBackwardAmount)
  const jumpForwardTooltipText = getJumpTooltipText(t('ButtonJumpForward'), settings.jumpForwardAmount)
  const hasNext = !!nextChapter || hasNextItemInQueue
  const nextButtonTooltipText = hasNextItemInQueue && !nextChapter ? t('ButtonNextItemInQueue') : t('ButtonNextChapter')
  const previousButtonTooltipText = hasPreviousItemInQueue && !previousChapter ? t('ButtonPreviousItemInQueue') : t('ButtonPreviousChapter')

  const openBookmarksModal = useCallback(() => {
    setBookmarkCurrentTime(getCurrentTime())
    setIsBookmarksModalOpen(true)
  }, [getCurrentTime])

  // Books with more than one chapter (the first can't move), for users who
  // may edit chapters
  const canSetChapterStart = !isPodcast && userCanUpdate && chapters.length > 1

  const openSetChapterStartModal = useCallback(() => {
    // The time when the button is pressed, not when a chapter is picked:
    // playback keeps going while the picker is open
    setSetChapterStartTime(getCurrentTime())
    setIsSetChapterStartModalOpen(true)
  }, [getCurrentTime])

  const closeAllModals = useCallback(() => {
    setIsSettingsModalOpen(false)
    setIsChaptersModalOpen(false)
    setIsBookmarksModalOpen(false)
    setIsSleepTimerModalOpen(false)
    setIsQueueModalOpen(false)
    setIsSetChapterStartModalOpen(false)
  }, [])

  const isAnyModalOpen =
    isSettingsModalOpen || isChaptersModalOpen || isBookmarksModalOpen || isSleepTimerModalOpen || isQueueModalOpen || isSetChapterStartModalOpen

  return {
    playerHandler,
    streamLibraryItem,
    isPodcast,
    chapters,
    bookmarks,
    isPlaying,
    isLoading,
    hasNext,
    handleNextChapter,
    handlePreviousChapter,
    jumpBackward,
    jumpForward,
    playPause,
    seek,
    jumpBackwardTooltipText,
    jumpForwardTooltipText,
    nextButtonTooltipText,
    previousButtonTooltipText,
    isSettingsModalOpen,
    setIsSettingsModalOpen,
    isChaptersModalOpen,
    setIsChaptersModalOpen,
    isBookmarksModalOpen,
    setIsBookmarksModalOpen,
    isSleepTimerModalOpen,
    setIsSleepTimerModalOpen,
    isQueueModalOpen,
    setIsQueueModalOpen,
    bookmarkCurrentTime,
    openBookmarksModal,
    canSetChapterStart,
    isSetChapterStartModalOpen,
    setIsSetChapterStartModalOpen,
    setChapterStartTime,
    openSetChapterStartModal,
    closeAllModals,
    isAnyModalOpen,
    playerQueueItems,
    sleepTimer,
    t
  }
}

export type PlayerControlsState = ReturnType<typeof usePlayerControlsState>
