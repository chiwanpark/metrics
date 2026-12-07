<script lang="ts">
	import Time from "#lib/components/Time.svelte";
	import Value from "#lib/components/Value.svelte";
	import { keyMatcher } from "#lib/format.ts";
	import type { Entry } from "#lib/types.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	let filter = $state("");
	let internal = $state(false);

	const run = $derived(data.run);
	const lastStep = $derived(data.summary.find(([key]) => key === "_step")?.[1]);
	const visible = (entries: Entry[]) => {
		const matches = keyMatcher(filter);
		return entries.filter(([key]) => (internal || !key.startsWith("_")) && matches(key));
	};
	const panels = $derived([
		{ title: "Config", entries: visible(data.config), total: data.config.length },
		{ title: "Summary", entries: visible(data.summary), total: data.summary.length }
	]);
	const info = $derived(
		[
			{ label: "Run path", value: `${params.entity}/${params.project}/${run.name}` },
			{ label: "Hostname", value: run.host },
			{ label: "Program", value: run.program },
			{ label: "Git repository", value: run.repo },
			{ label: "Git commit", value: run.commit },
			{ label: "Group", value: run.groupName },
			{ label: "Job Type", value: run.jobType },
			{ label: "Sweep", value: run.sweepName },
			{ label: "Exit code", value: run.exitCode === null ? null : String(run.exitCode) }
		].filter((item) => item.value !== null && item.value !== "")
	);
</script>

<div class="overview">
	<dl class="info">
		<div>
			<dt>Last update</dt>
			<dd><Time value={run.heartbeatAt ?? run.updatedAt} /></dd>
		</div>
		<div>
			<dt>Last step</dt>
			<dd class="mono">{typeof lastStep === "number" ? lastStep.toLocaleString("en-US") : "—"}</dd>
		</div>
		{#each info as item (item.label)}
			<div>
				<dt>{item.label}</dt>
				<dd title={item.value}>{item.value}</dd>
			</div>
		{/each}
		{#if run.tags.length > 0}
			<div class="wide">
				<dt>Tags</dt>
				<dd>{#each run.tags as tag (tag)}<span class="tag">{tag}</span>{/each}</dd>
			</div>
		{/if}
		{#if run.description}
			<div class="wide">
				<dt>Description</dt>
				<dd class="text">{run.description}</dd>
			</div>
		{/if}
		{#if run.notes}
			<div class="wide">
				<dt>Notes</dt>
				<dd class="text">{run.notes}</dd>
			</div>
		{/if}
	</dl>

	<div class="filter">
		<input type="search" placeholder="Filter keys" aria-label="Filter keys" bind:value={filter} />
		<label title="Show keys that start with an underscore">
			<input type="checkbox" bind:checked={internal} />
			Internal keys
		</label>
	</div>

	<div class="panels">
		{#each panels as panel (panel.title)}
			<section class="panel">
				<h2>{panel.title} <span class="muted">{panel.entries.length} / {panel.total}</span></h2>
				{#if panel.entries.length === 0}
					<div class="empty">No keys.</div>
				{:else}
					<table class="kv">
						<tbody>
							{#each panel.entries as [key, value] (key)}
								<tr>
									<th class="mono" title={key}>{key}</th>
									<td><Value {value} /></td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</section>
		{/each}
		{#if run.rewinds.length > 0}
			<section class="panel">
				<h2>Rewinds <span class="muted">{run.rewinds.length}</span></h2>
				<table class="kv">
					<tbody>
						{#each run.rewinds as rewind (rewind.id)}
							<tr>
								<th class="mono">#{rewind.id} at step {rewind.step.toLocaleString("en-US")}</th>
								<td><Time value={rewind.createdAt} /></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	</div>
</div>

<style>
	.overview {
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

	.filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		margin-bottom: 8px;
	}

	.filter input[type="search"] {
		flex: 1 1 10rem;
		max-width: 24rem;
	}

	.filter label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.panels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));
		align-items: start;
		gap: 12px;
	}

	.panel {
		min-width: 0;
		border: 1px solid var(--border);
		border-radius: 6px;
		overflow: hidden;
	}

	h2 {
		padding: 5px 10px;
		border-bottom: 1px solid var(--border);
		background: var(--bg-soft);
		font-size: 12px;
	}

	h2 .muted {
		font-weight: 400;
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
