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
        windows: [
          { id: 'primary', label: '5 hour', limit: 100, remainingPercent: 75, resetsAt: '2026-01-01T01:00:00.000Z', unit: 'USD', used: 25, usedPercent: 25 },
          { enabled: false, id: 'spend', label: 'Usage credits monthly · disabled', remainingPercent: 100, usedPercent: 0 },
          { enabled: true, id: 'spend-enabled', label: 'Usage credits monthly', remainingPercent: 75, usedPercent: 25 },
        ],
      }],
      generatedAt: '2026-01-01T00:00:00.000Z',
      refreshing: false,
      refreshIntervalMs: 300_000,
      revision: 1,
    })
    expect(output).toContain(String.raw`account="A \"label\""`)
    expect(output).toContain('ai_usage_window_remaining_percent')
    expect(output).not.toMatch(/ai_usage_codex_manual_reset_available\{/)
    expect(output).toMatch(/ai_usage_window_used\{[^\n]*unit="USD"[^\n]*\} 25/)
    expect(output).toMatch(/ai_usage_window_limit\{[^\n]*unit="USD"[^\n]*\} 100/)
    expect(output).toContain('ai_usage_codex_reset_credits')
    expect(output).toMatch(/ai_usage_window_enabled\{[^\n]*window="spend"[^\n]*\} 0/)
    expect(output).toMatch(/ai_usage_window_enabled\{[^\n]*window="spend-enabled"[^\n]*\} 1/)
    expect(output).toMatch(/ai_usage_window_used_percent\{[^\n]*window="spend-enabled"[^\n]*\} 25/)
    expect(output).not.toMatch(/ai_usage_window_used_percent\{[^\n]*window="spend"/)
    expect(output.split('\n').find((line) => line.includes('ai_usage_window_enabled') && line.includes('window="spend"'))).not.toContain('window_name')
    expect(output).not.toContain('accessToken')
  })

  it('renders manual reset credits with their expiry timestamps', () => {
    const output = renderMetrics({
      accounts: [{
        email: 'a@example.com',
        id: 'codex:a',
        label: 'A',
        lastAttemptAt: '2026-01-01T00:00:00.000Z',
        lastRefreshAt: '2026-01-01T00:00:00.000Z',
        manualResetCredits: [{
          grantedAt: '2026-09-22T20:46:48.744831Z',
          expiresAt: '2026-10-22T20:46:48.744831Z',
          id: 'RateLimitResetCredit_test',
          status: 'available',
          title: 'Full reset',
        }],
        plan: 'plus',
        provider: 'codex',
        resetCredits: 1,
        status: 'ok',
        windows: [],
      }],
      generatedAt: '2026-01-01T00:00:00.000Z',
      refreshing: false,
      refreshIntervalMs: 300_000,
      revision: 1,
    })
    expect(output).toContain('ai_usage_codex_manual_reset_available')
    expect(output).toMatch(/ai_usage_codex_manual_reset_credits\{[^\n]*\} 1/)
    expect(output).toMatch(/ai_usage_codex_manual_reset_expires_timestamp_seconds\{[^\n]*credit_id="RateLimitResetCredit_test"[^\n]*\} 1792702008\.744/)
  })
})
