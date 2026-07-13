import { renderMetrics } from '../../lib/metrics'
import { refreshManager } from '../../lib/refresh-manager'

export const dynamic = 'force-dynamic'

export function GET (): Response {
  return new Response(renderMetrics(refreshManager.snapshot()), {
    headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; version=0.0.4; charset=utf-8' },
  })
}
