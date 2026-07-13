import type { AccountSnapshot, StoredSession } from '../types'

import { fetchClaude } from './claude'
import { fetchCodex } from './codex'
import { fetchZai } from './zai'

export function fetchAccount (stored: StoredSession, now: string): Promise<AccountSnapshot> {
  switch (stored.session.provider) {
    case 'claude': { return fetchClaude(stored, now)
    }
    case 'codex': { return fetchCodex(stored, now)
    }
    case 'zai': { return fetchZai(stored, now)
    }
  }
}
