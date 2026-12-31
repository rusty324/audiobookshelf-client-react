'use client'

import { cancelSplitAction, deleteSplitAction, getItemSplitsAction, planSplitAction, startSplitAction } from '@/app/actions/toolsActions'
import Btn from '@/components/ui/Btn'
import Dropdown from '@/components/ui/Dropdown'
import IconBtn from '@/components/ui/IconBtn'
import TextInput from '@/components/ui/TextInput'
import ToggleSwitch from '@/components/ui/ToggleSwitch'
import { useTasks } from '@/contexts/TasksContext'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useUser } from '@/contexts/UserContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { formatJsDatetime, secondsToTimestamp } from '@/lib/datefns'
import { downloadSplit } from '@/lib/download'
import { bytesPretty } from '@/lib/string'
import type { SplitManifest, SplitMode, SplitOptions, SplitPlanPart } from '@/types/api'
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'

const MB = 1024 * 1024

type Preset = 'chapters' | 'stories' | 'chapters-by-story' | 'audio-cd' | 'data-cd' | 'one-hour' | 'two-hours' | 'custom'

/** What each preset splits by, and whether it ends files on chapters by default */
const PRESETS: Record<Exclude<Preset, 'custom'>, { mode: SplitMode; value: number | null; snap: boolean; groupByStory?: boolean }> = {
  chapters: { mode: 'chapters', value: null, snap: false },
  // Anthologies only
  stories: { mode: 'stories', value: null, snap: false },
  'chapters-by-story': { mode: 'chapters', value: null, snap: false, groupByStory: true },
  'audio-cd': { mode: 'duration', value: 80 * 60, snap: true },
  'data-cd': { mode: 'size', value: 700 * MB, snap: true },
  'one-hour': { mode: 'duration', value: 60 * 60, snap: true },
  'two-hours': { mode: 'duration', value: 120 * 60, snap: true }
}

function InfoNote({ children }: { children: ReactNode }) {
  return (
    <div className="mb-2 flex items-start">
      <span className="material-symbols text-warning pt-0.5 text-base">star</span>
      <p className="text-foreground-muted ms-2 text-sm">{children}</p>
    </div>
  )
}

function Toggle({
  value,
  disabled,
  label,
  help,
  onChange
}: {
  value: boolean
  disabled: boolean
  label: string
  help: string
  onChange: (value: boolean) => void
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="shrink-0 pt-0.5">
        <ToggleSwitch value={value} disabled={disabled} ariaLabel={label} onChange={onChange} />
      </div>
      <div className="min-w-0">
        <p className="text-sm">{label}</p>
        <p className="text-foreground-subdued mt-1 text-xs">{help}</p>
      </div>
    </div>
  )
}

interface SplitAudiobookPanelProps {
  libraryItemId: string
}

/**
 * Fork: split a single-file audiobook into a zip of smaller m4b files.
 * The server does the work; this picks the options, previews where it
 * would cut, and lists the zips that are ready.
 */
export default function SplitAudiobookPanel({ libraryItemId }: SplitAudiobookPanelProps) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const { serverSettings } = useUser()
  const { getTasksByLibraryItemId, getTaskProgress } = useTasks()

  const [preset, setPreset] = useState<Preset>('chapters')
  const [customMode, setCustomMode] = useState<SplitMode>('count')
  const [customValue, setCustomValue] = useState('4')
  const [snapToChapters, setSnapToChapters] = useState(false)
  const [mergeMatter, setMergeMatter] = useState(true)
  const [mergeShortChapters, setMergeShortChapters] = useState(true)
  const [unsplittableReason, setUnsplittableReason] = useState<string | null>(null)
  const [storyCount, setStoryCount] = useState(0)
  const [parts, setParts] = useState<SplitPlanPart[] | null>(null)
  const [planError, setPlanError] = useState<string | null>(null)
  const [splits, setSplits] = useState<SplitManifest[]>([])
  const [isStarting, setIsStarting] = useState(false)
  const [isCanceling, setIsCanceling] = useState(false)

  const splitTask = useMemo(
    () => getTasksByLibraryItemId(libraryItemId).find((task) => task.action === 'split-audiobook') ?? null,
    [getTasksByLibraryItemId, libraryItemId]
  )
  const isRunning = !!splitTask && !splitTask.isFinished
  const taskFinished = !!splitTask?.isFinished && !splitTask.isFailed
  const taskFailed = !!splitTask?.isFinished && !!splitTask.isFailed
  const progress = getTaskProgress(libraryItemId) || '0%'

  const mode: SplitMode = preset === 'custom' ? customMode : PRESETS[preset].mode
  const options = useMemo<SplitOptions>(() => {
    let value: number | null = null
    if (preset !== 'custom') value = PRESETS[preset].value
    else if (customMode === 'duration') value = Number(customValue) * 60
    else if (customMode === 'size') value = Math.round(Number(customValue) * MB)
    else if (customMode === 'count') value = Number(customValue)
    const groupByStory = preset !== 'custom' && !!PRESETS[preset].groupByStory
    return { mode, value, snapToChapters, mergeMatter, mergeShortChapters, groupByStory }
  }, [preset, customMode, customValue, mode, snapToChapters, mergeMatter, mergeShortChapters])
  // Chapter and story splits merge matter and short chapters; the others can end on chapters
  const usesMergeToggles = mode === 'chapters' || mode === 'stories'

  const loadSplits = useCallback(async () => {
    try {
      const data = await getItemSplitsAction(libraryItemId)
      setUnsplittableReason(data.unsplittableReason)
      setStoryCount(data.storyCount || 0)
      setSplits(data.splits)
    } catch (error) {
      console.error('Failed to load splits', error)
    }
  }, [libraryItemId])

  useEffect(() => {
    loadSplits()
  }, [loadSplits])

  // Finished: list the new zip
  useEffect(() => {
    if (splitTask?.isFinished) loadSplits()
  }, [splitTask?.isFinished, loadSplits])

  // Preview where it would cut, shortly after the options stop changing
  useEffect(() => {
    if (unsplittableReason) return
    let current = true
    const timeout = setTimeout(async () => {
      try {
        const result = await planSplitAction(libraryItemId, options)
        if (!current) return
        if ('error' in result) {
          setParts(null)
          setPlanError(result.error)
        } else {
          setParts(result.parts)
          setPlanError(null)
        }
      } catch (error) {
        console.error('Failed to plan split', error)
      }
    }, 300)
    return () => {
      current = false
      clearTimeout(timeout)
    }
  }, [libraryItemId, options, unsplittableReason])

  const changePreset = (value: Preset) => {
    setPreset(value)
    // Each preset brings its own snapping default; custom keeps what was chosen
    if (value !== 'custom') setSnapToChapters(PRESETS[value].snap)
  }

  const start = async () => {
    setIsStarting(true)
    try {
      const result = await startSplitAction(libraryItemId, options)
      if ('error' in result) showToast(result.error, { type: 'error' })
    } catch (error) {
      console.error('Failed to start split', error)
      showToast(t('ToastSplitStartFailed'), { type: 'error' })
    }
    setIsStarting(false)
  }

  const cancel = async () => {
    setIsCanceling(true)
    try {
      await cancelSplitAction(libraryItemId)
    } catch (error) {
      console.error('Failed to cancel split', error)
    }
    setIsCanceling(false)
  }

  const remove = async (split: SplitManifest) => {
    try {
      const result = await deleteSplitAction(split.id)
      if (result && 'error' in result) throw new Error(result.error)
      setSplits((current) => current.filter((s) => s.id !== split.id))
    } catch (error) {
      console.error('Failed to delete split', error)
      showToast(t('ToastSplitDeleteFailed'), { type: 'error' })
    }
  }

  const storyPresets = storyCount
    ? [
        { value: 'stories', text: t('LabelSplitPresetStories') },
        { value: 'chapters-by-story', text: t('LabelSplitPresetChaptersByStory') }
      ]
    : []
  const presetItems = [
    { value: 'chapters', text: t('LabelSplitPresetChapters') },
    ...storyPresets,
    { value: 'audio-cd', text: t('LabelSplitPresetAudioCd') },
    { value: 'data-cd', text: t('LabelSplitPresetDataCd') },
    { value: 'one-hour', text: t('LabelSplitPresetOneHour') },
    { value: 'two-hours', text: t('LabelSplitPresetTwoHours') },
    { value: 'custom', text: t('LabelSplitPresetCustom') }
  ]
  const modeItems = [
    { value: 'count', text: t('LabelSplitModeCount') },
    { value: 'duration', text: t('LabelSplitModeDuration') },
    { value: 'size', text: t('LabelSplitModeSize') },
    { value: 'chapters', text: t('LabelSplitPresetChapters') },
    ...(storyCount ? [{ value: 'stories', text: t('LabelSplitPresetStories') }] : [])
  ]

  return (
    <div className="w-full">
      {unsplittableReason ? (
        <p className="border-warning/50 bg-warning/10 mb-4 rounded-md border px-4 py-3">{unsplittableReason}</p>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-end gap-3">
            <div className="w-full sm:w-72">
              <Dropdown
                label={t('LabelSplitPreset')}
                value={preset}
                items={presetItems}
                disabled={isRunning}
                size="small"
                onChange={(value) => changePreset(value as Preset)}
              />
            </div>
            {preset === 'custom' && (
              <>
                <div className="w-full sm:w-56">
                  <Dropdown
                    label={t('LabelSplitBy')}
                    value={customMode}
                    items={modeItems}
                    disabled={isRunning}
                    size="small"
                    onChange={(value) => setCustomMode(value as SplitMode)}
                  />
                </div>
                {customMode !== 'chapters' && (
                  <div className="w-32">
                    <TextInput
                      type="number"
                      value={customValue}
                      min={customMode === 'count' ? 2 : 1}
                      disabled={isRunning}
                      size="small"
                      ariaLabel={modeItems.find((m) => m.value === customMode)?.text}
                      onChange={setCustomValue}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          <div className="mt-4 mb-4 space-y-3">
            {usesMergeToggles ? (
              <>
                <Toggle
                  value={mergeMatter}
                  disabled={isRunning}
                  label={t('LabelSplitMergeMatter')}
                  help={t('LabelSplitMergeMatterHelp')}
                  onChange={setMergeMatter}
                />
                <Toggle
                  value={mergeShortChapters}
                  disabled={isRunning}
                  label={t('LabelSplitMergeShortChapters')}
                  help={t('LabelSplitMergeShortChaptersHelp')}
                  onChange={setMergeShortChapters}
                />
              </>
            ) : (
              <Toggle
                value={snapToChapters}
                disabled={isRunning}
                label={t('LabelSplitSnapToChapters')}
                help={t('LabelSplitSnapToChaptersHelp')}
                onChange={setSnapToChapters}
              />
            )}
          </div>

          <div className="mb-4 flex w-full flex-wrap items-center justify-end gap-2">
            {taskFailed && <p className="text-error grow font-semibold">{t('MessageSplitFailed', { 0: splitTask?.error ?? '' })}</p>}
            {taskFinished && <p className="text-success grow font-semibold">{t('MessageSplitFinished')}</p>}
            {isRunning && (
              <Btn color="bg-error text-error-foreground" loading={isCanceling} onClick={cancel}>
                {t('ButtonCancelSplit')}
              </Btn>
            )}
            <Btn
              color="bg-primary"
              loading={isRunning || isStarting}
              progress={isRunning ? progress : undefined}
              disabled={!parts || !!planError}
              onClick={start}
            >
              {t('ButtonStartSplit')}
            </Btn>
          </div>

          {planError ? (
            <p className="text-warning mb-4">{planError}</p>
          ) : (
            parts && (
              <div className="mb-6">
                <p className="mb-1 text-sm">{t('MessageSplitPreview', { 0: parts.length })}</p>
                <div className="border-border max-h-72 overflow-y-auto border">
                  <table className="w-full text-xs sm:text-sm">
                    <thead className="bg-primary/25 text-foreground-muted text-start text-xs uppercase">
                      <tr>
                        <th className="w-10 px-2 py-1 text-start">#</th>
                        <th className="w-20 px-2 py-1 text-start">{t('LabelStart')}</th>
                        <th className="w-20 px-2 py-1 text-start">{t('LabelDuration')}</th>
                        <th className="hidden w-24 px-2 py-1 text-start sm:table-cell">{t('LabelSplitEstimatedSize')}</th>
                        <th className="px-2 py-1 text-start">{t('LabelSplitChaptersInFile')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parts.map((part) => (
                        <tr key={part.index} className={part.index % 2 === 0 ? 'bg-primary/10' : ''}>
                          <td className="px-2 py-1">{part.index}</td>
                          <td className="px-2 py-1 font-mono">{secondsToTimestamp(part.start)}</td>
                          <td className="px-2 py-1 font-mono">{secondsToTimestamp(part.duration)}</td>
                          <td className="hidden px-2 py-1 sm:table-cell">{bytesPretty(part.estimatedSize, 1)}</td>
                          <td className="max-w-0 truncate px-2 py-1" title={part.chapters.join(', ')}>
                            {part.chapters.join(', ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </>
      )}

      <p className="mb-2 font-semibold">{t('HeaderSplitDownloads')}</p>
      {!splits.length && <p className="text-foreground-subdued mb-4 text-sm">{t('MessageSplitNoDownloads')}</p>}
      {splits.map((split) => (
        <div key={split.id} className="border-border mb-2 flex items-center gap-2 rounded-md border px-3 py-2">
          <span className="material-symbols text-foreground-muted me-1 text-2xl">folder_zip</span>
          <div className="min-w-0 grow">
            <p className="truncate text-sm">{split.zipFilename}</p>
            <p className="text-foreground-subdued text-xs">
              {t('LabelSplitDownloadInfo', {
                0: split.parts.length,
                1: bytesPretty(split.zipSize, 1),
                2: formatJsDatetime(new Date(split.expiresAt), serverSettings.dateFormat, serverSettings.timeFormat)
              })}
            </p>
          </div>
          <Btn size="small" color="bg-primary" onClick={() => downloadSplit(split.id, split.zipFilename)}>
            {t('LabelDownload')}
          </Btn>
          <IconBtn size="small" ariaLabel={t('ButtonDelete')} className="text-error" onClick={() => remove(split)}>
            delete
          </IconBtn>
        </div>
      ))}

      <div className="mt-4">
        <InfoNote>{t('MessageSplitLibraryUnchanged')}</InfoNote>
        <InfoNote>{t('MessageSplitKeptForAWeek')}</InfoNote>
        <InfoNote>{t('MessageSplitReadme')}</InfoNote>
        <InfoNote>{t('MessageSplitDiskSpace')}</InfoNote>
      </div>
    </div>
  )
}
