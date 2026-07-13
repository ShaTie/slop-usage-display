import { describe, expect, it } from 'vitest'

import { buildAuthorizationUrl, callbackRedirectUri, tokenExchangeRequest } from '../scripts/oauth'

describe('OAuth requests', () => {
  it('uses Claude-compatible localhost callback and JSON token exchange', () => {
    const redirectUri = callbackRedirectUri('claude', 53_338)
    const authorization = new URL(buildAuthorizationUrl('claude', redirectUri, 'challenge', 'state'))

    expect(redirectUri).toBe('http://localhost:53338/callback')
    expect(`${authorization.origin}${authorization.pathname}`).toBe('https://claude.com/cai/oauth/authorize')
    expect(authorization.searchParams.get('code')).toBe('true')
    expect(authorization.searchParams.get('redirect_uri')).toBe(redirectUri)
    expect(authorization.searchParams.get('scope')).toBe('user:profile user:inference')

    const request = tokenExchangeRequest('claude', redirectUri, 'code', 'verifier', 'state')
    expect(request.url).toBe('https://platform.claude.com/v1/oauth/token')
    expect(request.init.headers).toEqual({ accept: 'application/json', 'content-type': 'application/json' })
    if (typeof request.init.body !== 'string') {
      throw new TypeError('Expected a JSON request body')
    }
    expect(JSON.parse(request.init.body)).toEqual({
      client_id: '9d1c250a-e61b-44d9-88ed-5944d1962f5e',
      code: 'code',
      code_verifier: 'verifier',
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
      state: 'state',
    })
  })

  it('keeps the Codex callback path and form-encoded token exchange', () => {
    const redirectUri = callbackRedirectUri('codex', 1455)
    const request = tokenExchangeRequest('codex', redirectUri, 'code', 'verifier', 'state')

    expect(redirectUri).toBe('http://localhost:1455/auth/callback')
    expect(request.init.body).toBeInstanceOf(URLSearchParams)
    expect(request.init.headers).toEqual({ accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' })
  })
})
