import { chmod, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import pathUtilities from 'node:path'
import { z } from 'zod'

import { type Provider, PROVIDERS, type Session, type StoredSession } from './types'

const base = z.object({
  email: z.email().optional(),
  label: z.string().min(1),
  version: z.literal(1),
})
const schemas = {
  claude: base.extend({
    accessToken: z.string().min(1),
    expiresAt: z.iso.datetime().optional(),
    provider: z.literal('claude'),
    rateLimitTier: z.string().optional(),
    refreshToken: z.string().min(1).optional(),
    scopes: z.array(z.string()).optional(),
    subscriptionType: z.string().optional(),
  }),
  codex: base.extend({
    accessToken: z.string().min(1),
    accountId: z.string().min(1).optional(),
    expiresAt: z.iso.datetime().optional(),
    provider: z.literal('codex'),
    refreshToken: z.string().min(1).optional(),
  }),
  zai: base.extend({
    apiKey: z.string().min(1),
    provider: z.literal('zai'),
    region: z.enum(['global', 'cn']).optional(),
  }),
} satisfies Record<Provider, z.ZodType<Session>>

export class SessionFileError extends Error {
  constructor (public readonly provider: Provider, public readonly file: string, message: string) {
    super(message)
  }
}

export async function loadSessions (root: string): Promise<{ errors: SessionFileError[]; sessions: StoredSession[], }> {
  const sessions: StoredSession[] = []
  const errors: SessionFileError[] = []
  for (const provider of PROVIDERS) {
    const directory = pathUtilities.join(root, provider)
    let files: string[] = []
    try {
      const directoryEntries = await readdir(directory)
      files = directoryEntries.filter((file) => file.endsWith('.json')).toSorted()
    } catch {
      continue
    }
    for (const file of files) {
      const path = pathUtilities.join(directory, file)
      try {
        const raw: unknown = JSON.parse(await readFile(path, 'utf8'))
        const session = schemas[provider].parse(raw)
        sessions.push({ id: `${provider}:${pathUtilities.basename(file, '.json')}`, path, session })
      } catch (error) {
        const message = error instanceof z.ZodError ? error.issues.map((issue) => issue.message).join('; ') : 'Invalid JSON'
        errors.push(new SessionFileError(provider, file, message))
      }
    }
  }
  return { errors, sessions }
}

export async function persistSession (path: string, session: Session): Promise<boolean> {
  try {
    await writeSession(path, session)
    return true
  } catch (error) {
    // A session directory the service cannot write to must not hide usage the
    // provider already returned. Keep the refreshed token in memory for this
    // process, report the cause once, and let the account render.
    const reason = error instanceof Error ? error.message : String(error)
    console.error(`Could not persist session ${path}: ${reason}`)
    return false
  }
}

export async function writeSession (path: string, session: Session): Promise<void> {
  await mkdir(pathUtilities.dirname(path), { recursive: true })
  const temporary = `${path}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporary, `${JSON.stringify(session, null, 2)}\n`, { mode: 0o600 })
  await chmod(temporary, 0o600)
  await rename(temporary, path)
}
