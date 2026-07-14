import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import pathUtilities from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { fetchClaude } from '../src/lib/providers/claude'

describe('Claude usage', () => {
  it('parses scoped Fable limits and hydrates the subscription plan', async () => {
    const root = await mkdtemp(pathUtilities.join(tmpdir(), 'claude-profile-'))
    const path = pathUtilities.join(root, 'session.json')
    const fetchMock = vi.fn((input: Request | string | URL, _init?: RequestInit) => {
      const url = typeof input === 'string' ? input : (input instanceof Request ? input.url : input.href)
      if (url.endsWith('/api/oauth/usage')) {
        return Promise.resolve(Response.json({
          five_hour: { resets_at: '2026-07-13T05:00:00.000Z', utilization: 32 },
          limits: [
            { group: 'session', kind: 'session', percent: 32, resets_at: '2026-07-13T05:00:00.000Z' },
            { group: 'weekly', kind: 'weekly_all', percent: 9, resets_at: '2026-07-20T00:00:00.000Z' },
            {
              group: 'weekly',
              is_active: false,
              kind: 'weekly_scoped',
              percent: 0,
              resets_at: '2026-07-20T00:00:00.000Z',
              scope: { model: { display_name: 'Fable', id: null }, surface: null },
            },
          ],
          seven_day: { resets_at: '2026-07-20T00:00:00.000Z', utilization: 9 },
        }))
      }
      if (url.endsWith('/api/oauth/profile')) {
        return Promise.resolve(Response.json({
          account: { email: 'claude@example.com', has_claude_max: true, has_claude_pro: false },
          organization: { organization_type: 'claude_max', rate_limit_tier: 'default_claude_max_20x' },
        }))
      }
      throw new Error(`Unexpected URL: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    try {
      const snapshot = await fetchClaude({
        id: 'claude:test',
        path,
        session: {
          accessToken: 'token',
          label: 'test',
          provider: 'claude',
          rateLimitTier: 'default_claude_max_20x',
          version: 1,
        },
      }, '2026-07-13T00:00:00.000Z')

      expect(snapshot.plan).toBe('max · 20x')
      expect(snapshot.windows).toEqual([
        expect.objectContaining({ id: 'five_hour', label: '5 hour', usedPercent: 32 }),
        expect.objectContaining({ id: 'seven_day', label: 'Weekly', usedPercent: 9 }),
        expect.objectContaining({ id: 'limit-weekly-scoped-fable', label: 'Weekly · Fable', remainingPercent: 100, usedPercent: 0 }),
      ])
      expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(expect.objectContaining({
        rateLimitTier: 'default_claude_max_20x',
        subscriptionType: 'max',
      }))
      const profileCall = fetchMock.mock.calls.find(([input]) => input === 'https://api.anthropic.com/api/oauth/profile')
      const profileHeaders = new Headers(profileCall?.[1]?.headers)
      expect(profileHeaders.get('cache-control')).toBe('no-cache')
    } finally {
      vi.unstubAllGlobals()
      await rm(root, { force: true, recursive: true })
    }
  })

  it('surfaces unknown top-level and array-based percentage windows', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      five_hour: {
        percent: 21,
        resets_at: '2026-07-14T00:00:00.000Z',
      },
      future_daily_window: {
        percent: 42,
        resets_at: '2026-07-14T00:00:00.000Z',
      },
      limits: [{
        group: 'monthly',
        kind: 'future_monthly',
        percent: 17,
        resets_at: '2026-08-01T00:00:00.000Z',
      }, {
        group: 'monthly',
        kind: 'future_monthly',
        percent: 18,
        resets_at: '2026-09-01T00:00:00.000Z',
      }],
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        subscriptionType: 'pro',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows).toEqual([
      expect.objectContaining({ id: 'five_hour', label: '5 hour', usedPercent: 21 }),
      expect.objectContaining({ id: 'limit-future-monthly', label: "Unknown: 'future_monthly'", usedPercent: 17 }),
      expect.objectContaining({ id: 'limit-future-monthly-2', label: "Unknown: 'future_monthly'", usedPercent: 18 }),
      expect.objectContaining({ id: 'future_daily_window', label: "Unknown: 'future_daily_window'", usedPercent: 42 }),
    ])
    vi.unstubAllGlobals()
  })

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

  it('normalizes monthly usage-credit spend from money values', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      spend: {
        balance: { amount_minor: 5000, currency: 'USD', exponent: 2 },
        enabled: true,
        limit: { amount_minor: 10_000, currency: 'USD', exponent: 2 },
        percent: 12.34,
        used: { amount_minor: 1234, currency: 'USD', exponent: 2 },
      },
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        subscriptionType: 'pro',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.balance).toBe(50)
    expect(snapshot.balanceUnit).toBe('USD')
    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      enabled: true,
      id: 'spend',
      label: 'Usage credits monthly',
      limit: 100,
      remainingPercent: 87.66,
      unit: 'USD',
      unitKind: 'currency',
      used: 12.34,
      usedPercent: 12.34,
    }))
    expect(snapshot.windows.some(({ label }) => label === "Unknown: 'spend'")).toBe(false)
    vi.unstubAllGlobals()
  })

  it('marks disabled usage credits without inventing a scale', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      spend: {
        enabled: false,
        limit: null,
        used: { amount_minor: 0, currency: 'USD', exponent: 2 },
      },
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        subscriptionType: 'pro',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      enabled: false,
      id: 'spend',
      label: 'Usage credits monthly · disabled',
      remainingPercent: 100,
      usedPercent: 0,
    }))
    vi.unstubAllGlobals()
  })

  it('marks current unlimited usage credits without inventing a remaining cap', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      spend: {
        enabled: true,
        limit: null,
        percent: null,
        used: { amount_minor: 1234, currency: 'USD', exponent: 2 },
      },
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        subscriptionType: 'pro',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      enabled: true,
      id: 'spend',
      label: 'Usage credits monthly · unlimited',
      remainingPercent: 100,
      unit: 'USD',
      unitKind: 'currency',
      unlimited: true,
      used: 12.34,
      usedPercent: 0,
    }))
    vi.unstubAllGlobals()
  })

  it('normalizes the legacy extra-usage schema without treating spend as balance', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      extra_usage: {
        currency: 'USD',
        decimal_places: 2,
        is_enabled: true,
        monthly_limit: 60_000,
        used_credits: 57_845,
        utilization: 96.4,
      },
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        subscriptionType: 'pro',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.balance).toBeUndefined()
    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      enabled: true,
      id: 'extra_usage',
      label: 'Usage credits monthly',
      limit: 600,
      unit: 'USD',
      unitKind: 'currency',
      used: 578.45,
      usedPercent: 96.4,
    }))
    vi.unstubAllGlobals()
  })

  it('marks disabled legacy usage credits even without utilization', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      extra_usage: {
        currency: 'USD',
        is_enabled: false,
        monthly_limit: null,
        used_credits: 0,
        utilization: null,
      },
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        subscriptionType: 'pro',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      enabled: false,
      id: 'extra_usage',
      label: 'Usage credits monthly · disabled',
      remainingPercent: 100,
      usedPercent: 0,
    }))
    vi.unstubAllGlobals()
  })

  it('uses the currency exponent for legacy unlimited usage credits', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      extra_usage: {
        currency: 'JPY',
        decimal_places: null,
        is_enabled: true,
        monthly_limit: null,
        used_credits: 1234,
        utilization: null,
      },
    }, { status: 200 })))

    const snapshot = await fetchClaude({
      id: 'claude:test',
      path: '/tmp/unused.json',
      session: {
        accessToken: 'token',
        label: 'test',
        provider: 'claude',
        subscriptionType: 'pro',
        version: 1,
      },
    }, '2026-07-13T00:00:00.000Z')

    expect(snapshot.windows).toContainEqual(expect.objectContaining({
      id: 'extra_usage',
      label: 'Usage credits monthly · unlimited',
      unit: 'JPY',
      unitKind: 'currency',
      unlimited: true,
      used: 1234,
    }))
    vi.unstubAllGlobals()
  })

  it('refreshes OAuth tokens with the current JSON request format', async () => {
    const root = await mkdtemp(pathUtilities.join(tmpdir(), 'claude-refresh-'))
    const path = pathUtilities.join(root, 'session.json')
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        access_token: 'new-access-token',
        expires_in: 3600,
        refresh_token: 'new-refresh-token',
        scope: 'user:profile',
      }))
      .mockResolvedValueOnce(Response.json({
        five_hour: { resets_at: '2026-07-13T05:00:00.000Z', utilization: 10 },
      }))
    vi.stubGlobal('fetch', fetchMock)

    try {
      await fetchClaude({
        id: 'claude:test',
        path,
        session: {
          accessToken: 'expired-access-token',
          expiresAt: '2000-01-01T00:00:00.000Z',
          label: 'test',
          provider: 'claude',
          refreshToken: 'refresh-token',
          scopes: ['user:profile', 'user:inference'],
          version: 1,
        },
      }, '2026-07-13T00:00:00.000Z')

      expect(fetchMock.mock.calls[0]?.[0]).toBe('https://platform.claude.com/v1/oauth/token')
      const request = fetchMock.mock.calls[0]?.[1] as RequestInit
      expect(request.headers).toEqual({ accept: 'application/json', 'content-type': 'application/json' })
      if (typeof request.body !== 'string') {
        throw new TypeError('Expected a JSON request body')
      }
      expect(JSON.parse(request.body)).toEqual({
        client_id: '9d1c250a-e61b-44d9-88ed-5944d1962f5e',
        grant_type: 'refresh_token',
        refresh_token: 'refresh-token',
        scope: 'user:profile user:inference',
      })
      expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(expect.objectContaining({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
        scopes: ['user:profile'],
      }))
    } finally {
      vi.unstubAllGlobals()
      await rm(root, { force: true, recursive: true })
    }
  })
})
