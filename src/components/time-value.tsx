'use client'

import { useEffect, useState } from 'react'

interface TimeValueProperties {
  initialNow: string
  mode?: 'full' | 'relative' | undefined
  value?: string | undefined
}

export function TimeValue ({ initialNow, mode = 'relative', value }: TimeValueProperties) {
  const [now, setNow] = useState(() => Date.parse(initialNow))
  useEffect(() => {
    const timer = globalThis.setInterval(() => { setNow(Date.now()) }, 1000)
    return () => { globalThis.clearInterval(timer) }
  }, [])
  if (!value) {
    return <span>unavailable</span>
  }
  const full = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  return <time dateTime={value} title={full}>{mode === 'full' ? full : relative(value, now)}</time>
}

function relative (date: string, now: number): string {
  const difference = Math.trunc((Date.parse(date) - now) / 1000)
  let remaining = Math.abs(difference)
  const days = Math.floor(remaining / 86_400)
  remaining %= 86_400
  const hours = Math.floor(remaining / 3600)
  remaining %= 3600
  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60
  const parts: string[] = []
  if (days > 0) {
    parts.push(`${days}d`)
  }
  if (hours > 0 || days > 0) {
    parts.push(`${hours}h`)
  }
  if (minutes > 0 || hours > 0 || days > 0) {
    parts.push(`${minutes}m`)
  }
  parts.push(`${seconds}s`)
  const duration = parts.join(' ')
  return difference >= 0 ? `in ${duration}` : `${duration} ago`
}
