import { describe, expect, it, vi } from 'vitest'

import { fetchClaude } from '../src/lib/providers/claude'

describe('Claude usage', () => {
  it('surfaces unknown top-level utilization windows', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      future_monthly_window: {
        resets_at: '2026-08-01T00:00:00.000Z',
        utilization: 42,
      },
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      id: 'future_monthly_window',
      label: "Unknown: 'future_monthly_window'",
      usedPercent: 42,
    }))
    vi.unstubAllGlobals()
  })
})
