import type { AccountSnapshot, UsageSnapshot } from './types'

import { getConfig } from './config'
import { fetchAccount } from './providers'
import { ProviderError } from './providers/http'
import { loadSessions } from './sessions'

const MAX_CONCURRENCY = 5

export class RefreshManager {
  private accounts = new Map<string, AccountSnapshot>()
  private readonly config = getConfig()
  private inFlight: Promise<void> | undefined
  private initialRefresh: Promise<void> | undefined
  private revision = 0
  private timer?: NodeJS.Timeout

  async ready (): Promise<void> {
    if (!this.initialRefresh) {
      this.start()
    }
    await this.initialRefresh
  }

  async refresh (): Promise<void> {
    if (this.inFlight) {
      return this.inFlight
    }
    this.inFlight = this.runRefresh().finally(() => { this.inFlight = undefined })
    return this.inFlight
  }

  snapshot (): UsageSnapshot {
    return {
      accounts: [...this.accounts.values()].toSorted((accountA, accountB) => (
        accountA.provider.localeCompare(accountB.provider) || accountA.label.localeCompare(accountB.label)
      )),
      generatedAt: new Date().toISOString(),
      refreshing: this.inFlight !== undefined,
      refreshIntervalMs: this.config.refreshIntervalMs,
      revision: this.revision,
    }
  }

  start (): void {
    if (this.timer) {
      return
    }
    this.initialRefresh = this.refresh().catch((error: unknown) => {
      console.error('Initial refresh failed', sanitizedError(error))
    })
    this.timer = setInterval(() => {
      this.refresh().catch((error: unknown) => { console.error('Scheduled refresh failed', sanitizedError(error)) })
    }, this.config.refreshIntervalMs)
    this.timer.unref()
  }

  status (): { refreshing: boolean, revision: number } {
    return {
      refreshing: this.inFlight !== undefined,
      revision: this.revision,
    }
  }

  private async runRefresh (): Promise<void> {
    const { errors, sessions } = await loadSessions(this.config.sessionStoragePath)
    const now = new Date().toISOString()
    const next = new Map<string, AccountSnapshot>()
    for (let index = 0; index < sessions.length; index += MAX_CONCURRENCY) {
      const batch = sessions.slice(index, index + MAX_CONCURRENCY)
      const results = await Promise.all(batch.map(async (stored) => {
        try {
          return await fetchAccount(stored, now)
        } catch (error) {
          const previous = this.accounts.get(stored.id)
          return {
            ...(previous ?? {
              email: stored.session.email,
              id: stored.id,
              label: stored.session.label,
              provider: stored.session.provider,
              windows: [],
            }),
            error: sanitizedError(error),
            lastAttemptAt: now,
            status: previous?.lastRefreshAt ? 'stale' as const : 'error' as const,
          }
        }
      }))
      for (const result of results) next.set(result.id, result)
    }
    for (const [index, error] of errors.entries()) {
      const id = `invalid:${error.provider}:${index}`
      next.set(id, {
        error: error.message,
        id,
        label: 'Invalid session file',
        lastAttemptAt: now,
        provider: error.provider,
        status: 'error',
        windows: [],
      })
    }
    this.accounts = next
    this.revision += 1
  }
}

const PROVIDER_ERRORS: Record<ProviderError['code'], string> = {
  auth: 'Authentication expired',
  invalid_response: 'Provider response was invalid',
  network: 'Provider request failed',
  rate_limit: 'Provider rate limit reached',
  server: 'Provider request failed',
}

function isFilesystemError (error: Error): boolean {
  const code = (error as NodeJS.ErrnoException).code
  return typeof code === 'string' && FILESYSTEM_CODES.has(code)
}

function sanitizedError (error: unknown): string {
  if (error instanceof ProviderError) {
    return PROVIDER_ERRORS[error.code]
  }
  if (!(error instanceof Error)) {
    return 'Refresh failed'
  }
  // Local failures used to be classified by matching the message text, which
  // read a session path ending in `.json` as a malformed provider response and
  // sent operators looking at the wrong system.
  if (isFilesystemError(error)) {
    return 'Session storage is not writable'
  }
  return 'Refresh failed'
}

const FILESYSTEM_CODES = new Set([
  'EACCES',
  'EDQUOT',
  'EISDIR',
  'ELOOP',
  'EMFILE',
  'ENOENT',
  'ENOSPC',
  'ENOTDIR',
  'EPERM',
  'EROFS',
])

const globalRefresh = globalThis as typeof globalThis & { usageRefreshManager?: RefreshManager }
export const refreshManager = globalRefresh.usageRefreshManager ??= new RefreshManager()
refreshManager.start()
