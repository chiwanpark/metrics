# metrics

A lightweight training metric viewer compatible with Weights & Biases. It is a SvelteKit app running on Cloudflare Workers that serves both the web viewer and the HTTP API, stores data in Cloudflare D1, and stores artifact files in Cloudflare R2.

## Layout

```
.
├── migrations/           D1 schema migrations
├── src/lib/server/       Server-only modules (D1 access, etc.)
├── src/routes/           Viewer pages and HTTP API
└── wrangler.jsonc        Worker, D1, and R2 binding configuration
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

## R2 bucket

Artifact files are in an R2 bucket (the `ARTIFACTS` binding). Create it once before the first deployment. `pnpm dev` uses a local bucket and does not need it.

To keep artifact files in Azure Blob Storage instead, see [Azure Blob Storage](#azure-blob-storage). The deployment still needs the bucket for the binding, but the server does not use it then.

```sh
pnpm wrangler r2 bucket create <bucket name>
```

The repository keeps a placeholder `bucket_name` in `wrangler.jsonc`. To deploy from your computer, set `bucket_name` to the name of your bucket, but do not commit it.

## Viewer

Open `http://localhost:5173/` after `pnpm dev`. The viewer uses the same URLs as W&B run links: `/<entity>/<project>` shows the runs of a project, and `/<entity>/<project>/runs/<run>` shows a run. A run page has six tabs: Overview (metadata, config, and summary), Charts, Logs (the stdout and stderr of the run), Metrics (the rows from `run.log()`), System (the system metrics), and Artifacts (the artifact versions that the run logged and used). The viewer does not require an API key. In a deployment, users sign in with Cloudflare Access (see [Cloudflare Access](#cloudflare-access)).

The Charts tab shows a line chart for each numeric metric, grouped in sections by the prefix before the first `/`, and a System section for the system metrics. The sections start closed, and the viewer loads the data of a section's charts when you open it, so a run with many metrics does not load the charts you do not look at. Refresh reloads only the charts of the open sections. Keys that differ only in a number segment, such as `system.gpu.0.gpu` and `system.gpu.1.gpu`, share one chart. A run with more than 500 metric lines or 250 system metric lines is sampled: each point is the mean of a range of lines, and a band shows the min and max of the metric values. Drag across a chart to zoom in, and double-click to zoom out. The hover position and zoom apply to all charts of the metrics or of the system metrics.

The X-axis toggle selects Step, Wall time, or Real time. With Step, the metric charts use `_step` and the system charts use `_runtime`. With Wall time, all charts use the wall clock time since the start of the run: `_timestamp` minus the earliest `_timestamp` of the run's metrics and system metrics, so the runs on the Compare page start at 0. With Real time, all charts use `_timestamp` as a date and time. With Wall time and Real time, the hover position and zoom apply to all charts together. The browser keeps the selection.

Drag across a chart to zoom in on a range of the x-axis. Reset zoom shows the whole range of all charts again; double-clicking a chart also resets its zoom.

To compare runs, select up to 10 runs in the runs table of a project and click Compare. `/<entity>/<project>/compare?run=<run>&run=<run>` shows a chart for each metric and system metric, with a line of a different color for each run, and has the same search, X-axis, and smoothing controls as the Charts tab. Clear the checkbox of a run to hide it in the charts, or click × to remove it from the comparison.

The Logs tab shows the last page of the console output by default and scrolls to the end. Lines from stderr have a red mark, and ANSI colors show as colors. You can search the lines (not case-sensitive), show only stdout or stderr, and hide the timestamps. The browser keeps the timestamp selection.

When a run was resumed, the Logs tab shows the output of each segment (the initial run and each resume) one after another, with a header row at the start of each segment, so the lines of different segments are not interleaved even when their line numbers overlap. The segment filter shows only the lines of one segment. Download and Copy all write the segments in the same order.

The Artifacts link on a project page lists the artifacts of the project. `/<entity>/<project>/artifacts/<type>/<name>` lists the versions of an artifact, and `/<entity>/<project>/artifacts/<type>/<name>/<version or alias>` shows a version with its aliases, tags, metadata, the runs that use it, and its files. Click a file to download it.

To edit a run, use its Overview tab. Click × on a tag to remove it, or click Add tag to add one (at most 64 characters). In the Summary panel, click Add to add a key, or point at a key and click Edit or Delete. A value is JSON, such as `0.95`, `"text"`, `NaN`, or `{"a": 1}`; other text is saved as a string. Keys with a dot in the panel are nested objects: Edit and Delete change only that nested key, and deleting the last key of an object also deletes the object. Add always adds a top-level key. While a run is running, the SDK sends the whole summary again with each update, so it can replace your changes. The public API (`run.tags`, `run.summary`, and `run.update()` of `wandb.Api()`) also changes tags and the summary.

To delete a run, click Delete on the run page. Its artifacts stay in the project. To delete a project and all its runs and artifacts, click Delete project on the project page and type the project name. To delete an artifact version or an artifact with all its versions, click Delete on its page. To delete several items at once, select them in a list and click Delete in the toolbar: runs in the runs table of a project, projects in the project list, artifacts in the artifact list of a project, versions in the version list of an artifact, and the output artifacts in the Artifacts tab of a run. To delete several projects or artifacts, type the text that the dialog shows. You cannot undo a deletion.

Each person who can open the viewer can also edit and delete data and create or delete API keys. Use the Access policy to control who can open the viewer.

## Entity and API keys

The server has one user and one entity. Set the entity name in `vars.ENTITY_NAME` in `wrangler.jsonc`. All projects belong to this entity. The server also uses this name as the username, for example in `viewer` of GraphQL and in the author of each run.

All API keys belong to this user. The API keys page (`/api-keys`, the API keys link at the top of the viewer) shows the ID and the creation time of each API key.

- To create an API key, click New API key. The page shows the new key only one time, because the server keeps only a hash of each key. Copy the key before you close the message or open another page.
- To delete an API key, click Delete in its row. To delete several keys, select them and click Delete in the toolbar. Programs that use a deleted key can no longer send data to the server.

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

### Artifacts

`run.log_artifact()`, `run.use_artifact()`, `artifact.download()`, and the artifact methods of `wandb.Api()`, for example `api.artifact("<project>/<name>:<version or alias>")`, `api.artifacts()`, `api.artifact_collections()`, `run.logged_artifacts()`, `artifact.save()`, and `artifact.delete()`, work with the server. A new version that has the same files as the latest version is not saved again, as in W&B. Each version gets the alias `latest` when it is the newest version.

The server keeps each file once in R2 (or in [Azure Blob Storage](#azure-blob-storage)) under the MD5 digest of its content, so versions with the same file share it. When you delete a version, the server deletes its files that no other version uses.

The SDK uploads and downloads files with signed URLs that stay valid for 24 hours, directly to and from the storage. A deployment needs the R2 secrets below or the [Azure Blob Storage](#azure-blob-storage) secrets. Without them, the server rejects new artifacts with an error (`artifact uploads are disabled ...`), and the SDK can only download the existing artifacts of the R2 bucket, through the Worker (`/sdk/objects/...`). The Worker does not take uploads, because a Worker request body can be at most 100 MB on the Free and Pro plans, and the SDK uploads a file in parts only when it is 2 GiB or larger. To use R2, create an R2 API token with Object Read & Write permission for the bucket, and set these secrets:

```sh
pnpm wrangler secret put R2_ACCOUNT_ID
pnpm wrangler secret put R2_BUCKET_NAME
pnpm wrangler secret put R2_ACCESS_KEY_ID
pnpm wrangler secret put R2_SECRET_ACCESS_KEY
```

`R2_BUCKET_NAME` is the name of the bucket of the `ARTIFACTS` binding. The server then gives the SDK presigned URLs of the R2 S3 API (`<account id>.r2.cloudflarestorage.com`). `pnpm dev` ignores these secrets, because its `ARTIFACTS` binding is a local bucket. Instead, it takes uploads through the Worker and needs no secrets.

#### Azure Blob Storage

The server can keep artifact files in a container of an Azure storage account instead of R2. Create a storage account (Standard, StorageV2) and a container, and set these secrets:

```sh
pnpm wrangler secret put AZURE_STORAGE_ACCOUNT    # the name of the storage account
pnpm wrangler secret put AZURE_STORAGE_KEY        # an access key of the account
pnpm wrangler secret put AZURE_STORAGE_CONTAINER  # the name of the container
```

To get an access key, run `az storage account keys list --account-name <account> --query "[0].value" -o tsv`. The optional secret `AZURE_STORAGE_ENDPOINT` is the URL of the Blob service; the default is `https://<account>.blob.core.windows.net`.

When these three secrets are set, the server keeps all artifact files and manifests in the container, under the same keys as in R2 (`artifacts/objects/<md5>` and `artifacts/manifests/...`), and ignores the R2 secrets. The SDK uploads and downloads files directly to and from Azure with SAS URLs that stay valid for 24 hours, so the 100 MB limit of the Worker does not apply. The viewer and the `/artifacts/...` downloads of the SDK read the files through the Worker. To delete files, the server sends Blob Batch requests of up to 256 deletions.

- The SDK uploads a file to Azure in blocks of 1 MiB, and a blob can have at most 50,000 blocks. Thus a file can be at most 50,000 MiB (about 48.8 GiB). The server rejects larger files when the SDK asks for upload URLs.
- The server does not copy files between R2 and Azure. If you switch the storage of a server that has artifacts, copy the `artifacts/` keys of the bucket to the container first, for example with [rclone](https://rclone.org). Otherwise the downloads of the old files fail, and a new version that has a file of an old version does not upload it again, because the server finds the file in the database.
- `pnpm dev` ignores these secrets unless `AZURE_STORAGE_ENDPOINT` is set, so that a local database does not delete the files of a deployment.

To test with [Azurite](https://github.com/Azure/Azurite), the local Azure Storage emulator, start it and create a container:

```sh
npx azurite-blob --location .wrangler/azurite --skipApiVersionCheck
az storage container create -n artifacts --connection-string "UseDevelopmentStorage=true"
```

`--skipApiVersionCheck` is needed because the SDK uploads with a newer API version than Azurite knows. Then put these lines in `.env` and run `pnpm dev`. The key is the fixed key of the Azurite account.

```sh
AZURE_STORAGE_ACCOUNT=devstoreaccount1
AZURE_STORAGE_KEY=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==
AZURE_STORAGE_CONTAINER=artifacts
AZURE_STORAGE_ENDPOINT=http://127.0.0.1:10000/devstoreaccount1
```

The server does not support these W&B features:

- Artifact digests with xxHash. The server tells the SDK to use MD5.
- Incremental artifacts (`incremental=True`) and distributed artifacts (`run.upsert_artifact()` and `run.finish_artifact()`).
- Linking artifacts to the registry or to portfolios (`run.link_artifact()` and `artifact.link()`).
- Artifact TTL. The server keeps the TTL but does not delete expired versions.

References (`artifact.add_reference()`) keep only the URI and the digest. The SDK reads the files of a reference from its URI.

### Deleting runs and projects with the API

- The `deleteRun(input: {id, deleteArtifacts})` mutation deletes a run. It has the same form as the `DeleteRun` operation of `Run.delete()` in `wandb.Api()`. `id` is the `id` of the run in GraphQL. With `deleteArtifacts: true`, it also deletes the artifact versions that the run logged.
- The `deleteModel(input: {id})` mutation deletes a project and all its runs and artifacts. `id` is the `id` of the project in GraphQL.

The server keeps the IDs of deleted runs in `deleted_runs`, as W&B does. You cannot use the ID of a deleted run again in the same project: `wandb.init(id=...)` fails with an error. Thus an SDK process that writes to a run that you delete cannot make the run again. The process stops the upload and continues to train.

## Deployment

GitHub Actions deploys each published release to Cloudflare. The repository is public, so it does not keep the D1 database ID or the Cloudflare Access settings. The Deploy workflow gets them from secrets.

The Worker serves only the custom domain `metrics.chiwanpark.com` (`routes` in `wrangler.jsonc`). Cloudflare makes the DNS record and the certificate of the domain. The `workers.dev` URL and the preview URLs are off. To use a different hostname, change `routes`, and change the hostnames of the Access applications.

You can also deploy from your computer. Set `database_id` and `bucket_name` in `wrangler.jsonc` first, and do not commit them:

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

- `CLOUDFLARE_API_TOKEN`: an API token with the permissions Account › Workers Scripts › Edit, Account › D1 › Edit, Account › Workers R2 Storage › Edit, and Zone › Workers Routes › Edit for the zone of the custom domain. Make the token from the "Edit Cloudflare Workers" template and add the D1 permission.
- `CLOUDFLARE_ACCOUNT_ID`: the ID of your Cloudflare account.
- `D1_DATABASE_ID`: the ID of the D1 database. The workflow writes it into `wrangler.jsonc` in place of the placeholder before the migrations and the deployment.
- `R2_BUCKET_NAME`: the name of the R2 bucket for artifact files. The workflow writes it into `wrangler.jsonc` in place of the placeholder.
- `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`: the Cloudflare Access settings (see [Cloudflare Access](#cloudflare-access)). The workflow gives them to `wrangler deploy` with `--var`.

If one of the last four secrets is missing, the Deploy workflow stops before it changes the database or the Worker.

The Deploy workflow does not set the secrets of the artifact storage. Set the R2 or the Azure Blob Storage secrets of the Worker once with `pnpm wrangler secret put` (see [Artifacts](#artifacts)). Without them, the server rejects new artifacts.

The Release workflow opens pull requests with `GITHUB_TOKEN`. In the repository settings, under Actions › General › Workflow permissions, select "Allow GitHub Actions to create and approve pull requests".

### Cloudflare Access

The viewer requires Cloudflare Access authentication. The API endpoints (`/graphql`, `/files/<entity>/<project>/<run>/file_stream`, `/artifactsV2/...`, and `/artifacts/<entity>/<digest>`) use API keys, and the artifact file URLs (`/sdk/objects/...`) use signatures. They do not require Cloudflare Access, so the W&B SDK can send and read data.

To set up Cloudflare Access:

1. In Cloudflare One, create a self-hosted Access application for the hostname of the Worker. Add an Allow policy for the users of the viewer.
2. Create a second self-hosted Access application with the destinations `<hostname>/graphql`, `<hostname>/files/*`, `<hostname>/sdk/*`, `<hostname>/artifactsV2/*`, and `<hostname>/artifacts/*`. Add a Bypass policy that includes Everyone. Access uses the application with the most specific path, so the SDK can send requests to these paths without a sign-in.
3. Set the secret `ACCESS_TEAM_DOMAIN` to your team domain (for example `<team>.cloudflareaccess.com`), and set the secret `ACCESS_AUD` to the Application Audience (AUD) tag of the first application. Keep the empty values in `wrangler.jsonc`.

For each viewer request, the Worker checks the signature, the issuer, the audience, and the expiry time of the token in the `Cf-Access-Jwt-Assertion` header. If the token is missing or not valid, the Worker returns 403. Thus a request that does not go through the Access application, for example to a `workers.dev` URL or a preview URL, cannot open the viewer. Add these hostnames to the Access applications if you use them.

If `ACCESS_TEAM_DOMAIN` or `ACCESS_AUD` is empty, the viewer returns 500. `pnpm dev` does not check Cloudflare Access, but `pnpm preview` does.

The static files of the viewer (JavaScript, CSS, and `robots.txt`) do not go through this check. They do not contain data.
