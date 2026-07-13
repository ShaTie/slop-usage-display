# slop-usage-display

> [!NOTE]
> This codebase was written by AI.

Public, read-only usage dashboard for personal Codex, Claude, and z.ai subscriptions. The page and Prometheus endpoint intentionally expose account emails and do not include authentication.

## Setup

Requires Node.js 22+ and pnpm.

```sh
corepack enable
pnpm install
cp .env.example .env
mkdir -p sessions/{codex,claude,zai}
pnpm dev
```

Configuration:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `SESSION_STORAGE_PATH` | `./sessions` | Writable directory containing provider subdirectories |
| `REFRESH_INTERVAL` | `5m` | Human-readable interval parsed by `timestring` |

The app discovers every `*.json` file in `codex/`, `claude/`, and `zai/`. OAuth files must remain writable because refresh tokens rotate. Each file is rewritten atomically with two-space formatting and mode `0600`.

## Authentication

Each command writes prompts and diagnostics to stderr and emits only session JSON to stdout:

```sh
pnpm auth:codex > sessions/codex/personal.json
pnpm auth:claude > sessions/claude/personal.json
pnpm auth:zai > sessions/zai/personal.json
```

Codex and Claude open a browser-based OAuth PKCE flow with a temporary localhost callback. z.ai requests an API key and region. Run the auth scripts on a machine with a browser, then move the generated files to the service if needed.

## Metrics

`GET /metrics` returns Prometheus text. Metrics include account health/staleness, refresh times, window percentages and reset timestamps, balances, and Codex manual reset credits. Labels include provider, public account label/email, plan, and window.

## Docker

```sh
docker build -t slop-usage-display .
docker run --rm -p 3000:3000 \
  -e SESSION_STORAGE_PATH=/sessions \
  -e REFRESH_INTERVAL=5m \
  -v "$PWD/sessions:/sessions" \
  slop-usage-display
```

The production image runs as a non-root user. Ensure mounted session files and directories are writable by UID `1001` when OAuth tokens need refreshing. Put authentication or TLS in a reverse proxy if required.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
