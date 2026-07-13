# Development Guide

## Project Overview

This is a public Next.js dashboard for personal Codex, Claude, and z.ai subscription usage. It reads account credentials from JSON files, refreshes provider data in memory, renders usage at `/`, and exports the same normalized data as Prometheus metrics at `/metrics`.

The page intentionally exposes configured account names, emails, plans, usage, and reset times. It must never expose access tokens, refresh tokens, API keys, raw provider responses, account IDs, or session filenames.

## Tooling

- Use pnpm. Do not introduce npm or Yarn lockfiles.
- Use TypeScript, Next.js App Router, and Tailwind CSS.
- Use `@bksp/style-guide` for TypeScript and ESLint configuration.
- Use Zod for environment and session-file validation.
- Use `timestring` for human-readable duration parsing.

Run these checks before completing a change:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Code Style

- Write readable block-form control flow. Put braces and operations on separate lines.
- Do not combine multiple actions with commas or semicolons.
- Do not compress object construction or conditionals to save lines.
- Follow the repository ESLint configuration and keep it warning-free.
- Keep comments concise and limited to behavior that is not self-explanatory.

## Architecture

- `src/lib/providers/` contains provider HTTP, refresh, and payload normalization logic.
- `src/lib/sessions.ts` owns session discovery, validation, and atomic credential writes.
- `src/lib/refresh-manager.ts` owns the process-wide snapshot, scheduled refreshes, refresh status, and revision counter.
- `src/lib/types.ts` contains the normalized public snapshot contract.
- `src/app/` contains the dashboard, metrics route, and lightweight refresh-status route.
- `scripts/auth.ts` implements browser OAuth for Codex and Claude and API-key setup for z.ai.

The dashboard and Prometheus exporter must consume the same normalized snapshot. Do not implement separate provider-fetching paths for the page and metrics.

## Refresh Behavior

- Fetch provider usage once at process startup and then according to `REFRESH_INTERVAL`.
- Page loads must read the in-memory snapshot and must not trigger provider requests.
- Preserve the last successful snapshot after transient failures and mark it stale.
- Prevent overlapping refresh cycles and isolate failures by account.
- Increment the refresh revision only after a complete cycle is published.
- The browser polls `/api/status` and refreshes its server-rendered view when refresh state or revision changes.

## Provider Rules

- Codex window labels must be derived from `limit_window_seconds`; do not assume `primary_window` is always the five-hour window.
- Show all Codex additional rate limits and available manual reset credits when returned.
- Claude known windows have friendly labels. Any new top-level object or limit with a numeric percentage must be shown as `Unknown: 'raw_technical_name'` without humanizing the key.
- z.ai supports both global and BigModel CN endpoints and displays every returned quota limit.
- Treat optional or newly added fields as additive. A malformed optional window must not discard otherwise valid account data.

## Sessions and Security

Session files are discovered at:

```text
SESSION_STORAGE_PATH/codex/*.json
SESSION_STORAGE_PATH/claude/*.json
SESSION_STORAGE_PATH/zai/*.json
```

- Keep `sessions/` ignored by Git.
- Session storage must be writable because OAuth refresh tokens can rotate.
- Rewrite refreshed sessions atomically with two-space JSON formatting and mode `0600`.
- Sanitize public errors and logs. Never log authorization headers or provider response bodies.
- Keep `/`, `/metrics`, and `/api/status` public. Authentication belongs in external infrastructure.

## UI Conventions

- Keep the dashboard compact, monospace, dark, and scan-oriented.
- Each usage window occupies its own full-width row.
- Progress fill represents remaining capacity, not used capacity.
- Progress bars use provider colors and fixed warning ticks at 10% and 30% remaining.
- Relative times include exact day, hour, minute, and second components without rounding.
- Account headers keep icon, account name, provider badge, plan badge, email, and status vertically centered without layout shifts.
