import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { stderr, stdin } from 'node:process'
import { createInterface } from 'node:readline/promises'

import type { ClaudeSession, CodexSession, Session, ZaiSession } from '../src/lib/types'
import type { OAuthProvider } from './oauth'

import { buildAuthorizationUrl, callbackPath, callbackRedirectUri, oauthScope, tokenExchangeRequest } from './oauth'

function base64Url (buffer: Buffer): string { return buffer.toString('base64url') }
async function browserAuth (provider: OAuthProvider, label: string): Promise<Session> {
  const verifier = base64Url(randomBytes(48))
  const state = base64Url(randomBytes(24))
  const challenge = base64Url(createHash('sha256').update(verifier).digest())
  const listener = await callback(provider)
  const url = buildAuthorizationUrl(provider, listener.redirectUri, challenge, state)
  stderr.write(`Opening ${provider} authorization in your browser...\n${url}\n`)
  openBrowser(url)
  const returned = await listener.result
  if (returned.state !== state) {
    throw new Error('OAuth state mismatch')
  }
  const request = tokenExchangeRequest(provider, listener.redirectUri, returned.code, verifier, state)
  const response = await fetch(request.url, request.init)
  if (!response.ok) {
    throw new Error(`Token exchange failed with HTTP ${response.status}`)
  }
  const tokens = await response.json() as Record<string, unknown>
  const accessToken = typeof tokens.access_token === 'string' ? tokens.access_token : ''
  const refreshToken = typeof tokens.refresh_token === 'string' ? tokens.refresh_token : ''
  if (!accessToken) {
    throw new Error('Token response did not contain an access token')
  }
  const identityToken = typeof tokens.id_token === 'string' ? tokens.id_token : accessToken
  const claims = decodeClaims(identityToken)
  const expiresIn = Number(tokens.expires_in ?? 0)
  const common = { accessToken, email: typeof claims.email === 'string' ? claims.email : undefined, expiresAt: expiresIn ? new Date(Date.now() + expiresIn * 1000).toISOString() : undefined, label, refreshToken: refreshToken || undefined, version: 1 as const }
  if (provider === 'codex') {
    const auth = claims['https://api.openai.com/auth'] as Record<string, unknown> | undefined
    return { ...common, accountId: typeof auth?.chatgpt_account_id === 'string' ? auth.chatgpt_account_id : undefined, provider } satisfies CodexSession
  }
  const grantedScope = typeof tokens.scope === 'string' ? tokens.scope : oauthScope(provider)
  const scopes = grantedScope.split(' ').filter(Boolean)
  return { ...common, provider, scopes } satisfies ClaudeSession
}

async function callback (
  provider: OAuthProvider
): Promise<{ redirectUri: string, result: Promise<{ code: string, state: string }> }> {
  const path = callbackPath(provider)
  const requestedPorts = provider === 'codex' ? [1455, 1457] : [0]
  let resolveResult!: (value: { code: string, state: string }) => void
  let rejectResult!: (error: Error) => void
  const result = new Promise<{ code: string, state: string }>((resolve, reject) => {
    resolveResult = resolve
    rejectResult = reject
  })
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== path) {
      response.writeHead(404).end()
      return
    }
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    const error = url.searchParams.get('error')
    response.writeHead(code ? 200 : 400, { 'content-type': 'text/plain; charset=utf-8' })
    response.end(code ? 'Authentication complete. You can close this tab.' : 'Authentication failed. Return to the terminal.')
    server.close()
    if (!code || !state) {
      rejectResult(new Error(error ?? 'OAuth callback did not include a code'))
    } else {
      resolveResult({ code, state })
    }
  })
  let listeningError: unknown
  for (const requestedPort of requestedPorts) {
    try {
      await listen(server, requestedPort)
      listeningError = undefined
      break
    } catch (error) {
      listeningError = error
    }
  }
  if (listeningError) {
    throw listeningError instanceof Error ? listeningError : new Error('Could not start OAuth callback server')
  }
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Could not start OAuth callback server')
  }
  return { redirectUri: callbackRedirectUri(provider, address.port), result }
}

function decodeClaims (token?: string): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(token?.split('.', 2)[1] ?? '', 'base64url').toString()) as Record<string, unknown>
  } catch {
    return {}
  }
}

async function listen (server: ReturnType<typeof createServer>, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const handleError = (error: Error) => {
      server.off('listening', handleListening)
      reject(error)
    }
    const handleListening = () => {
      server.off('error', handleError)
      resolve()
    }
    server.once('error', handleError)
    server.once('listening', handleListening)
    server.listen(port, '127.0.0.1')
  })
}

async function main (): Promise<void> {
  const provider = process.argv[2]
  if (provider !== 'codex' && provider !== 'claude' && provider !== 'zai') {
    throw new Error('Usage: auth.ts <codex|claude|zai>')
  }
  const prompt = createInterface({ input: stdin, output: stderr })
  const labelAnswer = await prompt.question('Account label: ')
  const label = labelAnswer.trim()
  if (!label) {
    throw new Error('Account label is required')
  }
  let session: Session
  if (provider === 'zai') {
    const apiKeyAnswer = await prompt.question('z.ai API key: ')
    const regionAnswer = await prompt.question('Region [global/cn] (global): ')
    const apiKey = apiKeyAnswer.trim()
    const region = regionAnswer.trim()
    if (!apiKey) {
      throw new Error('API key is required')
    }
    session = { apiKey, label, provider, region: region === 'cn' ? 'cn' : 'global', version: 1 } satisfies ZaiSession
  } else {
    session = await browserAuth(provider, label)
  }
  prompt.close()
  process.stdout.write(`${JSON.stringify(session, null, 2)}\n`)
}

function openBrowser (url: string): void {
  const command = process.platform === 'darwin' ? 'open' : (process.platform === 'win32' ? 'cmd' : 'xdg-open')
  const arguments_ = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  spawn(command, arguments_, { detached: true, stdio: 'ignore' }).unref()
}

// This script is executed by tsx in CommonJS mode, which does not support top-level await.
// eslint-disable-next-line unicorn/prefer-top-level-await
main().catch((error: unknown) => {
  stderr.write(`Authentication failed: ${error instanceof Error ? error.message : 'Unknown error'}\n`)
  process.exitCode = 1
})
