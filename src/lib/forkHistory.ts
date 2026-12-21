import { withBasePath } from '@/lib/basePath'

// Fork-only: the fork's commit history, written at image build time by the server repo's
// scripts/generate-fork-history.js and served from public/fork-history.json.

export interface ForkHistoryCommit {
  hash: string
  /** ISO 8601 commit date */
  date: string
  title: string
  /** pr: a merged pull request, sync: a GitHub "Sync fork" merge, commit: committed to master directly */
  kind: 'pr' | 'sync' | 'commit'
  pr: number | null
}

export interface ForkHistoryRepo {
  /** 'server' or 'client' */
  id: string
  /** owner/name on GitHub */
  repo: string
  head: string
  commits: ForkHistoryCommit[]
}

export interface ForkHistory {
  generatedAt: string | null
  repos: ForkHistoryRepo[]
}

/** null when the build has no history file (a local or development build). */
export async function fetchForkHistory(): Promise<ForkHistory | null> {
  const response = await fetch(withBasePath('/fork-history.json'), { cache: 'no-store' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`fork-history.json responded with ${response.status}`)
  const data = (await response.json()) as ForkHistory
  return Array.isArray(data?.repos) ? data : null
}
