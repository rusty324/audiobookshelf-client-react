'use client'

import { getEbookFolderAction, linkEbookAction } from '@/app/actions/ebookActions'
import Modal from '@/components/modals/Modal'
import ModalFooter from '@/components/modals/ModalFooter'
import ModalOuterContent from '@/components/modals/ModalOuterContent'
import TextInput from '@/components/ui/TextInput'
import LoadingSpinner from '@/components/widgets/LoadingSpinner'
import { useGlobalToast } from '@/contexts/ToastContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { getFolderToRemember, getParentFolder, pickBookFolder } from '@/lib/linkedEbook'
import { mergeClasses } from '@/lib/merge-classes'
import type { BookLibraryItem, EbookFolder } from '@/types/api'
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react'

const FOLDER_STORAGE_KEY = 'linkEbookFolder'

interface LinkEbookModalProps {
  isOpen: boolean
  onClose: () => void
  libraryItem: BookLibraryItem
}

/** Fork: pick an ebook file anywhere on the server and use it as the audiobook's ebook */
export default function LinkEbookModal({ isOpen, onClose, libraryItem }: LinkEbookModalProps) {
  const t = useTypeSafeTranslations()
  const { showToast } = useGlobalToast()
  const [isPending, startTransition] = useTransition()
  const [folder, setFolder] = useState('')
  const [contents, setContents] = useState<EbookFolder | null>(null)
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState('')
  const [path, setPath] = useState('')
  const [error, setError] = useState('')
  // Only the newest request may change what is shown
  const requestId = useRef(0)

  const title = libraryItem.media.metadata.title ?? ''
  const author = libraryItem.media.metadata.authors?.[0]?.name ?? ''

  const load = useCallback(
    async (start: string, { findBook = false } = {}) => {
      const id = ++requestId.current
      setLoading(true)
      try {
        let target = start
        let result = await getEbookFolderAction(target)
        if ('error' in result) {
          // The remembered folder may be gone
          target = ''
          result = await getEbookFolderAction(target)
        }
        // From a remembered Calibre library, go to the author's folder, then the book's
        for (const name of findBook && target ? [author, title] : []) {
          const next: string | null = 'error' in result ? null : pickBookFolder(result.directories, name)
          if (!next) break
          const nextResult = await getEbookFolderAction(next)
          if ('error' in nextResult) break
          target = next
          result = nextResult
        }
        if (id !== requestId.current) return
        if ('error' in result) {
          setError(result.error)
          return
        }
        setFolder(target)
        setContents(result)
        setFilter('')
        if (findBook && result.ebooks.length === 1) setPath(result.ebooks[0].path)
      } catch (e) {
        console.error('Failed to load folder', e)
        if (id === requestId.current) showToast(t('ToastFailedToLoadData'), { type: 'error' })
      } finally {
        if (id === requestId.current) setLoading(false)
      }
    },
    [author, title, showToast, t]
  )

  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  }, [load])

  useEffect(() => {
    if (!isOpen) return
    setPath('')
    setError('')
    loadRef.current(localStorage.getItem(FOLDER_STORAGE_KEY) ?? '', { findBook: true })
  }, [isOpen])

  const { directories, ebooks } = useMemo(() => {
    const matches = (name: string) => name.toLowerCase().includes(filter.trim().toLowerCase())
    return {
      directories: (contents?.directories ?? []).filter((d) => matches(d.dirname)).sort((a, b) => a.dirname.localeCompare(b.dirname)),
      ebooks: (contents?.ebooks ?? []).filter((f) => matches(f.filename)).sort((a, b) => a.filename.localeCompare(b.filename))
    }
  }, [contents, filter])

  const handleLink = () => {
    const ebookPath = path.trim()
    if (!ebookPath) return
    setError('')
    startTransition(async () => {
      try {
        const result = await linkEbookAction(libraryItem.id, ebookPath)
        if ('error' in result) {
          setError(result.error)
          return
        }
        localStorage.setItem(FOLDER_STORAGE_KEY, getFolderToRemember(result.ebookFile.metadata.path))
        showToast(t('ToastEbookLinked'), { type: 'success' })
        onClose()
      } catch (e) {
        console.error('Failed to link ebook', e)
        showToast(t('ToastFailedToUpdate'), { type: 'error' })
      }
    })
  }

  const rowClassName = 'hover:bg-bg-hover flex w-full cursor-pointer items-center gap-2 px-2 py-1.5 text-start'

  return (
    <Modal isOpen={isOpen} onClose={onClose} processing={isPending} outerContent={<ModalOuterContent>{title}</ModalOuterContent>} className="max-w-2xl">
      <div className="flex max-h-[85vh] flex-col">
        <div className="space-y-3 px-4 pt-4 sm:px-6">
          <h2 className="text-xl">{t('HeaderLinkEbook')}</h2>
          <p className="text-foreground-muted text-sm">{t('MessageLinkEbookHelp')}</p>
          <TextInput
            label={t('LabelEbookFilePath')}
            value={path}
            onChange={(value) => {
              setPath(value)
              setError('')
            }}
            onKeyDown={(e) => e.key === 'Enter' && handleLink()}
          />
          {error && (
            <p role="alert" className="text-error text-sm break-words">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <p className="text-foreground-muted min-w-0 flex-1 font-mono text-sm break-all">{folder || '/'}</p>
            <div className="w-36 shrink-0 sm:w-48">
              <TextInput size="small" value={filter} onChange={setFilter} placeholder={t('PlaceholderFilterFolder')} ariaLabel={t('PlaceholderFilterFolder')} />
            </div>
          </div>
        </div>

        <div className="relative mx-4 my-3 h-72 min-h-0 overflow-y-auto sm:mx-6">
          <div className="border-border min-h-full rounded-md border">
            {folder && (
              <button type="button" className={rowClassName} aria-label={t('ButtonBack')} onClick={() => load(getParentFolder(folder))}>
                <span className="material-symbols fill shrink-0 text-xl text-yellow-200">folder</span>
                <span className="font-mono">..</span>
              </button>
            )}
            {directories.map((dir) => (
              <button type="button" key={dir.path} className={rowClassName} onClick={() => load(dir.path)}>
                <span className="material-symbols fill shrink-0 text-xl text-yellow-200">folder</span>
                <span className="min-w-0 break-words">{dir.dirname}</span>
              </button>
            ))}
            {ebooks.map((file) => (
              <button
                type="button"
                key={file.path}
                aria-pressed={path === file.path}
                className={mergeClasses(rowClassName, path === file.path && 'bg-button-selected-bg')}
                onClick={() => {
                  setPath(file.path)
                  setError('')
                }}
              >
                <span className="material-symbols shrink-0 text-xl">auto_stories</span>
                <span className="min-w-0 break-words">{file.filename}</span>
              </button>
            ))}
            {!loading && contents && directories.length === 0 && ebooks.length === 0 && (
              <p className="text-foreground-muted px-2 py-6 text-center">{t('MessageNoFoldersOrEbooks')}</p>
            )}
          </div>
          {loading && (
            <div className="bg-bg/50 absolute inset-0 flex items-center justify-center">
              <LoadingSpinner />
            </div>
          )}
        </div>

        <ModalFooter
          shadow
          secondary={{ label: t('ButtonCancel'), onClick: onClose, disabled: isPending }}
          primary={{ label: t('ButtonLinkEbook'), onClick: handleLink, disabled: isPending || !path.trim() }}
        />
      </div>
    </Modal>
  )
}
