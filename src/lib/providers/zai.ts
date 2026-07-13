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
  const windows: UsageWindow[] = []
  for (const [index, rawLimit] of limits.entries()) {
    const limit = object(rawLimit)
    if (!limit) {
      continue
    }
    const usedPercent = clampPercent(number(limit.percentage) ?? 0)
    const type = string(limit.type) ?? `limit-${index}`
    windows.push({
      id: `${type.toLowerCase()}-${index}`,
      label: type === 'TIME_LIMIT' ? 'MCP monthly' : (type === 'TOKENS_LIMIT' ? 'Tokens' : type),
      limit: number(limit.number),
      remainingPercent: 100 - usedPercent,
      resetsAt: epoch(limit.nextResetTime, true),
      unit: 'tokens',
      used: number(limit.usage) ?? number(limit.currentValue),
      usedPercent,
    })
  }
  return {
    email: session.email,
    id: stored.id,
    label: session.label,
    lastAttemptAt: now,
    lastRefreshAt: now,
    plan: string(data.planName) ?? string(data.plan) ?? string(data.packageName),
    provider: 'zai',
    status: 'ok',
    windows,
  }
}
