import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import pathUtilities from 'node:path'
import { describe, expect, it } from 'vitest'

import { loadSessions, writeSession } from '../src/lib/sessions'

describe('session storage', () => {
  it('loads valid accounts independently from invalid files', async () => {
    const root = await mkdtemp(pathUtilities.join(tmpdir(), 'usage-sessions-'))
    const directory = pathUtilities.join(root, 'zai')
    await mkdir(directory)
    await writeFile(pathUtilities.join(directory, 'valid.json'), JSON.stringify({ apiKey: 'secret', label: 'one', provider: 'zai', version: 1 }))
    await writeFile(pathUtilities.join(directory, 'invalid.json'), '{')
    const result = await loadSessions(root)
    expect(result.sessions).toHaveLength(1)
    expect(result.errors).toHaveLength(1)
  })
  it('writes two-space JSON with restrictive permissions', async () => {
    const root = await mkdtemp(pathUtilities.join(tmpdir(), 'usage-sessions-'))
    const path = pathUtilities.join(root, 'codex', 'one.json')
    await writeSession(path, { accessToken: 'token', label: 'one', provider: 'codex', version: 1 })
    expect(await readFile(path, 'utf8')).toContain('  "provider"')
    const fileStat = await stat(path)
    expect(fileStat.mode & 0o777).toBe(0o600)
  })
})
