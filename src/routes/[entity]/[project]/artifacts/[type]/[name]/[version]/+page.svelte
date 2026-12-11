<script lang="ts">
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Pager from "#lib/components/Pager.svelte";
	import Time from "#lib/components/Time.svelte";
	import Value from "#lib/components/Value.svelte";
	import { formatBytes, formatDuration } from "#lib/format.ts";
	import { artifactFilePath, artifactPath, artifactVersionPath, runPath } from "#lib/paths.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const details = $derived(data.details);
	const version = $derived(details.version);
	const files = $derived(data.files);
	const versionPath = $derived(
		artifactVersionPath(
			params.entity,
			params.project,
			params.type,
			params.name,
			`v${version.versionIndex}`
		)
	);
	const usage = $derived(
		`run.use_artifact("${params.entity}/${params.project}/${version.name}:v${version.versionIndex}")`
	);

	let deleting = $state(false);
</script>

<svelte:head>
	<title>{version.name}:v{version.versionIndex} · {params.project}</title>
</svelte:head>

<div class="toolbar">
	<h1>{version.name}:v{version.versionIndex}</h1>
	<span class="tag">{version.type}</span>
	{#each version.aliases as alias (alias)}<span class="tag alias">{alias}</span>{/each}
	<a href={artifactPath(params.entity, params.project, params.type, params.name)}>All versions</a>
	<button class="delete" onclick={() => (deleting = true)}>Delete version</button>
</div>
<ConfirmDialog
	bind:open={deleting}
	title="Delete artifact version"
	action="?/delete"
	confirmLabel="Delete version"
>
	<p>
		Delete <strong>{version.name}:v{version.versionIndex}</strong>{
			version.aliases.length > 0 ? ` and its aliases (${version.aliases.join(", ")})` : ""
		}?
	</p>
	<p>This removes the files that no other artifact version uses. You cannot undo this.</p>
</ConfirmDialog>

<div class="body">
	<dl class="info">
		<div>
			<dt>Created</dt>
			<dd><Time value={version.createdAt} /></dd>
		</div>
		<div>
			<dt>Size</dt>
			<dd>{formatBytes(version.size)}</dd>
		</div>
		<div>
			<dt>Files</dt>
			<dd>{version.fileCount.toLocaleString("en-US")}</dd>
		</div>
		<div>
			<dt>Logged by</dt>
			<dd>
				{#if version.runName}
					<a href={runPath(params.entity, params.project, version.runName)}>{
						version.runDisplayName ?? version.runName
					}</a>
				{:else}
					—
				{/if}
			</dd>
		</div>
		<div>
			<dt>Digest</dt>
			<dd class="mono" title={version.digest}>{version.digest}</dd>
		</div>
		{#if details.ttlDurationSeconds !== null}
			<div>
				<dt>TTL</dt>
				<dd>{formatDuration(details.ttlDurationSeconds)}</dd>
			</div>
		{/if}
		{#if details.tags.length > 0}
			<div class="wide">
				<dt>Tags</dt>
				<dd>{#each details.tags as tag (tag)}<span class="tag">{tag}</span>{/each}</dd>
			</div>
		{/if}
		{#if version.description}
			<div class="wide">
				<dt>Description</dt>
				<dd class="text">{version.description}</dd>
			</div>
		{/if}
		<div class="wide">
			<dt>Usage</dt>
			<dd class="mono" title={usage}>{usage}</dd>
		</div>
	</dl>

	<div class="panels">
		<section class="panel">
			<h2>Metadata <span class="muted">{details.metadata.length}</span></h2>
			{#if details.metadata.length === 0}
				<div class="empty">No metadata.</div>
			{:else}
				<table class="kv">
					<tbody>
						{#each details.metadata as [key, value] (key)}
							<tr>
								<th class="mono" title={key}>{key}</th>
								<td><Value {value} /></td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
		<section class="panel">
			<h2>Used by <span class="muted">{details.usedBy.length}</span></h2>
			{#if details.usedBy.length === 0}
				<div class="empty">No runs use this version.</div>
			{:else}
				<table class="kv">
					<tbody>
						{#each details.usedBy as run (run.name)}
							<tr>
								<th>
									<a href={runPath(params.entity, params.project, run.name)}>{
										run.displayName ?? run.name
									}</a>
								</th>
								<td><Time value={run.usedAt} /></td>
							</tr>
						{/each}
					</tbody>
				</table>
			{/if}
		</section>
	</div>

	<section class="panel files">
		<h2>
			Files <span class="muted">{files.total.toLocaleString("en-US")}</span>
			<Pager
				page={files.page}
				pages={files.pages}
				size={files.size}
				total={files.total}
				unit="files"
			/>
		</h2>
		{#if files.items.length === 0}
			<div class="empty">No files.</div>
		{:else}
			<table class="grid">
				<thead>
					<tr>
						<th>Name</th>
						<th class="num">Size</th>
						<th>Digest</th>
					</tr>
				</thead>
				<tbody>
					{#each files.items as file (file.name)}
						<tr>
							<td class="name" title={file.ref ?? file.name}>
								{#if file.ref === null}
									<a href={artifactFilePath(versionPath, file.name)} download>{file.name}</a>
								{:else}
									{file.name} <span class="muted">→ {file.ref}</span>
								{/if}
							</td>
							<td class="num">{file.size === null ? "" : formatBytes(file.size)}</td>
							<td class="mono muted">{file.digest}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>
</div>

<style>
	.alias {
		border-color: var(--accent);
		color: var(--accent);
	}

	.delete {
		margin-left: auto;
	}

	.body {
		flex: 1 1 auto;
		min-height: 0;
		padding: 10px 12px 16px;
		overflow: auto;
	}

	.info {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 8px 16px;
		margin: 0 0 12px;
	}

	.info > div {
		min-width: 0;
	}

	.info .wide {
		grid-column: 1 / -1;
	}

	dt {
		color: var(--fg-muted);
		font-size: 11px;
	}

	dd {
		margin: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	dd.text {
		white-space: pre-wrap;
	}

	.panels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
		align-items: start;
		gap: 12px;
		margin-bottom: 12px;
	}

	.panel {
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: 6px;
		overflow: hidden;
	}

	h2 {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		padding: 5px 10px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-soft);
		font-size: 12px;
	}

	h2 .muted {
		font-weight: 400;
	}

	.files h2 {
		font-weight: 600;
	}

	.files table.grid td.name {
		max-width: 60ch;
	}

	.kv {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		font-variant-numeric: tabular-nums;
	}

	.kv tr + tr > * {
		border-top: 1px solid var(--border);
	}

	.kv th,
	.kv td {
		padding: 3px 10px;
		overflow: hidden;
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.kv th {
		width: 45%;
		color: var(--fg-muted);
		font-weight: 400;
	}

	.kv tr:hover > * {
		background: var(--bg-hover);
	}
</style>
