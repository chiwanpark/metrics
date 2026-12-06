# metrics

A lightweight training metric viewer compatible with Weights & Biases. It is a SvelteKit app running on Cloudflare Workers that serves both the web viewer and the HTTP API, and stores data in Cloudflare D1.

## Layout

```
.
├── migrations/           D1 schema migrations
├── src/lib/server/       Server-only modules (D1 access, etc.)
├── src/routes/           Viewer pages and HTTP API
└── wrangler.jsonc        Worker and D1 binding configuration
```

## Prerequisites

- Node.js 22+
- pnpm 12

## Development

```sh
pnpm install
pnpm dev
pnpm check
pnpm lint
pnpm fmt
pnpm build
```

## D1 database

```sh
pnpm wrangler d1 create metrics
pnpm wrangler d1 migrations create DB <name>
pnpm db:migrate:local
pnpm db:migrate:remote
```

Set `database_id` in `wrangler.jsonc` to the ID printed by `d1 create`, and run `pnpm gen` after changing bindings to regenerate `worker-configuration.d.ts`.

## Deployment

```sh
pnpm run deploy
```
