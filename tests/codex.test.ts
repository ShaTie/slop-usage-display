import { describe, expect, it, vi } from 'vitest'

import { fetchCodex } from '../src/lib/providers/codex'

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
    vi.unstubAllGlobals()
  })
})
