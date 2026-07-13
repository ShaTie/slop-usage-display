import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import pathUtilities from 'node:path'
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
