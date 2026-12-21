'use client'

import LoadingIndicator from '@/components/ui/LoadingIndicator'
import { useUser } from '@/contexts/UserContext'
import { useTypeSafeTranslations } from '@/hooks/useTypeSafeTranslations'
import { formatJsDate } from '@/lib/datefns'
import { fetchForkHistory, type ForkHistory, type ForkHistoryRepo } from '@/lib/forkHistory'
import { useEffect, useState } from 'react'

// Fork-only: the "Fork history" tab of the changelog modal.

type LoadState = { status: 'loading' } | { status: 'loaded'; history: ForkHistory | null } | { status: 'error' }

function RepoHistory({ repo, dateFormat }: { repo: ForkHistoryRepo; dateFormat: string }) {
  const t = useTypeSafeTranslations()
  const repoUrl = `https://github.com/${repo.repo}`

  return (
    <section className="min-w-0">
      <h2 className="pb-1 text-xl font-bold wrap-break-word">{repo.id === 'server' ? t('LabelForkHistoryServer') : t('LabelForkHistoryClient')}</h2>
      <p className="text-foreground-muted pb-3 text-sm wrap-break-word">
        <a href={repoUrl} target="_blank" rel="noopener noreferrer" className="link-underline">
          {repo.repo}
        </a>{' '}
        @{' '}
        <a href={`${repoUrl}/commit/${repo.head}`} target="_blank" rel="noopener noreferrer" className="link-underline font-mono">
          {repo.head.slice(0, 7)}
        </a>
      </p>
      {repo.commits.length ? (
        <ul className="space-y-1.5" data-testid={`fork-history-${repo.id}`}>
          {repo.commits.map((commit) => (
            <li key={commit.hash} className="flex flex-wrap items-baseline gap-x-3 text-sm sm:flex-nowrap">
              <span className="text-foreground-muted shrink-0 tabular-nums">{formatJsDate(new Date(commit.date), dateFormat)}</span>
              <a
                href={`${repoUrl}/commit/${commit.hash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground-muted hover:text-foreground shrink-0 font-mono text-xs"
              >
                {commit.hash.slice(0, 7)}
              </a>
              <span
                className={
                  commit.kind === 'sync' ? 'text-foreground-muted min-w-0 basis-full italic sm:basis-auto' : 'min-w-0 basis-full wrap-break-word sm:basis-auto'
                }
              >
                {commit.kind === 'sync' ? t('LabelForkHistorySync') : commit.title}
                {commit.pr ? (
                  <>
                    {' '}
                    <a href={`${repoUrl}/pull/${commit.pr}`} target="_blank" rel="noopener noreferrer" className="text-foreground-muted link-underline">
                      #{commit.pr}
                    </a>
                  </>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-foreground-muted text-sm">{t('MessageNoForkHistory')}</p>
      )}
    </section>
  )
}

export default function ForkHistoryPanel() {
  const t = useTypeSafeTranslations()
  const { serverSettings } = useUser()
  const dateFormat = serverSettings.dateFormat
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    fetchForkHistory()
      .then((history) => {
        if (!cancelled) setState({ status: 'loaded', history })
      })
      .catch((error) => {
        console.error('Failed to load fork history', error)
        if (!cancelled) setState({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (state.status === 'loading') {
    return (
      <div className="flex justify-center py-8">
        <LoadingIndicator variant="inline" />
      </div>
    )
  }
  if (state.status === 'error') {
    return <p className="text-foreground-muted py-8 text-center">{t('MessageFailedToLoadData')}</p>
  }

  const history = state.history
  if (!history?.repos.length) {
    return <p className="text-foreground-muted py-8 text-center">{t('MessageNoForkHistory')}</p>
  }

  return (
    <div className="space-y-8">
      {history.generatedAt ? (
        <p className="text-foreground-muted text-sm">
          {t('MessageForkHistoryBuilt', { 0: formatJsDate(new Date(history.generatedAt), `${dateFormat} HH:mm`) })}
        </p>
      ) : null}
      {history.repos.map((repo) => (
        <RepoHistory key={repo.id} repo={repo} dateFormat={dateFormat} />
      ))}
    </div>
  )
}
