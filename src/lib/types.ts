export const PROVIDERS = ['codex', 'claude', 'zai'] as const

export interface ManualResetCredit {
  expiresAt?: string | undefined
  grantedAt?: string | undefined
  id: string
  status?: string | undefined
  title?: string | undefined
}

export interface AccountSnapshot {
  balance?: number | undefined
  balanceUnit?: string | undefined
  email?: string | undefined
  error?: string | undefined
  id: string
  label: string
  lastAttemptAt: string
  lastRefreshAt?: string | undefined
  manualResetCredits?: ManualResetCredit[] | undefined
  multiplier?: number | undefined
  plan?: string | undefined
  provider: Provider
  resetCredits?: number | undefined
  status: 'error' | 'ok' | 'stale'
  windows: UsageWindow[]
}

export interface ClaudeSession extends SessionBase {
  accessToken: string
  expiresAt?: string | undefined
  provider: 'claude'
  rateLimitTier?: string | undefined
  refreshToken?: string | undefined
  scopes?: string[] | undefined
  subscriptionType?: string | undefined
}

export interface CodexSession extends SessionBase {
  accessToken: string
  accountId?: string | undefined
  expiresAt?: string | undefined
  provider: 'codex'
  refreshToken?: string | undefined
}

export type Provider = (typeof PROVIDERS)[number]

export type Session = ClaudeSession | CodexSession | ZaiSession

export interface SessionBase {
  email?: string | undefined
  label: string
  version: 1
}

export interface StoredSession {
  id: string
  path: string
  session: Session
}

export interface UsageSnapshot {
  accounts: AccountSnapshot[]
  generatedAt: string
  refreshing: boolean
  refreshIntervalMs: number
  revision: number
}

export interface UsageWindow {
  enabled?: boolean | undefined
  id: string
  label: string
  limit?: number | undefined
  remainingPercent: number
  resetsAt?: string | undefined
  unit?: string | undefined
  unitKind?: 'currency' | undefined
  unlimited?: boolean | undefined
  used?: number | undefined
  usedPercent: number
  windowMinutes?: number | undefined
}

export interface ZaiSession extends SessionBase {
  apiKey: string
  provider: 'zai'
  region?: 'cn' | 'global' | undefined
}
