import type { AccountSnapshot, StoredSession, UsageWindow, ZaiSession } from '../types'

import { clampPercent, epoch, number, object, requestJson, string } from './http'

export async function fetchZai (stored: StoredSession, now: string): Promise<AccountSnapshot> {
  const session = stored.session as ZaiSession
  const host = session.region === 'cn' ? 'https://open.bigmodel.cn' : 'https://api.z.ai'
  const raw = await requestJson(`${host}/api/monitor/usage/quota/limit`, { headers: { accept: 'application/json', authorization: `Bearer ${session.apiKey}` } })
  const response = object(raw) ?? {}
  const data = object(response.data)
  if (response.success !== true || number(response.code) !== 200 || !data) {
    throw new Error('Provider returned an unsuccessful quota response')
  }
  const limits = Array.isArray(data.limits) ? data.limits : []
  const rawPlan = string(data.planName) ?? string(data.plan) ?? string(data.packageName) ?? string(data.level)
  const windows: UsageWindow[] = []
  for (const [index, rawLimit] of limits.entries()) {
    const limit = object(rawLimit)
    if (!limit) {
      continue
    }
    const usedPercent = clampPercent(number(limit.percentage) ?? 0)
    const type = string(limit.type) ?? `limit-${index}`
    const normalized = normalizeValues(limit, type, usedPercent)
    const window = windowMetadata(limit, type)
    windows.push({
      id: `${type.toLowerCase()}-${index}`,
      label: window.label,
      limit: normalized.limit,
      remainingPercent: 100 - normalized.usedPercent,
      resetsAt: epoch(limit.nextResetTime, true),
      unit: normalized.unit,
      used: normalized.used,
      usedPercent: normalized.usedPercent,
      windowMinutes: window.windowMinutes,
    })
  }
  return {
    email: session.email,
    id: stored.id,
    label: session.label,
    lastAttemptAt: now,
    lastRefreshAt: now,
    multiplier: planMultiplier(rawPlan),
    plan: planLabel(rawPlan),
    provider: 'zai',
    status: 'ok',
    windows,
  }
}

function planMultiplier (plan: string | undefined): number {
  switch (plan?.trim().toLowerCase()) {
    case 'max': {
      return 20
    }
    case 'pro': {
      return 5
    }
    default: {
      return 1
    }
  }
}

function normalizeValues (limit: Record<string, unknown>, type: string, providerPercent: number): Pick<UsageWindow, 'limit' | 'unit' | 'used' | 'usedPercent'> {
  if (type === 'TIME_LIMIT') {
    return quotaValues(limit, providerPercent, 'calls')
  }
  if (type === 'TOKENS_LIMIT') {
    return quotaValues(limit, providerPercent, 'tokens')
  }
  // The Coding Plan quota endpoint reports token windows as CREDIT_LIMIT with
  // the same unit/number encoding as TOKENS_LIMIT (verified 2026-09-21 against
  // api.z.ai: unit 3 = hours, unit 6 = weeks), so both normalize identically.
  if (type === 'CREDIT_LIMIT') {
    return quotaValues(limit, providerPercent, 'tokens')
  }
  return {
    limit: number(limit.number),
    unit: 'tokens',
    used: number(limit.usage) ?? number(limit.currentValue),
    usedPercent: providerPercent,
  }
}

function planLabel (plan: string | undefined): string | undefined {
  switch (plan?.trim().toLowerCase()) {
    case 'max': {
      return 'max · 20x'
    }
    case 'pro': {
      return 'pro · 5x'
    }
    default: {
      return plan
    }
  }
}

function quotaValues (
  limit: Record<string, unknown>,
  providerPercent: number,
  unit: string
): Pick<UsageWindow, 'limit' | 'unit' | 'used' | 'usedPercent'> {
  const maximum = number(limit.usage)
  const remaining = number(limit.remaining)
  const current = number(limit.currentValue) ?? (
    maximum !== undefined && remaining !== undefined ? maximum - remaining : undefined
  )
  const used = maximum === undefined || current === undefined ? undefined : Math.max(0, Math.min(maximum, current))
  const usedPercent = maximum && used !== undefined ? clampPercent(used / maximum * 100) : providerPercent
  return { limit: maximum, unit, used, usedPercent }
}

function rawWindowLabel (family: string, unit: number | undefined, windowSize: number | undefined): string {
  return `${family} · unit ${unit ?? '?'} × ${windowSize ?? '?'}`
}

function windowMetadata (
  limit: Record<string, unknown>,
  type: string
): Pick<UsageWindow, 'label' | 'windowMinutes'> {
  const windowSize = number(limit.number)
  const unit = number(limit.unit)
  if (type === 'TOKENS_LIMIT' || type === 'CREDIT_LIMIT') {
    if (unit === 3 && windowSize !== undefined && windowSize > 0) {
      return {
        label: windowSize === 5 ? '5 hour' : `${windowSize} ${windowSize === 1 ? 'hour' : 'hours'}`,
        windowMinutes: windowSize * 60,
      }
    }
    if (unit === 6 && windowSize !== undefined && windowSize > 0) {
      return {
        label: windowSize === 1 ? 'Weekly' : `${windowSize} weeks`,
        windowMinutes: windowSize * 7 * 24 * 60,
      }
    }
    return { label: rawWindowLabel(type === 'CREDIT_LIMIT' ? 'Credit' : 'Tokens', unit, windowSize) }
  }
  if (type === 'TIME_LIMIT') {
    return {
      label: unit === 5 && windowSize === 1
        ? 'MCP monthly'
        : rawWindowLabel('MCP', unit, windowSize),
    }
  }
  return { label: type }
}
