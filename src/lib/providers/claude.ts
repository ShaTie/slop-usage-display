import type { AccountSnapshot, ClaudeSession, StoredSession, UsageWindow } from '../types'

import { writeSession } from '../sessions'
import { clampPercent, number, object, requestJson, string } from './http'

const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e'

export async function fetchClaude (stored: StoredSession, now: string): Promise<AccountSnapshot> {
  let session = stored.session as ClaudeSession
  session = await refresh(stored, session)
  const raw = await requestJson('https://api.anthropic.com/api/oauth/usage', {
    headers: {
      accept: 'application/json',
      'anthropic-beta': 'oauth-2025-04-20',
      authorization: `Bearer ${session.accessToken}`,
      'content-type': 'application/json',
      'user-agent': 'claude-code/2.1.0',
    }
  })
  const usage = object(raw) ?? {}
  const definitions: Array<[string, string]> = [
    ['five_hour', '5 hour'],
    ['seven_day', 'Weekly'],
    ['seven_day_opus', 'Opus weekly'],
    ['seven_day_sonnet', 'Sonnet weekly'],
    ['seven_day_oauth_apps', 'OAuth apps weekly'],
    ['seven_day_routines', 'Routines weekly'],
    ['seven_day_cowork', 'Cowork weekly'],
  ]
  const windows = definitions
    .map(([key, label]) => usageWindow(usage[key], key, label))
    .filter((window): window is UsageWindow => window !== undefined)
  const knownKeys = new Set(definitions.map(([key]) => key))
  const limits = Array.isArray(usage.limits) ? usage.limits : []
  for (const [index, rawLimit] of limits.entries()) {
    const limit = object(rawLimit)
    const scope = object(limit?.scope)
    const model = object(scope?.model)
    const label = string(model?.display_name) ?? string(limit?.display_name) ?? `Limit ${index + 1}`
    const item = usageWindow(limit, `limit-${index}`, label)
    if (item) {
      windows.push(item)
    }
  }
  for (const [key, value] of Object.entries(usage)) {
    if (knownKeys.has(key) || key === 'limits' || key === 'extra_usage') {
      continue
    }
    const item = usageWindow(value, key, `Unknown: '${key}'`)
    if (item) {
      windows.push(item)
    }
  }
  const extra = object(usage.extra_usage)
  return {
    balance: number(extra?.used_credits),
    balanceUnit: extra ? 'extra usage' : undefined,
    email: session.email,
    id: stored.id,
    label: session.label,
    lastAttemptAt: now,
    lastRefreshAt: now,
    plan: session.subscriptionType ?? session.rateLimitTier,
    provider: 'claude',
    status: 'ok',
    windows,
  }
}

function expired (session: ClaudeSession): boolean {
  return Boolean(session.expiresAt && Date.parse(session.expiresAt) < Date.now() + 60_000)
}

async function refresh (stored: StoredSession, session: ClaudeSession): Promise<ClaudeSession> {
  if (!expired(session) || !session.refreshToken) {
    return session
  }
  const parameters: Record<string, string> = { client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: session.refreshToken }
  if (session.scopes?.length) {
    parameters.scope = session.scopes.join(' ')
  }
  const body = await requestJson('https://platform.claude.com/v1/oauth/token', {
    body: JSON.stringify(parameters),
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    method: 'POST',
  })
  const result = object(body) ?? {}
  const expiresIn = number(result.expires_in)
  const scopes = string(result.scope)?.split(' ').filter(Boolean) ?? session.scopes
  const updated: ClaudeSession = {
    ...session,
    accessToken: string(result.access_token) ?? session.accessToken,
    expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : session.expiresAt,
    refreshToken: string(result.refresh_token) ?? session.refreshToken,
    scopes,
  }
  await writeSession(stored.path, updated)
  return updated
}

function usageWindow (raw: unknown, id: string, label: string): undefined | UsageWindow {
  const value = object(raw)
  const used = number(value?.utilization)
  if (used === undefined) {
    return undefined
  }
  const usedPercent = clampPercent(used)
  return { id, label, remainingPercent: 100 - usedPercent, resetsAt: string(value?.resets_at), usedPercent }
}
