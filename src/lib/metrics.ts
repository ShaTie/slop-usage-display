import type { UsageSnapshot } from './types'

export function renderMetrics (snapshot: UsageSnapshot): string {
  const lines = [
    '# HELP ai_usage_account_up Whether the latest account refresh succeeded.',
    '# TYPE ai_usage_account_up gauge',
    '# HELP ai_usage_account_multiplier Subscription rate multiplier of the account (x1 / x5 / x20).',
    '# TYPE ai_usage_account_multiplier gauge',
    '# HELP ai_usage_window_enabled Whether the provider reports that an optional usage window is enabled.',
    '# TYPE ai_usage_window_enabled gauge',
    '# HELP ai_usage_codex_manual_reset_available Whether the account holds at least one manual rate-limit reset credit.',
    '# TYPE ai_usage_codex_manual_reset_available gauge',
    '# HELP ai_usage_codex_manual_reset_credits Number of manual rate-limit reset credits on the account.',
    '# TYPE ai_usage_codex_manual_reset_credits gauge',
    '# HELP ai_usage_codex_manual_reset_expires_timestamp_seconds When each manual reset credit expires and is lost.',
    '# TYPE ai_usage_codex_manual_reset_expires_timestamp_seconds gauge',
  ]
  for (const account of snapshot.accounts) {
    const base = { account: account.label, email: account.email, plan: account.plan, provider: account.provider }
    lines.push(
      `ai_usage_account_up${labels(base)} ${account.status === 'ok' ? 1 : 0}`,
      `ai_usage_account_stale${labels(base)} ${account.status === 'stale' ? 1 : 0}`,
      `ai_usage_last_refresh_timestamp_seconds${labels(base)} ${timestamp(account.lastRefreshAt)}`,
      `ai_usage_last_attempt_timestamp_seconds${labels(base)} ${timestamp(account.lastAttemptAt)}`
    )
    if (account.balance !== undefined) {
      lines.push(`ai_usage_balance${labels({ ...base, unit: account.balanceUnit })} ${account.balance}`)
    }
    if (account.multiplier !== undefined) {
      lines.push(`ai_usage_account_multiplier${labels(base)} ${account.multiplier}`)
    }
    if (account.resetCredits !== undefined) {
      lines.push(`ai_usage_codex_reset_credits${labels(base)} ${account.resetCredits}`)
    }
    if (account.manualResetCredits?.length) {
      lines.push(`ai_usage_codex_manual_reset_available${labels(base)} 1`)
      lines.push(`ai_usage_codex_manual_reset_credits${labels(base)} ${account.manualResetCredits.length}`)
      for (const credit of account.manualResetCredits) {
        const creditLabels = labels({
          ...base,
          credit_id: credit.id,
          credit_status: credit.status,
          credit_title: credit.title,
        })
        lines.push(`ai_usage_codex_manual_reset_expires_timestamp_seconds${creditLabels} ${timestamp(credit.expiresAt)}`)
      }
    }
    for (const window of account.windows) {
      const windowLabels = { ...base, window: window.id, window_name: window.label }
      if (window.enabled !== undefined) {
        lines.push(`ai_usage_window_enabled${labels({ ...base, window: window.id })} ${window.enabled ? 1 : 0}`)
      }
      if (window.enabled === false) {
        continue
      }
      lines.push(
        `ai_usage_window_used_percent${labels(windowLabels)} ${window.usedPercent}`,
        `ai_usage_window_remaining_percent${labels(windowLabels)} ${window.remainingPercent}`,
        `ai_usage_window_reset_timestamp_seconds${labels(windowLabels)} ${timestamp(window.resetsAt)}`
      )
      if (window.used !== undefined) {
        lines.push(`ai_usage_window_used${labels({ ...windowLabels, unit: window.unit })} ${window.used}`)
      }
      if (window.limit !== undefined) {
        lines.push(`ai_usage_window_limit${labels({ ...windowLabels, unit: window.unit })} ${window.limit}`)
      }
    }
  }
  return `${lines.join('\n')}\n`
}
function escape (value: string): string { return value.replaceAll('\\', '\\\\').replaceAll('\n', String.raw`\n`).replaceAll('"', String.raw`\"`) }
function labels (values: Record<string, string | undefined>): string {
  return `{${Object.entries(values).filter((entry): entry is [string, string] => entry[1] !== undefined).map(([key, value]) => `${key}="${escape(value)}"`).join(',')}}`
}

function timestamp (value?: string): number { return value ? Date.parse(value) / 1000 : 0 }
