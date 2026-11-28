'use client'

import { recordPlaybackEventsAction } from '@/app/actions/playbackActions'
import type { PlaybackEventSubmission } from '@/types/api'
import { useCallback, useEffect, useRef } from 'react'

/** How often buffered events are flushed while playing. */
const FLUSH_INTERVAL_MS = 15000

/** Upper bound on the buffer so repeated flush failures cannot grow it without limit. */
const MAX_BUFFERED_EVENTS = 100

interface UsePlaybackEventLogOptions {
  /** Returns the open playback session id, or null when there is none. */
  getSessionId: () => string | null
}

export interface UsePlaybackEventLogReturn {
  /** Buffer an event. Flushed on a timer, on pause, and when the player closes. */
  queueEvent: (eventType: PlaybackEventSubmission['eventType'], currentTime: number, fromTime?: number | null) => void
  /** Send anything buffered. Safe to call when the buffer is empty. */
  flushEvents: () => void
  startFlushInterval: () => void
  stopFlushInterval: () => void
  /** Drop buffered events without sending, for teardown. */
  resetEvents: () => void
}

/**
 * Buffers playback actions for the per-item listening log.
 *
 * Events are batched rather than sent individually so that scrubbing costs one
 * request instead of one per tick. The log is supplementary, so a failed flush
 * is logged and retried once with the next flush, never surfaced.
 */
export function usePlaybackEventLog({ getSessionId }: UsePlaybackEventLogOptions): UsePlaybackEventLogReturn {
  const bufferRef = useRef<PlaybackEventSubmission[]>([])
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  /** Events from a flush that failed once already; a second failure drops them. */
  const retriedRef = useRef<Set<PlaybackEventSubmission>>(new Set())

  const flushEvents = useCallback(() => {
    const sessionId = getSessionId()
    if (!sessionId || !bufferRef.current.length) return

    const events = bufferRef.current
    bufferRef.current = []

    void recordPlaybackEventsAction(sessionId, events)
      .then(() => {
        for (const event of events) retriedRef.current.delete(event)
      })
      .catch((error) => {
        // One blip (a dropped connection, a server restart) used to lose the
        // whole batch. Put back what has not been retried yet, ahead of
        // anything queued since, so the next flush sends it in order. Events
        // that already had their retry are dropped: the log is supplementary.
        // A batch from a session that has since closed is dropped too: the
        // next flush would send it under the new session's id.
        const sameSession = getSessionId() === sessionId
        const again = sameSession ? events.filter((event) => !retriedRef.current.has(event)) : []
        for (const event of again) retriedRef.current.add(event)
        for (const event of events) if (!again.includes(event)) retriedRef.current.delete(event)
        bufferRef.current = [...again, ...bufferRef.current].slice(-MAX_BUFFERED_EVENTS)
        console.error(`[usePlaybackEventLog] Failed to send playback events (${again.length ? 'will retry once' : 'dropped'})`, error)
      })
  }, [getSessionId])

  const queueEvent = useCallback(
    (eventType: PlaybackEventSubmission['eventType'], currentTime: number, fromTime: number | null = null) => {
      if (!getSessionId() || !Number.isFinite(currentTime)) return

      bufferRef.current.push({
        eventType,
        currentTime,
        fromTime: Number.isFinite(fromTime) ? fromTime : null,
        createdAt: Date.now()
      })

      if (bufferRef.current.length > MAX_BUFFERED_EVENTS) {
        bufferRef.current = bufferRef.current.slice(-MAX_BUFFERED_EVENTS)
      }
    },
    [getSessionId]
  )

  const stopFlushInterval = useCallback(() => {
    if (flushTimerRef.current) {
      clearInterval(flushTimerRef.current)
      flushTimerRef.current = null
    }
  }, [])

  const startFlushInterval = useCallback(() => {
    stopFlushInterval()
    flushTimerRef.current = setInterval(() => {
      flushEvents()
    }, FLUSH_INTERVAL_MS)
  }, [flushEvents, stopFlushInterval])

  const resetEvents = useCallback(() => {
    stopFlushInterval()
    bufferRef.current = []
    retriedRef.current.clear()
  }, [stopFlushInterval])

  // Up to FLUSH_INTERVAL_MS of events sat in the buffer when the tab was
  // closed or put in the background, and were lost. Send them as the page
  // goes away; best effort, since the browser may not let the request finish.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushEvents()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flushEvents)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flushEvents)
    }
  }, [flushEvents])

  // Never leave a timer running behind an unmounted player
  useEffect(() => stopFlushInterval, [stopFlushInterval])

  return { queueEvent, flushEvents, startFlushInterval, stopFlushInterval, resetEvents }
}
