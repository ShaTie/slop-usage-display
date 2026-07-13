import type { AccountSnapshot, CodexSession, StoredSession, UsageWindow } from '../types'

import { writeSession } from '../sessions'
import { clampPercent, epoch, number, object, requestJson, string } from './http'

const CLIENT_ID = 'app_EMoamEEZ73f0CkXaXp7hrann'
const BASE = 'https://chatgpt.com/backend-api'

export async function fetchCodex (stored: StoredSession, now: string): Promise<AccountSnapshot> {
  let session = stored.session as CodexSession
  session = await refresh(stored, session)
  const headers: Record<string, string> = {
    accept: 'application/json',
    authorization: `Bearer ${session.accessToken}`,
    'user-agent': 'slop-usage-display',
  }
  if (session.accountId) {
    headers['ChatGPT-Account-Id'] = session.accountId
  }
  const [usageRaw, resetRaw] = await Promise.all([
    requestJson(`${BASE}/wham/usage`, { headers }),
    requestJson(`${BASE}/wham/rate-limit-reset-credits`, {
      headers: {
        ...headers,
        'openai-beta': 'codex-1',
        originator: 'Codex Desktop',
      },
    }, 5000).catch((): undefined => undefined),
  ])
  const usage = object(usageRaw) ?? {}
  const rate = object(usage.rate_limit)
  const windows = [
    windowFrom(rate?.primary_window, 'primary', 'Primary'),
    windowFrom(rate?.secondary_window, 'secondary', 'Secondary'),
  ].filter((window): window is UsageWindow => window !== undefined)
  const extras = Array.isArray(usage.additional_rate_limits) ? usage.additional_rate_limits : []
  for (const [index, raw] of extras.entries()) {
    const extra = object(raw)
    const extraRate = object(extra?.rate_limit)
    const label = string(extra?.limit_name) ?? string(extra?.metered_feature) ?? `Additional ${index + 1}`
    const item = windowFrom(extraRate?.primary_window, `extra-${index}`, label)
    if (item) {
      windows.push(item)
    }
  }
  const credits = object(usage.credits)
  const reset = object(resetRaw)
  return {
    balance: number(credits?.balance),
    balanceUnit: 'credits',
    email: session.email,
    id: stored.id,
    label: session.label,
    lastAttemptAt: now,
    lastRefreshAt: now,
    plan: string(usage.plan_type),
    provider: 'codex',
    resetCredits: number(reset?.available_count),
    status: 'ok',
    windows,
  }
}

function expired (session: CodexSession): boolean {
  return Boolean(session.expiresAt && Date.parse(session.expiresAt) < Date.now() + 60_000)
}

async function refresh (stored: StoredSession, session: CodexSession): Promise<CodexSession> {
  if (!expired(session) || !session.refreshToken) {
    return session
  }
  const body = await requestJson('https://auth.openai.com/oauth/token', {
    body: JSON.stringify({ client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: session.refreshToken, scope: 'openid profile email' }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
  const result = object(body) ?? {}
  const expiresIn = number(result.expires_in)
  const updated: CodexSession = {
    ...session,
    accessToken: string(result.access_token) ?? session.accessToken,
    expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : session.expiresAt,
    refreshToken: string(result.refresh_token) ?? session.refreshToken,
  }
  await writeSession(stored.path, updated)
  return updated
}

function windowFrom (raw: unknown, id: string, label: string): undefined | UsageWindow {
  const value = object(raw)
  const used = number(value?.used_percent)
  if (used === undefined) {
    return undefined
  }
  const usedPercent = clampPercent(used)
  const seconds = number(value?.limit_window_seconds)
  return {
    id,
    label: windowLabel(seconds, label),
    remainingPercent: 100 - usedPercent,
    resetsAt: epoch(value?.reset_at),
    usedPercent,
    windowMinutes: seconds ? seconds / 60 : undefined,
  }
}

function windowLabel (seconds: number | undefined, fallback: string): string {
  if (seconds === 18_000) {
    return '5 hour'
  }
  if (seconds === 604_800) {
    return 'Weekly'
  }
  return fallback
}
