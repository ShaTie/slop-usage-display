import { refreshManager } from '../../../lib/refresh-manager'

export const dynamic = 'force-dynamic'

export function GET (): Response {
  return Response.json(refreshManager.status(), {
    headers: {
      'cache-control': 'no-store',
    },
  })
}
