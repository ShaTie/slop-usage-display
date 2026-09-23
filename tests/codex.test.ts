import { describe, expect, it, vi } from 'vitest'

import { fetchCodex } from '../src/lib/providers/codex'

const weeklyWindow = (usedPercent: number) => ({
  limit_window_seconds: 604_800,
  reset_at: 1_784_488_959,
  used_percent: usedPercent,
})

describe('Codex usage', () => {
  it('labels windows from their actual duration', async () => {
    const usageResponse = Response.json({
      plan_type: 'plus',
      rate_limit: {
        primary_window: {
          limit_window_seconds: 604_800,
          reset_at: 1_784_488_959,
          used_percent: 22,
        },
        secondary_window: null,
      },
    })
    const resetResponse = Response.json({ available_count: 0 })
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(usageResponse)
      .mockResolvedValueOnce(resetResponse))

    const snapshot = await fetchCodex({
      id: 'codex:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'codex',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      label: 'Weekly',
      windowMinutes: 10_080,
    }))
    expect(snapshot.plan).toBe('plus')
    expect(snapshot.multiplier).toBe(1)
    vi.unstubAllGlobals()
  })

  it('distinguishes the main weekly limit from named additional limits', async () => {
    const usageResponse = Response.json({
      additional_rate_limits: [
        {
          limit_name: 'GPT-5.3-Codex-Spark',
          metered_feature: 'codex_bengalfox',
          rate_limit: { primary_window: weeklyWindow(10) },
        },
        {
          limit_name: 'Code review',
          metered_feature: 'codex_code_review',
          rate_limit: { primary_window: weeklyWindow(20) },
        },
      ],
      plan_type: 'pro',
      rate_limit: { primary_window: weeklyWindow(30) },
    })
    const resetResponse = Response.json({ available_count: 0 })
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(usageResponse)
      .mockResolvedValueOnce(resetResponse))

    const snapshot = await fetchCodex({
      id: 'codex:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'codex',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows.map(({ id, label }) => ({ id, label }))).toEqual([
      { id: 'primary', label: 'Weekly · All other models' },
      { id: 'extra-0', label: 'Weekly · Spark' },
      { id: 'extra-1', label: 'Weekly · Code review' },
    ])
    expect(snapshot.plan).toBe('pro · 20x')
    vi.unstubAllGlobals()
  })

  it('labels the lower Pro tier with its usage multiplier', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(Response.json({
        plan_type: 'prolite',
        rate_limit: { primary_window: weeklyWindow(12) },
      }))
      .mockResolvedValueOnce(Response.json({ available_count: 0 })))

    const snapshot = await fetchCodex({
      id: 'codex:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'codex',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.plan).toBe('pro · 5x')
    expect(snapshot.multiplier).toBe(5)
    vi.unstubAllGlobals()
  })

  it('carries manual reset credits with their expiry into the snapshot', async () => {
    const usageResponse = Response.json({
      plan_type: 'plus',
      rate_limit: { primary_window: weeklyWindow(30) },
    })
    const resetResponse = Response.json({
      available_count: 1,
      credits: [{
        granted_at: '2026-09-22T20:46:48.744831Z',
        expires_at: '2026-10-22T20:46:48.744831Z',
        id: 'RateLimitResetCredit_test',
        status: 'available',
        title: 'Full reset',
      }],
    })
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(usageResponse)
      .mockResolvedValueOnce(resetResponse))

    const snapshot = await fetchCodex({
      id: 'codex:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'codex',
        version: 1,
      },
    }, '2026-09-22T00:00:00.000Z')

    expect(snapshot.resetCredits).toBe(1)
    expect(snapshot.manualResetCredits).toEqual([{
      grantedAt: '2026-09-22T20:46:48.744831Z',
      expiresAt: '2026-10-22T20:46:48.744831Z',
      id: 'RateLimitResetCredit_test',
      status: 'available',
      title: 'Full reset',
    }])
    vi.unstubAllGlobals()
  })
})
