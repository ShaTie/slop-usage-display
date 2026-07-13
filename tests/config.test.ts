import { describe, expect, it } from 'vitest'

import { getConfig, parseDuration } from '../src/lib/config'

describe('configuration', () => {
  it('parses timestring durations in milliseconds', () => { expect(parseDuration('5m')).toBe(300_000) })
  it('rejects intervals below one second', () => { expect(() => parseDuration('500ms')).toThrow() })
  it('validates environment values with defaults', () => {
    expect(getConfig({ SESSION_STORAGE_PATH: '/tmp/sessions' })).toMatchObject({ port: 3000, refreshIntervalMs: 300_000, sessionStoragePath: '/tmp/sessions' })
  })
  it('rejects invalid ports', () => { expect(() => getConfig({ PORT: '70000' })).toThrow() })
})
