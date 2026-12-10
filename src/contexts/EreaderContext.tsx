'use client'

import EreaderOverlay from '@/components/ereader/EreaderOverlay'
import { useUser } from '@/contexts/UserContext'
import type { SyncPosition } from '@/lib/syncMap'
import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react'

export interface OpenEreaderParams {
  libraryItemId: string
  title: string
  ebookFormat: string
  epubsAllowScriptedContent: boolean
  /** When set, load this specific ebook file instead of the primary ebook */
  fileId?: string
  /** When false, open without resuming saved progress (defaults to true) */
  keepProgress?: boolean
  /** Open the EPUB at this place (from a sync map) instead of resuming saved progress */
  startAt?: SyncPosition
}

interface EreaderSession extends OpenEreaderParams {
  /** Snapshot at open time so progress saves do not re-trigger the reader. */
  savedEbookLocation?: string | number
  savedEbookProgress?: number
}

interface EreaderContextType {
  openEreader: (params: OpenEreaderParams) => void
  closeEreader: () => void
  /** The open reader, if any. Shown by EreaderOverlayHost. */
  session: EreaderSession | null
}

const EreaderContext = createContext<EreaderContextType | undefined>(undefined)

export function EreaderProvider({ children }: { children: ReactNode }) {
  const { userMediaProgress } = useUser()
  const [session, setSession] = useState<EreaderSession | null>(null)

  const openEreader = useCallback(
    (params: OpenEreaderParams) => {
      const keepProgress = params.keepProgress !== false
      const progress = keepProgress ? userMediaProgress.getForLibraryItem(params.libraryItemId) : undefined
      setSession({
        ...params,
        keepProgress,
        savedEbookLocation: keepProgress ? progress?.ebookLocation : undefined,
        savedEbookProgress: keepProgress ? progress?.ebookProgress : undefined
      })
    },
    [userMediaProgress]
  )

  const closeEreader = useCallback(() => {
    setSession(null)
  }, [])

  const value = useMemo(
    () => ({
      openEreader,
      closeEreader,
      session
    }),
    [openEreader, closeEreader, session]
  )

  return <EreaderContext.Provider value={value}>{children}</EreaderContext.Provider>
}

/**
 * Shows the open reader. Rendered inside MediaProvider (the reader uses the
 * player), while EreaderProvider sits outside it so the player can open the
 * reader too ("Read from here").
 */
export function EreaderOverlayHost() {
  const { session, closeEreader } = useEreader()
  if (!session) return null
  return (
    <EreaderOverlay
      isOpen
      libraryItemId={session.libraryItemId}
      title={session.title}
      ebookFormat={session.ebookFormat}
      epubsAllowScriptedContent={session.epubsAllowScriptedContent}
      fileId={session.fileId}
      keepProgress={session.keepProgress !== false}
      savedEbookLocation={session.savedEbookLocation}
      savedEbookProgress={session.savedEbookProgress}
      startAt={session.startAt}
      onClose={closeEreader}
    />
  )
}

export function useEreader() {
  const context = useContext(EreaderContext)
  if (context === undefined) {
    throw new Error('useEreader must be used within an EreaderProvider')
  }
  return context
}
