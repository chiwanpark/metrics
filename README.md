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

## Entity and API keys

The server has one entity (organization). Set its name in `vars.ENTITY_NAME` in `wrangler.jsonc`. All projects belong to this entity.

Create a user and an API key. Add `--remote` to use the remote database:

```sh
pnpm create-api-key <username> [--email <email>] [--remote]
```

## Logging runs with the W&B SDK

```sh
export WANDB_BASE_URL=http://localhost:5173
export WANDB_API_KEY=<api key>
```

### Resuming and rewinding runs

- `wandb.init(id=..., resume="must")` continues a run after its last step.
- `wandb.init(resume_from="<run id>?_step=<n>", config={...})` rewinds a run to step `n`. The new data continues from step `n + 1`. The server keeps the replaced rows and a copy of their config and summary in `run_rewinds`, so each attempt from the same checkpoint stays available.
- `wandb.init(fork_from="<run id>?_step=<n>")` starts a new run from step `n + 1`.

Each SDK process writes its rows under its own segment ID, so processes that write to the same run at the same time do not overwrite each other.

A `running` run with no request for 5 minutes shows as `crashed`.

## Deployment

```sh
pnpm run deploy
```
