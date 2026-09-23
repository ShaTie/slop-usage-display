import type { AccountSnapshot, ClaudeSession, StoredSession, UsageWindow } from '../types'

import { writeSession } from '../sessions'
import { clampPercent, number, object, requestJson, string } from './http'

const CLIENT_ID = '9d1c250a-e61b-44d9-88ed-5944d1962f5e'

export async function fetchClaude (stored: StoredSession, now: string): Promise<AccountSnapshot> {
  let session = stored.session as ClaudeSession
  const previousSession = session
  session = await refresh(stored, session)
  const raw = await requestJson('https://api.anthropic.com/api/oauth/usage', {
    headers: headers(session.accessToken)
  })
  if (session !== previousSession || !session.subscriptionType ||
      (session.subscriptionType === 'max' && !session.rateLimitTier)) {
    session = await hydrateProfile(stored, session)
  }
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
    .map(([key, label]) => percentageWindow(usage[key], key, label))
    .filter((window): window is UsageWindow => window !== undefined)
  const spend = object(usage.spend)
  const currentSpendWindow = usageCreditsWindow(spend)
  if (currentSpendWindow) {
    windows.push(currentSpendWindow)
  }
  const knownKeys = new Set(definitions.map(([key]) => key))
  const limits = Array.isArray(usage.limits) ? usage.limits : []
  for (const [index, rawLimit] of limits.entries()) {
    const limit = object(rawLimit)
    const kind = string(limit?.kind)
    const scope = object(limit?.scope)
    const model = object(scope?.model)
    const scoped = scope !== undefined && Object.values(scope).some((value) => value !== null && value !== undefined)
    if (!scoped && ((kind === 'session' && windows.some((window) => window.id === 'five_hour')) ||
        (kind === 'weekly_all' && windows.some((window) => window.id === 'seven_day')))) {
      continue
    }
    const modelName = string(model?.display_name)
    const label = modelName && string(limit?.group) === 'weekly'
      ? `Weekly · ${modelName}`
      : (modelName ?? string(limit?.display_name) ?? limitKindLabel(kind) ?? (kind ? `Unknown: '${kind}'` : `Unknown limit ${index + 1}`))
    const id = uniqueLimitId(windows, limitId(model, modelName, kind, index))
    const item = percentageWindow(limit, id, label)
    if (item) {
      windows.push(item)
    }
  }
  for (const [key, value] of Object.entries(usage)) {
    if (knownKeys.has(key) || key === 'limits' || key === 'extra_usage' || key === 'spend') {
      continue
    }
    const item = percentageWindow(value, key, `Unknown: '${key}'`)
    if (item) {
      windows.push(item)
    }
  }
  const extra = object(usage.extra_usage)
  if (!currentSpendWindow) {
    const legacySpendWindow = legacyUsageCreditsWindow(extra)
    if (legacySpendWindow) {
      windows.push(legacySpendWindow)
    }
  }
  const balance = money(spend?.balance)
  return {
    balance: balance?.amount,
    balanceUnit: balance?.currency,
    email: session.email,
    id: stored.id,
    label: session.label,
    lastAttemptAt: now,
    lastRefreshAt: now,
    multiplier: planMultiplier(session),
    plan: planLabel(session),
    provider: 'claude',
    status: 'ok',
    windows,
  }
}

function planMultiplier (session: ClaudeSession): number {
  const match = session.rateLimitTier?.match(/^default_claude_max_(\d+)x$/)
  return match ? Number(match[1]) : 1
}

function currencyExponent (currency: string | undefined): number | undefined {
  if (!currency) {
    return undefined
  }
  try {
    return validExponent(new Intl.NumberFormat('en-US', { currency, style: 'currency' }).resolvedOptions().maximumFractionDigits)
  } catch {
    return undefined
  }
}

function expired (session: ClaudeSession): boolean {
  return Boolean(session.expiresAt && Date.parse(session.expiresAt) < Date.now() + 60_000)
}

function headers (accessToken: string): Record<string, string> {
  return {
    accept: 'application/json',
    'anthropic-beta': 'oauth-2025-04-20',
    authorization: `Bearer ${accessToken}`,
    'content-type': 'application/json',
    'user-agent': 'claude-code/2.1.0',
  }
}

async function hydrateProfile (stored: StoredSession, session: ClaudeSession): Promise<ClaudeSession> {
  let raw: unknown
  try {
    raw = await requestJson('https://api.anthropic.com/api/oauth/profile', {
      headers: { ...headers(session.accessToken), 'cache-control': 'no-cache' }
    }, 10_000)
  } catch {
    return session
  }
  const profile = object(raw)
  const organization = object(profile?.organization)
  const organizationType = string(organization?.organization_type)
  const subscriptionType = organizationType ? (SUBSCRIPTION_TYPES[organizationType] ?? organizationType) : undefined
  const updated: ClaudeSession = {
    ...session,
    rateLimitTier: string(organization?.rate_limit_tier) ?? session.rateLimitTier,
    subscriptionType: subscriptionType ?? session.subscriptionType,
  }
  if (updated.rateLimitTier === session.rateLimitTier &&
      updated.subscriptionType === session.subscriptionType) {
    return session
  }
  await writeSession(stored.path, updated)
  return updated
}

function legacyUsageCreditsWindow (extra: Record<string, unknown> | undefined): undefined | UsageWindow {
  if (!extra) {
    return undefined
  }
  const currency = string(extra.currency)?.toUpperCase()
  const exponent = validExponent(number(extra.decimal_places)) ?? currencyExponent(currency) ?? 2
  const divisor = 10 ** exponent
  const used = number(extra.used_credits)
  const limit = number(extra.monthly_limit)
  const normalizedUsed = used === undefined ? undefined : used / divisor
  const normalizedLimit = limit === undefined ? undefined : limit / divisor
  const unlimited = extra.is_enabled === true && extra.monthly_limit === null
  const rawPercent = number(extra.utilization) ?? percentage(normalizedUsed, normalizedLimit) ??
    (unlimited || extra.is_enabled === false ? 0 : undefined)
  if (rawPercent === undefined) {
    return undefined
  }
  const usedPercent = clampPercent(rawPercent)
  return {
    enabled: extra.is_enabled === true ? true : (extra.is_enabled === false ? false : undefined),
    id: 'extra_usage',
    label: usageCreditsLabel(extra.is_enabled, unlimited),
    limit: normalizedLimit,
    remainingPercent: 100 - usedPercent,
    unit: currency,
    unitKind: currency ? 'currency' : undefined,
    unlimited,
    used: normalizedUsed,
    usedPercent,
  }
}

function limitId (
  model: Record<string, unknown> | undefined,
  modelName: string | undefined,
  kind: string | undefined,
  index: number
): string {
  const value = [kind, string(model?.id) ?? modelName].filter(Boolean).join('-')
  const slug = value.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replaceAll(/^-|-$/g, '')
  return slug ? `limit-${slug}` : `limit-${index}`
}

function limitKindLabel (kind: string | undefined): string | undefined {
  if (kind === 'session') {
    return '5 hour'
  }
  if (kind === 'weekly_all') {
    return 'Weekly'
  }
  return undefined
}

function money (raw: unknown): undefined | { amount: number, currency?: string } {
  const value = object(raw)
  const amount = number(value?.amount_minor)
  const exponent = validExponent(number(value?.exponent))
  if (amount === undefined || exponent === undefined) {
    return undefined
  }
  const currency = string(value?.currency)?.toUpperCase()
  return {
    amount: amount / 10 ** exponent,
    ...(currency ? { currency } : {}),
  }
}

function percentage (used: number | undefined, limit: number | undefined): number | undefined {
  return used !== undefined && limit !== undefined && limit > 0 ? used / limit * 100 : undefined
}

function percentageWindow (raw: unknown, id: string, label: string): undefined | UsageWindow {
  const value = object(raw)
  const used = number(value?.percent) ?? number(value?.utilization)
  if (used === undefined) {
    return undefined
  }
  const usedPercent = clampPercent(used)
  return { id, label, remainingPercent: 100 - usedPercent, resetsAt: string(value?.resets_at), usedPercent }
}

function planLabel (session: ClaudeSession): string | undefined {
  const multiplier = session.rateLimitTier?.match(/^default_claude_max_(5x|20x)$/)?.[1]
  if (session.subscriptionType === 'max' && multiplier) {
    return `max · ${multiplier}`
  }
  return session.subscriptionType ?? session.rateLimitTier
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

function uniqueLimitId (windows: UsageWindow[], base: string): string {
  const ids = new Set(windows.map((window) => window.id))
  let candidate = base
  let suffix = 2
  while (ids.has(candidate)) {
    candidate = `${base}-${suffix}`
    suffix += 1
  }
  return candidate
}

function usageCreditsLabel (enabled: unknown, unlimited: boolean): string {
  if (enabled === false) {
    return 'Usage credits monthly · disabled'
  }
  return unlimited ? 'Usage credits monthly · unlimited' : 'Usage credits monthly'
}

function usageCreditsWindow (spend: Record<string, unknown> | undefined): undefined | UsageWindow {
  if (!spend) {
    return undefined
  }
  const used = money(spend.used)
  const limit = money(spend.limit)
  const unlimited = spend.enabled === true && spend.limit === null
  const rawPercent = number(spend.percent) ?? percentage(used?.amount, limit?.amount) ??
    (unlimited || spend.enabled === false ? 0 : undefined)
  if (rawPercent === undefined) {
    return undefined
  }
  const usedPercent = clampPercent(rawPercent)
  const currency = used?.currency ?? limit?.currency
  return {
    enabled: spend.enabled === true ? true : (spend.enabled === false ? false : undefined),
    id: 'spend',
    label: usageCreditsLabel(spend.enabled, unlimited),
    limit: limit?.amount,
    remainingPercent: 100 - usedPercent,
    unit: currency,
    unitKind: currency ? 'currency' : undefined,
    unlimited,
    used: used?.amount,
    usedPercent,
  }
}

function validExponent (value: number | undefined): number | undefined {
  return value !== undefined && Number.isInteger(value) && value >= 0 && value <= 10 ? value : undefined
}

const SUBSCRIPTION_TYPES: Record<string, string> = {
  claude_enterprise: 'enterprise',
  claude_max: 'max',
  claude_pro: 'pro',
  claude_team: 'team',
}
