import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { AccountCard } from '../src/components/account-card'

describe('AccountCard', () => {
  it('renders visible warning ticks at 25 and 50 percent remaining', () => {
    const html = renderToStaticMarkup(
      <AccountCard
        account={{
          id: 'claude:test',
          label: 'test',
          lastAttemptAt: '2026-07-13T00:00:00.000Z',
          lastRefreshAt: '2026-07-13T00:00:00.000Z',
          provider: 'claude',
          status: 'ok',
          windows: [{
            id: 'five_hour',
            label: '5 hour',
            remainingPercent: 40,
            usedPercent: 60,
          }],
        }}
        initialNow='2026-07-13T00:00:00.000Z'
      />
    )

    expect(html).toContain('left-[25%]')
    expect(html).toContain('left-[50%]')
    expect(html).toContain('w-0.5')
    expect(html).not.toContain('left-[10%]')
    expect(html).not.toContain('left-[30%]')
  })

  it('renders currency and quota units for absolute counters', () => {
    const html = renderToStaticMarkup(
      <AccountCard
        account={{
          id: 'claude:test',
          label: 'test',
          lastAttemptAt: '2026-07-13T00:00:00.000Z',
          provider: 'claude',
          status: 'ok',
          windows: [{
            id: 'spend',
            label: 'Usage credits monthly',
            limit: 100,
            remainingPercent: 87.66,
            unit: 'USD',
            unitKind: 'currency',
            used: 12.34,
            usedPercent: 12.34,
          }, {
            id: 'mcp',
            label: 'MCP monthly',
            limit: 4000,
            remainingPercent: 99.975,
            unit: 'calls',
            used: 1,
            usedPercent: 0.025,
          }, {
            id: 'unlimited',
            label: 'Usage credits monthly · unlimited',
            remainingPercent: 100,
            unit: 'USD',
            unitKind: 'currency',
            unlimited: true,
            used: 12.34,
            usedPercent: 0,
          }],
        }}
        initialNow='2026-07-13T00:00:00.000Z'
      />
    )

    expect(html).toContain('$12.34 / $100.00')
    expect(html).toContain('1 / 4,000 calls')
    expect(html).toContain('$12.34 spent')
    expect(html).toContain('unlimited')
  })

  it('hides explicitly disabled usage windows', () => {
    const html = renderToStaticMarkup(
      <AccountCard
        account={{
          id: 'claude:test',
          label: 'test',
          lastAttemptAt: '2026-07-13T00:00:00.000Z',
          provider: 'claude',
          status: 'ok',
          windows: [{
            enabled: false,
            id: 'spend',
            label: 'Usage credits monthly · disabled',
            remainingPercent: 100,
            usedPercent: 0,
          }],
        }}
        initialNow='2026-07-13T00:00:00.000Z'
      />
    )

    expect(html).not.toContain('Usage credits monthly · disabled')
    expect(html).toContain('No usage windows available')
  })
})
