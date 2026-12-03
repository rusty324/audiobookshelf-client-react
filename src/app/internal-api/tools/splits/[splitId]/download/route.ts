import { getServerBaseUrl } from '@/lib/api'
import { proxyBackendStreamingDownload } from '@/lib/serverBackendProxy'
import { cookies } from 'next/headers'
import { NextRequest } from 'next/server'

/**
 * Fork: proxy endpoint for downloading a split audiobook's zip.
 *
 * Forwards to the backend with httpOnly cookie auth and token refresh
 * so `<a href>` downloads keep working.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ splitId: string }> }) {
  const { splitId } = await params
  const cookieStore = await cookies()
  const backendUrl = `${getServerBaseUrl()}/api/tools/splits/${encodeURIComponent(splitId)}/download`

  return proxyBackendStreamingDownload(request, cookieStore, backendUrl, {
    logLabel: 'SplitDownload',
    errorMessage: 'Failed to fetch split download'
  })
}
