# ADR-0008: Server runtime: Node 22, Hono, pg, bundled with Vite

- Status: Accepted
- Date: 2026-12-02
- Decided by: Claude, for Jeff. Codex to review.

## Context

The server must run on Railway, share TypeScript code with the browser (ledger and contract), stay small, and be testable without opening a port.

## Decision

- Node 22, TypeScript, [Hono](https://hono.dev) with `@hono/node-server`, and `pg` for Postgres.
- `server/app.ts` builds the Hono app from injected dependencies (database, payments, clock, config), so tests call `app.request(...)` directly.
- `server/config.ts` reads environment variables once, through a zod schema; a missing or bad value stops startup with a plain message.
- Built with Vite's SSR build into `dist-server/` (one bundle, node modules left external). `npm start` runs `node dist-server/main.js`. Dev runs `tsx watch server/main.ts`.
- Endpoints: `GET /healthz` (process up, for Railway), `GET /readyz` (database reachable and migrations current), `GET /api/health` (JSON: version, database, payments provider), `GET /api/openapi.json`, `GET /api/state`, `POST /api/commands/:name`. Everything else serves the built SPA, as `server.mjs` does today.
- With no `DATABASE_URL`, the server still serves the demo and reports `database: "not_configured"`, so Railway keeps working before Postgres is added.

## Why

- Hono is small, typed end to end, runs on Node's fetch types, and tests without a socket.
- Bundling with Vite reuses the existing build tool, so no second compiler.
- Turned down: Express (untyped, callback middleware); Fastify (fine, but heavier and its schema system would compete with zod); no framework (routing, errors and cookies by hand); Node's type stripping (the ledger uses TypeScript-only syntax and extensionless imports).

## Consequences

- New runtime dependencies: `hono`, `@hono/node-server`, `pg`, `zod`. New dev dependencies: `@types/pg`, `@types/node`, `tsx`.
- `server.mjs` is replaced by `server/static.ts` with the same headers and `noindex` rule.
