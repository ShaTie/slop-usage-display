import path from 'node:path'
import timestring from 'timestring'
import { z } from 'zod'

export interface AppConfig {
  port: number
  refreshIntervalMs: number
  sessionStoragePath: string
}

export function parseDuration (value: string): number {
  let result: number
  try {
    result = timestring(value, 'ms')
  } catch {
    throw new Error(`Invalid duration: ${value}`)
  }
  if (result < 1000) {
    throw new Error('REFRESH_INTERVAL must be at least 1s')
  }
  return result
}

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  REFRESH_INTERVAL: z.string().min(1).default('5m').transform(parseDuration),
  SESSION_STORAGE_PATH: z.string().min(1).default('./sessions'),
})

export function getConfig (environment: Record<string, string | undefined> = process.env): AppConfig {
  const parsed = environmentSchema.parse(environment)
  return {
    port: parsed.PORT,
    refreshIntervalMs: parsed.REFRESH_INTERVAL,
    sessionStoragePath: path.resolve(parsed.SESSION_STORAGE_PATH),
  }
}
