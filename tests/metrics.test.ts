import { describe, expect, it } from 'vitest'

import { renderMetrics } from '../src/lib/metrics'

describe('Prometheus rendering', () => {
  it('renders normalized account and window data with escaped labels', () => {
    const output = renderMetrics({
      accounts: [{
        email: 'a@example.com',
        id: 'codex:a',
        label: 'A "label"',
        lastAttemptAt: '2026-01-01T00:00:00.000Z',
        lastRefreshAt: '2026-01-01T00:00:00.000Z',
        plan: 'pro',
        provider: 'codex',
        resetCredits: 2,
        status: 'ok',
        windows: [{ id: 'primary', label: '5 hour', limit: 100, remainingPercent: 75, resetsAt: '2026-01-01T01:00:00.000Z', unit: 'USD', used: 25, usedPercent: 25 }],
      }],
      generatedAt: '2026-01-01T00:00:00.000Z',
      refreshing: false,
      refreshIntervalMs: 300_000,
      revision: 1,
    })
    expect(output).toContain(String.raw`account="A \"label\""`)
    expect(output).toContain('ai_usage_window_remaining_percent')
    expect(output).toMatch(/ai_usage_window_used\{[^\n]*unit="USD"[^\n]*\} 25/)
    expect(output).toMatch(/ai_usage_window_limit\{[^\n]*unit="USD"[^\n]*\} 100/)
    expect(output).toContain('ai_usage_codex_reset_credits')
    expect(output).not.toContain('accessToken')
  })
})
