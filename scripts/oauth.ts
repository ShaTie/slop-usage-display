export type OAuthProvider = 'claude' | 'codex'

const oauth = {
  claude: {
    authorize: 'https://claude.com/cai/oauth/authorize',
    clientId: '9d1c250a-e61b-44d9-88ed-5944d1962f5e',
    extra: { code: 'true' },
    scope: 'user:profile user:inference',
    token: 'https://platform.claude.com/v1/oauth/token',
  },
  codex: {
    authorize: 'https://auth.openai.com/oauth/authorize',
    clientId: 'app_EMoamEEZ73f0CkXaXp7hrann',
    extra: {
      codex_cli_simplified_flow: 'true',
      id_token_add_organizations: 'true',
      originator: 'codex_cli_rs',
    },
    scope: 'openid profile email offline_access api.connectors.read api.connectors.invoke',
    token: 'https://auth.openai.com/oauth/token',
  },
} as const

export function buildAuthorizationUrl (
  provider: OAuthProvider,
  redirectUri: string,
  challenge: string,
  state: string
): string {
  const config = oauth[provider]
  const url = new URL(config.authorize)
  const parameters: Record<string, string> = {
    client_id: config.clientId,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: config.scope,
    state,
    ...config.extra,
  }
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value)
  return url.toString()
}

export function callbackPath (provider: OAuthProvider): string {
  return provider === 'codex' ? '/auth/callback' : '/callback'
}

export function callbackRedirectUri (provider: OAuthProvider, port: number): string {
  return `http://localhost:${port}${callbackPath(provider)}`
}

export function oauthScope (provider: OAuthProvider): string {
  return oauth[provider].scope
}

export function tokenExchangeRequest (
  provider: OAuthProvider,
  redirectUri: string,
  code: string,
  verifier: string,
  state: string
): { init: RequestInit, url: string } {
  const config = oauth[provider]
  const parameters = {
    client_id: config.clientId,
    code,
    code_verifier: verifier,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  }
  if (provider === 'claude') {
    return {
      init: {
        body: JSON.stringify({ ...parameters, state }),
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        method: 'POST',
      },
      url: config.token,
    }
  }
  return {
    init: {
      body: new URLSearchParams(parameters),
      headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      method: 'POST',
    },
    url: config.token,
  }
}
