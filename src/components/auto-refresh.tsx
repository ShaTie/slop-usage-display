'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

interface RefreshStatus {
  refreshing: boolean
  revision: number
}

export function AutoRefresh ({ refreshing, revision }: RefreshStatus) {
  const router = useRouter()
  useEffect(() => {
    let currentRefreshing = refreshing
    let currentRevision = revision
    const poll = async () => {
      try {
        const response = await fetch('/api/status', { cache: 'no-store' })
        if (!response.ok) {
          return
        }
        const status = await response.json() as RefreshStatus
        if (status.refreshing !== currentRefreshing || status.revision !== currentRevision) {
          currentRefreshing = status.refreshing
          currentRevision = status.revision
          router.refresh()
        }
      } catch {
        // A temporary status-poll failure should not disturb the current page.
      }
    }
    const timer = globalThis.setInterval(() => {
      poll().catch(() => {
        // The polling function handles request failures internally.
      })
    }, 1000)
    return () => { globalThis.clearInterval(timer) }
  }, [refreshing, revision, router])
  return null
}
