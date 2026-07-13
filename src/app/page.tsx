import { AccountCard } from '../components/account-card'
import { AutoRefresh } from '../components/auto-refresh'
import { refreshManager } from '../lib/refresh-manager'

export const dynamic = 'force-dynamic'

export default async function Home () {
  await refreshManager.ready()
  const snapshot = refreshManager.snapshot()
  return (
    <main className='mx-auto min-h-screen w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8'>
      <AutoRefresh refreshing={snapshot.refreshing} revision={snapshot.revision} />
      <header className='mb-6 flex items-center justify-between border-b border-[var(--line)] pb-4'>
        <h1 className='text-xl font-semibold text-white sm:text-2xl'>Usage status</h1>
        {snapshot.refreshing && <span className='text-xs text-[var(--cyan)]'>refreshing</span>}
      </header>
      {snapshot.accounts.length > 0
        ? <div className='space-y-4'>{snapshot.accounts.map((account) => <AccountCard account={account} initialNow={snapshot.generatedAt} key={account.id} />)}</div>
        : <div className='border border-dashed border-[var(--line)] px-5 py-12 text-center text-sm text-[var(--muted)] rounded-[6px]'>No account sessions found</div>}
      <footer className='mt-6 flex justify-between border-t border-[var(--line)] pt-4 text-[11px] text-[var(--muted)]'>
        <span>auto-refresh {snapshot.refreshIntervalMs / 60_000}m</span><a className='text-[var(--cyan)] hover:underline' href='/metrics'>metrics</a>
      </footer>
    </main>
  )
}
