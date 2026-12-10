'use client'

import { cancelSyncMapAction, deleteSyncMapAction, fetchSyncMapStatusAction, generateSyncMapAction, uploadSyncMapAction } from '@/app/actions/syncMapActions'
import Btn from '@/components/ui/Btn'
import FileInput from '@/components/ui/FileInput'
import CollapsibleSection from '@/components/widgets/CollapsibleSection'
import ConfirmDialog from '@/components/widgets/ConfirmDialog'
import { useSocketEvent } from '@/contexts/SocketContext'
import { useTasks } from '@/contexts/TasksContext'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { invalidateSyncMap } from '@/hooks/useSyncMap'
import type { SyncMapStatusResponse } from '@/types/api'
import { useCallback, useEffect, useState } from 'react'

const SYNC_TASK_ACTION = 'sync-ebook'
/** Fallback while a job is active, in case a socket event is missed */
const JOB_POLL_MS = 10 * 1000
/** The server accepts at most 10 MB of JSON; real maps are well under 1 MB */
const MAX_MAP_BYTES = 10 * 1024 * 1024

interface SyncMapPanelProps {
  libraryItemId: string
}

/**
 * The state of the book's ebook/audiobook sync. Everyone sees it once a map
 * exists (and a warning when it may be out of date); admins can also make,
 * cancel and remove it. Renders nothing for others when there is no map.
 */
export default function SyncMapPanel({ libraryItemId }: SyncMapPanelProps) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const { getTasksByLibraryItemId, getTaskProgress } = useTasks()
  const [status, setStatus] = useState<SyncMapStatusResponse | null>(null)
  const [expanded, setExpanded] = useState(true)
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)

  const reload = useCallback(() => {
    invalidateSyncMap(libraryItemId)
    return fetchSyncMapStatusAction(libraryItemId)
      .then(setStatus)
      .catch((error) => console.error('Failed to load sync map status', error))
  }, [libraryItemId])

  useEffect(() => {
    void reload()
  }, [reload])

  const syncTask = getTasksByLibraryItemId(libraryItemId).find((task) => task.action === SYNC_TASK_ACTION)
  const taskFinished = !!syncTask?.isFinished
  useEffect(() => {
    // The job ended (made the map, failed or was canceled): the status has changed
    if (taskFinished) void reload()
  }, [taskFinished, reload])

  useSocketEvent<{ libraryItemId: string }>(
    'sync_map_ready',
    (data) => {
      if (data.libraryItemId === libraryItemId) void reload()
    },
    [libraryItemId, reload]
  )

  const jobActive = !!status?.job
  useEffect(() => {
    if (!jobActive) return
    const timer = setInterval(() => void reload(), JOB_POLL_MS)
    return () => clearInterval(timer)
  }, [jobActive, reload])

  const handleGenerate = useCallback(async () => {
    setBusy(true)
    try {
      const result = await generateSyncMapAction(libraryItemId)
      if ('error' in result) showToast(result.error, { type: 'error' })
      else showToast(t('ToastSyncMapStarted'), { type: 'success' })
      await reload()
    } catch (error) {
      console.error('Failed to start the sync', error)
      showToast(t('ToastFailedToUpdate'), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }, [libraryItemId, reload, showToast, t])

  const handleCancel = useCallback(async () => {
    setBusy(true)
    try {
      const failure = await cancelSyncMapAction(libraryItemId)
      if (failure) showToast(failure.error, { type: 'error' })
      await reload()
    } catch (error) {
      console.error('Failed to cancel the sync', error)
      showToast(t('ToastFailedToUpdate'), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }, [libraryItemId, reload, showToast, t])

  const handleUpload = useCallback(
    async (file: File) => {
      if (file.size > MAX_MAP_BYTES) {
        showToast(t('ToastSyncMapInvalidFile'), { type: 'error' })
        return
      }
      setBusy(true)
      try {
        const text = await file.text()
        try {
          JSON.parse(text)
        } catch {
          showToast(t('ToastSyncMapInvalidFile'), { type: 'error' })
          return
        }
        const result = await uploadSyncMapAction(libraryItemId, text)
        // The server's reason (wrong book, wrong length, ...) is more useful than a generic failure
        if ('error' in result) showToast(result.error, { type: 'error' })
        else showToast(t('ToastSyncMapUploaded'), { type: 'success' })
        await reload()
      } catch (error) {
        console.error('Failed to upload the sync map', error)
        showToast(t('ToastFailedToUpdate'), { type: 'error' })
      } finally {
        setBusy(false)
      }
    },
    [libraryItemId, reload, showToast, t]
  )

  const handleRemove = useCallback(async () => {
    setBusy(true)
    try {
      const failure = await deleteSyncMapAction(libraryItemId)
      if (failure) showToast(failure.error, { type: 'error' })
      else showToast(t('ToastSyncMapRemoved'), { type: 'success' })
      await reload()
    } catch (error) {
      console.error('Failed to remove the sync map', error)
      showToast(t('ToastRemoveFailed'), { type: 'error' })
    } finally {
      setBusy(false)
      setConfirmRemove(false)
    }
  }, [libraryItemId, reload, showToast, t])

  if (!status) return null
  const { map, job, canManage } = status
  // Nothing to show others, and nothing an admin could do about it
  if (!map && !job && !canManage) return null
  if (!map && !job && !status.canGenerate && !status.unavailableReason) return null

  const progress = getTaskProgress(libraryItemId)
  const failedMessage = !job && syncTask?.isFailed ? syncTask.error : null

  return (
    <>
      <CollapsibleSection title={t('HeaderEbookSync')} expanded={expanded} onExpandedChange={setExpanded}>
        <div className="flex flex-col gap-3 px-3 py-3 text-sm">
          {map && (
            <div className="flex flex-col gap-1">
              <p>{t('MessageSyncMapCoverage', { percent: Math.round(map.coverage * 100) })}</p>
              {map.staleReasons.includes('ebook') && <p className="text-warning">{t('MessageSyncMapStaleEbook')}</p>}
              {map.staleReasons.includes('audio') && <p className="text-warning">{t('MessageSyncMapStaleAudio')}</p>}
            </div>
          )}
          {job && (
            <p>{job.state === 'queued' ? t('MessageSyncMapQueued') : t('MessageSyncMapRunning', { progress: progress ?? `${Math.round(job.percent)}%` })}</p>
          )}
          {failedMessage && <p className="text-error">{t('MessageSyncMapFailed', { 0: failedMessage })}</p>}
          {!map && !job && !status.canGenerate && status.unavailableReason && <p className="text-foreground-muted">{status.unavailableReason}</p>}
          {canManage && (
            <div className="flex flex-wrap gap-2">
              {job ? (
                <Btn size="small" color="bg-error text-error-foreground" onClick={() => void handleCancel()} loading={busy}>
                  {t('ButtonCancel')}
                </Btn>
              ) : (
                <>
                  {status.canGenerate && (
                    <Btn size="small" color="bg-primary" onClick={() => void handleGenerate()} loading={busy}>
                      {map ? t('ButtonRegenerateSync') : t('ButtonGenerateSync')}
                    </Btn>
                  )}
                  <FileInput accept=".json,application/json" size="small" onChange={(file) => void handleUpload(file)} ariaLabel={t('ButtonUploadSyncMap')}>
                    {t('ButtonUploadSyncMap')}
                  </FileInput>
                  {map && (
                    <Btn size="small" color="bg-error text-error-foreground" onClick={() => setConfirmRemove(true)} disabled={busy}>
                      {t('ButtonRemove')}
                    </Btn>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </CollapsibleSection>
      <ConfirmDialog
        isOpen={confirmRemove}
        message={t('MessageConfirmRemoveSyncMap')}
        processing={busy}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() => void handleRemove()}
      />
    </>
  )
}
