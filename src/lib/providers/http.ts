export class ProviderError extends Error {
  constructor (public readonly code: 'auth' | 'invalid_response' | 'network' | 'rate_limit' | 'server', message: string) {
    super(message)
  }
}

export function clampPercent (value: number): number { return Math.max(0, Math.min(100, value)) }

export function epoch (value: unknown, milliseconds = false): string | undefined {
  const parsed = number(value)
  if (parsed === undefined) {
    return undefined
  }
  const date = new Date(milliseconds ? parsed : parsed * 1000)
  return Number.isNaN(date.valueOf()) ? undefined : date.toISOString()
}

export function number (value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value)
  }
  return undefined
}

export function object (value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

export async function requestJson (url: string, init: RequestInit, timeoutMs = 30_000): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url, { ...init, cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    throw new ProviderError('network', 'Provider request failed')
  }
  if (response.status === 401 || response.status === 403) {
    throw new ProviderError('auth', 'Authentication expired')
  }
  if (response.status === 429) {
    throw new ProviderError('rate_limit', 'Provider rate limit reached')
  }
  if (!response.ok) {
    throw new ProviderError('server', `Provider returned HTTP ${response.status}`)
  }
  try {
    return await response.json()
  } catch {
    throw new ProviderError('invalid_response', 'Provider returned invalid JSON')
  }
}
export function string (value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}
