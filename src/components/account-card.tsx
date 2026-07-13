import Image from 'next/image'

import type { AccountSnapshot, UsageWindow } from '../lib/types'

import { TimeValue } from './time-value'

const providerNames = { claude: 'Claude', codex: 'Codex', zai: 'z.ai' }

export function AccountCard ({ account, initialNow }: { account: AccountSnapshot, initialNow: string }) {
  const visibleWindows = account.windows.filter((window) => window.enabled !== false)
  return (
    <article className='border border-[var(--line)] bg-[var(--panel)] rounded-[6px] overflow-hidden'>
      <header className='flex flex-wrap items-start justify-between gap-3 border-b border-[var(--line)] px-4 py-3'>
        <div className='flex min-w-0 items-center gap-3'>
          <div className='flex size-8 shrink-0 items-center justify-center rounded-[4px] border border-[var(--line)] bg-[#1d2024]'>
            <Image alt='' aria-hidden='true' className='size-5' height={20} src={`/providers/${account.provider}.svg`} width={20} />
          </div>
          <div className='flex min-w-0 items-center gap-2'>
            <h2 className='shrink-0 whitespace-nowrap text-sm font-semibold text-white'>{account.label}</h2>
            <span className='shrink-0 border border-[var(--line)] px-1.5 py-0.5 text-[10px] uppercase text-[var(--muted)] rounded-[3px]'>{providerNames[account.provider]}</span>
            {account.plan && <span className='shrink-0 border border-[#31575c] bg-[#16282b] px-1.5 py-0.5 text-[10px] uppercase text-[var(--cyan)] rounded-[3px]'>{account.plan}</span>}
            {account.email && <span className='ml-6 min-w-0 truncate text-xs text-[var(--muted)]'>{account.email}</span>}
          </div>
        </div>
        <div className='flex items-center gap-2 text-xs'>
          <span aria-hidden='true' className={`size-2 rounded-full ${account.status === 'ok' ? 'bg-[var(--green)]' : (account.status === 'stale' ? 'bg-[var(--yellow)]' : 'bg-[var(--red)]')}`} />
          <span className='uppercase text-[var(--muted)]'>{account.status}</span>
        </div>
      </header>

      {account.error && <div className='border-b border-[#5b3030] bg-[#251819] px-4 py-2 text-xs text-[#f1a0a0]'>{account.error}</div>}

      <div className='grid grid-cols-1 gap-px bg-[var(--line)]'>
        {visibleWindows.map((window) => (
          <section className='bg-[var(--panel)] p-4' key={window.id}>
            <div className='mb-3 flex items-start justify-between gap-3 text-xs'>
              <span className='font-medium text-[#d9dce1]'>{window.label}</span>
              <span className='whitespace-nowrap text-[var(--muted)]'>{window.unlimited ? 'unlimited' : `${window.remainingPercent.toFixed(0)}% left`}</span>
            </div>
            <div aria-label={`${window.label} remaining`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={window.remainingPercent} className='relative h-2 overflow-hidden rounded-[2px] bg-[#292c31]' role='progressbar'>
              <div className={`h-full ${providerColor[account.provider]}`} style={{ width: `${window.remainingPercent}%` }} />
              <span aria-hidden='true' className='absolute inset-y-0 left-[25%] z-10 w-0.5 -translate-x-1/2 bg-[var(--red)]' />
              <span aria-hidden='true' className='absolute inset-y-0 left-[50%] z-10 w-0.5 -translate-x-1/2 bg-[var(--yellow)]' />
            </div>
            <div className='mt-3 flex justify-between gap-3 text-[11px] text-[var(--muted)]'>
              <span>{formatUsage(window)}</span>
              <span className='text-right'>reset <TimeValue initialNow={initialNow} value={window.resetsAt} /></span>
            </div>
          </section>
        ))}
        {visibleWindows.length === 0 && <div className='bg-[var(--panel)] p-4 text-xs text-[var(--muted)]'>No usage windows available</div>}
      </div>

      <footer className='flex flex-wrap gap-x-6 gap-y-2 px-4 py-3 text-[11px] text-[var(--muted)]'>
        <span>refreshed <TimeValue initialNow={initialNow} value={account.lastRefreshAt} /></span>
        {account.status !== 'ok' && <span>attempted <TimeValue initialNow={initialNow} value={account.lastAttemptAt} /></span>}
        {account.balance !== undefined && <span>balance <strong className='font-medium text-[#d9dce1]'>{account.balance.toLocaleString()} {account.balanceUnit}</strong></span>}
        {account.resetCredits !== undefined && <span>manual resets <strong className='font-medium text-[#d9dce1]'>{account.resetCredits}</strong></span>}
      </footer>
    </article>
  )
}

const providerColor = {
  claude: 'bg-[#d97757]',
  codex: 'bg-[#10a37f]',
  zai: 'bg-[#6d7cff]',
} as const

function formatUsage (window: UsageWindow): string {
  if (window.used !== undefined && window.limit !== undefined) {
    if (window.unitKind !== 'currency') {
      const suffix = window.unit ? ` ${window.unit}` : ''
      return `${window.used.toLocaleString()} / ${window.limit.toLocaleString()}${suffix}`
    }
    return `${formatValue(window.used, window)} / ${formatValue(window.limit, window)}`
  }
  if (window.unlimited && window.used !== undefined) {
    return `${formatValue(window.used, window)} spent`
  }
  return `${window.usedPercent.toFixed(0)}% used`
}

function formatValue (value: number, window: UsageWindow): string {
  if (window.unitKind === 'currency' && window.unit) {
    try {
      const formatter = new Intl.NumberFormat('en-US', { currency: window.unit, style: 'currency' })
      return formatter.format(value)
    } catch {}
  }
  const suffix = window.unit ? ` ${window.unit}` : ''
  return `${value.toLocaleString()}${suffix}`
}
