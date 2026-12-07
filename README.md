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

Run `pnpm gen` after changing bindings to regenerate `worker-configuration.d.ts`. The repository keeps a placeholder `database_id` in `wrangler.jsonc`. To run remote commands from your computer, set `database_id` to the ID printed by `d1 create`, but do not commit it.

### Dummy data

To test the viewer, save dummy projects and runs in the local database:

```sh
pnpm db:migrate:local
pnpm db:seed:local
```

The script writes the projects `demo-mnist`, `demo-llm-finetune`, and `demo-empty`. The runs include all run states, `NaN` and `Infinity` values, console logs with stderr lines and ANSI colors, a resumed run with two segments, and a rewound run. Each time you run the script, it replaces the earlier dummy data. The `running` run shows as `crashed` 5 minutes after you run the script.

To remove the dummy data, run `pnpm db:seed:local --clean`.

## Viewer

Open `http://localhost:5173/` after `pnpm dev`. The viewer uses the same URLs as W&B run links: `/<entity>/<project>` shows the runs of a project, and `/<entity>/<project>/runs/<run>` shows a run. A run page has five tabs: Overview (metadata, config, and summary), Charts, Logs (the stdout and stderr of the run), Metrics (the rows from `run.log()`), and System (the system metrics). The viewer does not require an API key. In a deployment, users sign in with Cloudflare Access (see [Cloudflare Access](#cloudflare-access)).

The Charts tab shows a line chart for each numeric metric, grouped in sections by the prefix before the first `/`, and a System section for the system metrics. Keys that differ only in a number segment, such as `system.gpu.0.gpu` and `system.gpu.1.gpu`, share one chart. A run with more than 500 metric lines or 250 system metric lines is sampled: each point is the mean of a range of lines, and a band shows the min and max of the metric values. Drag across a chart to zoom in, and double-click to zoom out. The hover position and zoom apply to all charts of the metrics or of the system metrics.

The X-axis toggle selects Step or Wall time. With Step, the metric charts use `_step` and the system charts use `_runtime`. With Wall time, all charts use `_timestamp`, and the hover position and zoom apply to all charts together. The browser keeps the selection.

The Logs tab shows the last page of the console output by default and scrolls to the end. Lines from stderr have a red mark, and ANSI colors show as colors. You can search the lines (not case-sensitive), show only stdout or stderr, and hide the timestamps. The browser keeps the timestamp selection.

To delete a run, click Delete on the run page. To delete more runs of a project, select them in the runs table and click Delete. To delete a project and all its runs, click Delete project on the project page and type the project name. You cannot undo a deletion.

Each person who can open the viewer can also delete data and create or delete API keys. Use the Access policy to control who can open the viewer.

## Entity and API keys

The server has one user and one entity. Set the entity name in `vars.ENTITY_NAME` in `wrangler.jsonc`. All projects belong to this entity. The server also uses this name as the username, for example in `viewer` of GraphQL and in the author of each run.

All API keys belong to this user. The API keys page (`/api-keys`, the API keys link at the top of the viewer) shows the ID and the creation time of each API key.

- To create an API key, click New API key. The page shows the new key only one time, because the server keeps only a hash of each key. Copy the key before you close the message or open another page.
- To delete an API key, click Delete in its row. Programs that use the key can no longer send data to the server.

You can also use these commands. Add `--remote` to use the remote database:

```sh
pnpm create-api-key [--remote]
pnpm delete-api-key <api key> [--remote]
```

The W&B SDK sends the API key as the password of HTTP Basic authentication, with the username `api`. The server ignores the username.

## Logging runs with the W&B SDK

```sh
export WANDB_BASE_URL=http://localhost:5173
export WANDB_API_KEY=<api key>
```

### Console logs

The SDK sends the stdout and stderr of a run to the server. A resumed run adds its lines after the earlier lines, and a rewind keeps all lines. The `logLines` field of a run in GraphQL returns the lines with cursor pagination (`first` and `after`, or `last` and `before`), as the `RunConsoleLogPage` and `RunConsoleLogTail` operations of the SDK use it. One request returns at most 10,000 lines.

### Resuming and rewinding runs

- `wandb.init(id=..., resume="must")` continues a run after its last step.
- `wandb.init(resume_from="<run id>?_step=<n>", config={...})` rewinds a run to step `n`. The new data continues from step `n + 1`. The server keeps the replaced rows and a copy of their config and summary in `run_rewinds`, so each attempt from the same checkpoint stays available.
- `wandb.init(fork_from="<run id>?_step=<n>")` starts a new run from step `n + 1`.

Each SDK process writes its rows under its own segment ID, so processes that write to the same run at the same time do not overwrite each other.

A `running` run with no request for 5 minutes shows as `crashed`.

### Deleting runs and projects with the API

- The `deleteRun(input: {id})` mutation deletes a run. It has the same form as the `DeleteRun` operation of `Run.delete()` in `wandb.Api()`. `id` is the `id` of the run in GraphQL. The server ignores `deleteArtifacts`.
- The `deleteModel(input: {id})` mutation deletes a project and all its runs. `id` is the `id` of the project in GraphQL.

The server keeps the IDs of deleted runs in `deleted_runs`, as W&B does. You cannot use the ID of a deleted run again in the same project: `wandb.init(id=...)` fails with an error. Thus an SDK process that writes to a run that you delete cannot make the run again. The process stops the upload and continues to train.

## Deployment

GitHub Actions deploys each published release to Cloudflare. The repository is public, so it does not keep the D1 database ID or the Cloudflare Access settings. The Deploy workflow gets them from secrets.

The Worker serves only the custom domain `metrics.chiwanpark.com` (`routes` in `wrangler.jsonc`). Cloudflare makes the DNS record and the certificate of the domain. The `workers.dev` URL and the preview URLs are off. To use a different hostname, change `routes`, and change the hostnames of the Access applications.

You can also deploy from your computer. Set `database_id` in `wrangler.jsonc` first, and do not commit it:

```sh
pnpm db:migrate:remote
pnpm run deploy --var ACCESS_TEAM_DOMAIN:<team domain> --var ACCESS_AUD:<AUD tag>
```

### Releases

Versions follow [Semantic Versioning](https://semver.org), and the version is in `package.json`. The commit messages decide the next version, as [Conventional Commits](https://www.conventionalcommits.org) define. While the version is 0.x, `fix` and `perf` commits increase the patch version, and `feat` commits and breaking changes increase the minor version. Other commits do not make a release.

1. When you push to `main`, the Release workflow (`.github/workflows/release.yaml`) runs `scripts/release-version.sh`. The script uses [git-cliff](https://git-cliff.org) with `cliff.toml` to find the next version. It sets the version in `package.json` and adds a section for it to `CHANGELOG.md`. The workflow then opens or updates the pull request `chore(release): v<version>` on the branch `release-next`.
2. When you merge this pull request, the Release workflow runs the checks and the build. Then it creates a draft GitHub release `v<version>` with the section of `CHANGELOG.md` as its notes.
3. When you publish the draft release, GitHub creates the tag `v<version>`. The Deploy workflow (`.github/workflows/deploy.yaml`) then builds the tag, applies the D1 migrations to the remote database, and deploys the Worker.

To write the changelog of the next version yourself, put a list under `## Unreleased` in `CHANGELOG.md`. If this list is empty, git-cliff writes the section from the commit messages.

To publish a draft release from the command line:

```sh
gh release edit v<version> --draft=false --latest
```

To deploy a release again, for example after a failed deployment, run the Deploy workflow manually with the release tag:

```sh
gh workflow run deploy.yaml -f tag=v<version>
```

The Deploy workflow uses the GitHub environment `production`. Add these secrets to the environment or to the repository. Use secrets, not variables, because GitHub shows the logs of a public repository to everyone and masks only secrets:

- `CLOUDFLARE_API_TOKEN`: an API token with the permissions Account › Workers Scripts › Edit, Account › D1 › Edit, and Zone › Workers Routes › Edit for the zone of the custom domain. Make the token from the "Edit Cloudflare Workers" template and add the D1 permission.
- `CLOUDFLARE_ACCOUNT_ID`: the ID of your Cloudflare account.
- `D1_DATABASE_ID`: the ID of the D1 database. The workflow writes it into `wrangler.jsonc` in place of the placeholder before the migrations and the deployment.
- `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`: the Cloudflare Access settings (see [Cloudflare Access](#cloudflare-access)). The workflow gives them to `wrangler deploy` with `--var`.

If one of the last three secrets is missing, the Deploy workflow stops before it changes the database or the Worker.

The Release workflow opens pull requests with `GITHUB_TOKEN`. In the repository settings, under Actions › General › Workflow permissions, select "Allow GitHub Actions to create and approve pull requests".

### Cloudflare Access

The viewer requires Cloudflare Access authentication. The API endpoints (`/graphql` and `/files/<entity>/<project>/<run>/file_stream`) use API keys and do not require Cloudflare Access, so the W&B SDK can send data.

To set up Cloudflare Access:

1. In Cloudflare One, create a self-hosted Access application for the hostname of the Worker. Add an Allow policy for the users of the viewer.
2. Create a second self-hosted Access application with the destinations `<hostname>/graphql`, `<hostname>/files/*`, and `<hostname>/sdk/*`. Add a Bypass policy that includes Everyone. Access uses the application with the most specific path, so the SDK can send requests to these paths without a sign-in.
3. Set the secret `ACCESS_TEAM_DOMAIN` to your team domain (for example `<team>.cloudflareaccess.com`), and set the secret `ACCESS_AUD` to the Application Audience (AUD) tag of the first application. Keep the empty values in `wrangler.jsonc`.

For each viewer request, the Worker checks the signature, the issuer, the audience, and the expiry time of the token in the `Cf-Access-Jwt-Assertion` header. If the token is missing or not valid, the Worker returns 403. Thus a request that does not go through the Access application, for example to a `workers.dev` URL or a preview URL, cannot open the viewer. Add these hostnames to the Access applications if you use them.

If `ACCESS_TEAM_DOMAIN` or `ACCESS_AUD` is empty, the viewer returns 500. `pnpm dev` does not check Cloudflare Access, but `pnpm preview` does.

The static files of the viewer (JavaScript, CSS, and `robots.txt`) do not go through this check. They do not contain data.
