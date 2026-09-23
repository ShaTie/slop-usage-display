import { describe, expect, it, vi } from 'vitest'

import { fetchZai } from '../src/lib/providers/zai'

describe('z.ai usage', () => {
  it('normalizes the monthly MCP call pool', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      code: 200,
      data: {
        level: 'max',
        limits: [{
          currentValue: 1,
          nextResetTime: 1_786_000_000_000,
          number: 1,
          percentage: 1,
          remaining: 3999,
          type: 'TIME_LIMIT',
          unit: 5,
          usage: 4000,
        }],
      },
      success: true,
    })))

    try {
      const snapshot = await fetchZai({
        id: 'zai:test',
        path: '/tmp/unused.json',
        session: {
          apiKey: 'token',
          label: 'test',
          provider: 'zai',
          version: 1,
        },
      }, '2026-07-13T00:00:00.000Z')

      expect(snapshot.plan).toBe('max · 20x')
      expect(snapshot.multiplier).toBe(20)
      expect(snapshot.windows).toEqual([
        expect.objectContaining({
          id: 'time_limit-0',
          label: 'MCP monthly',
          limit: 4000,
          remainingPercent: 99.975,
          unit: 'calls',
          used: 1,
          usedPercent: 0.025,
        }),
      ])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it.each([
    ['pro', 'pro · 5x'],
    ['lite', 'lite'],
    ['future-tier', 'future-tier'],
  ])('labels the %s plan without hiding unknown tiers', async (level, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      code: 200,
      data: { level, limits: [] },
      success: true,
    })))

    try {
      const snapshot = await fetchZai({
        id: 'zai:test',
        path: '/tmp/unused.json',
        session: {
          apiKey: 'token',
          label: 'test',
          provider: 'zai',
          version: 1,
        },
      }, '2026-07-13T00:00:00.000Z')

      expect(snapshot.plan).toBe(expected)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('uses remaining calls when currentValue is absent', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      code: 200,
      data: {
        limits: [{ percentage: 1, remaining: 3998, type: 'TIME_LIMIT', usage: 4000 }],
      },
      success: true,
    })))

    try {
      const snapshot = await fetchZai({
        id: 'zai:test',
        path: '/tmp/unused.json',
        session: {
          apiKey: 'token',
          label: 'test',
          provider: 'zai',
          version: 1,
        },
      }, '2026-07-13T00:00:00.000Z')

      expect(snapshot.windows[0]).toEqual(expect.objectContaining({ limit: 4000, used: 2 }))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps optional absolute counters for token windows', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      code: 200,
      data: {
        limits: [{ currentValue: 20, percentage: 20, remaining: 80, type: 'TOKENS_LIMIT', usage: 100 }],
      },
      success: true,
    })))

    try {
      const snapshot = await fetchZai({
        id: 'zai:test',
        path: '/tmp/unused.json',
        session: {
          apiKey: 'token',
          label: 'test',
          provider: 'zai',
          version: 1,
        },
      }, '2026-07-13T00:00:00.000Z')

      expect(snapshot.windows[0]).toEqual(expect.objectContaining({
        limit: 100,
        unit: 'tokens',
        used: 20,
        usedPercent: 20,
      }))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('labels the 5-hour and weekly token windows from their durations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      code: 200,
      data: {
        limits: [
          { nextResetTime: 1_785_637_808_992, number: '1', percentage: 12, type: 'TOKENS_LIMIT', unit: '6' },
          { number: '5', percentage: 0, type: 'TOKENS_LIMIT', unit: '3' },
        ],
      },
      success: true,
    })))

    try {
      const snapshot = await fetchZai({
        id: 'zai:test',
        path: '/tmp/unused.json',
        session: {
          apiKey: 'token',
          label: 'test',
          provider: 'zai',
          version: 1,
        },
      }, '2026-07-28T00:00:00.000Z')

      expect(snapshot.windows).toEqual([
        expect.objectContaining({
          label: 'Weekly',
          limit: undefined,
          remainingPercent: 88,
          resetsAt: '2026-08-02T02:30:08.992Z',
          used: undefined,
          usedPercent: 12,
          windowMinutes: 10_080,
        }),
        expect.objectContaining({
          label: '5 hour',
          limit: undefined,
          remainingPercent: 100,
          resetsAt: undefined,
          used: undefined,
          usedPercent: 0,
          windowMinutes: 300,
        }),
      ])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps unknown z.ai quota durations visible with their raw descriptors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      code: 200,
      data: {
        limits: [
          { number: 2, percentage: 17, type: 'TOKENS_LIMIT', unit: 9 },
          { number: 4, percentage: 23, type: 'TIME_LIMIT', unit: 8 },
        ],
      },
      success: true,
    })))

    try {
      const snapshot = await fetchZai({
        id: 'zai:test',
        path: '/tmp/unused.json',
        session: {
          apiKey: 'token',
          label: 'test',
          provider: 'zai',
          version: 1,
        },
      }, '2026-07-28T00:00:00.000Z')

      expect(snapshot.windows.map(({ label }) => label)).toEqual([
        'Tokens · unit 9 × 2',
        'MCP · unit 8 × 4',
      ])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('maps the Coding Plan CREDIT_LIMIT windows to the shared time-window labels', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      code: 200,
      data: {
        level: 'max',
        limits: [
          {
            currentValue: 449,
            nextResetTime: 1_790_018_255_497,
            number: 5,
            percentage: 1,
            remaining: 27550,
            type: 'CREDIT_LIMIT',
            unit: 3,
            usage: 28000,
          },
          {
            currentValue: 11139,
            nextResetTime: 1_790_368_691_983,
            number: 1,
            percentage: 7,
            remaining: 128860,
            type: 'CREDIT_LIMIT',
            unit: 6,
            usage: 140000,
          },
        ],
      },
      success: true,
    })))

    try {
      const snapshot = await fetchZai({
        id: 'zai:test',
        path: '/tmp/unused.json',
        session: {
          apiKey: 'token',
          label: 'test',
          provider: 'zai',
          version: 1,
        },
      }, '2026-09-21T00:00:00.000Z')

      expect(snapshot.windows.map(({ label, usedPercent, windowMinutes }) => ({
        label,
        usedPercent,
        windowMinutes,
      }))).toEqual([
        { label: '5 hour', usedPercent: expect.closeTo(1.6035714285714285, 10), windowMinutes: 300 },
        { label: 'Weekly', usedPercent: expect.closeTo(7.956428571428572, 10), windowMinutes: 10080 },
      ])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
