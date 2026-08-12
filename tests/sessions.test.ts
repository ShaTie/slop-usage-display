import { chmod, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import pathUtilities from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { loadSessions, persistSession, writeSession } from '../src/lib/sessions'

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
  it('reports an unwritable session directory instead of throwing', async () => {
    const root = await mkdtemp(pathUtilities.join(tmpdir(), 'usage-sessions-'))
    const directory = pathUtilities.join(root, 'codex')
    await mkdir(directory)
    await chmod(directory, 0o500)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const path = pathUtilities.join(directory, 'one.json')
    await expect(persistSession(path, { accessToken: 'token', label: 'one', provider: 'codex', version: 1 }))
      .resolves.toBe(false)
    expect(logged).toHaveBeenCalledOnce()
    await chmod(directory, 0o700)
  })
})

afterEach(() => { vi.restoreAllMocks() })
