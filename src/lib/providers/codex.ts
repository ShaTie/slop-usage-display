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
  const extras = Array.isArray(usage.additional_rate_limits) ? usage.additional_rate_limits : []
  const hasSparkLimit = extras.some(raw => isSparkLimit(object(raw)))
  const mainScope = hasSparkLimit ? 'All other models' : undefined
  const windows = [
    windowFrom(rate?.primary_window, 'primary', 'Primary', mainScope),
    windowFrom(rate?.secondary_window, 'secondary', 'Secondary', mainScope),
  ].filter((window): window is UsageWindow => window !== undefined)
  for (const [index, raw] of extras.entries()) {
    const extra = object(raw)
    const extraRate = object(extra?.rate_limit)
    const rawLabel = string(extra?.limit_name) ?? string(extra?.metered_feature) ?? `Additional ${index + 1}`
    const scope = isSparkLimit(extra) ? 'Spark' : rawLabel
    const item = windowFrom(extraRate?.primary_window, `extra-${index}`, rawLabel, scope)
    if (item) {
      windows.push(item)
    }
  }
  const credits = object(usage.credits)
  const reset = object(resetRaw)
  const manualResetCredits = Array.isArray(reset?.credits)
    ? reset.credits.map(raw => {
        const credit = object(raw)
        const id = string(credit?.id)
        if (!credit || !id) {
          return undefined
        }
        return {
          expiresAt: string(credit.expires_at),
          grantedAt: string(credit.granted_at),
          id,
          status: string(credit.status),
          title: string(credit.title),
        }
      }).filter(credit => credit !== undefined)
    : undefined
  return {
    balance: number(credits?.balance),
    balanceUnit: 'credits',
    email: session.email,
    id: stored.id,
    label: session.label,
    lastAttemptAt: now,
    lastRefreshAt: now,
    manualResetCredits: manualResetCredits?.length ? manualResetCredits : undefined,
    multiplier: planMultiplier(string(usage.plan_type)),
    plan: planLabel(string(usage.plan_type)),
    provider: 'codex',
    resetCredits: number(reset?.available_count),
    status: 'ok',
    windows,
  }
}

function expired (session: CodexSession): boolean {
  return Boolean(session.expiresAt && Date.parse(session.expiresAt) < Date.now() + 60_000)
}

function isSparkLimit (raw: Record<string, unknown> | undefined): boolean {
  const name = string(raw?.limit_name)?.toLowerCase()
  return name?.includes('spark') === true || string(raw?.metered_feature) === 'codex_bengalfox'
}

function planLabel (plan: string | undefined): string | undefined {
  if (plan === 'prolite') {
    return 'pro · 5x'
  }
  if (plan === 'pro') {
    return 'pro · 20x'
  }
  return plan
}

function planMultiplier (plan: string | undefined): number {
  switch (plan?.trim().toLowerCase()) {
    case 'pro': {
      return 20
    }
    case 'prolite': {
      return 5
    }
    default: {
      return 1
    }
  }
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

function windowFrom (raw: unknown, id: string, label: string, scope?: string): undefined | UsageWindow {
  const value = object(raw)
  const used = number(value?.used_percent)
  if (used === undefined) {
    return undefined
  }
  const usedPercent = clampPercent(used)
  const seconds = number(value?.limit_window_seconds)
  return {
    id,
    label: windowLabel(seconds, label, scope),
    remainingPercent: 100 - usedPercent,
    resetsAt: epoch(value?.reset_at),
    usedPercent,
    windowMinutes: seconds ? seconds / 60 : undefined,
  }
}

function windowLabel (seconds: number | undefined, fallback: string, scope?: string): string {
  let duration: string | undefined
  if (seconds === 18_000) {
    duration = '5 hour'
  }
  if (seconds === 604_800) {
    duration = 'Weekly'
  }
  return duration ? [duration, scope].filter(Boolean).join(' · ') : fallback
}
