<script lang="ts">
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Pager from "#lib/components/Pager.svelte";
	import StateBadge from "#lib/components/StateBadge.svelte";
	import Time from "#lib/components/Time.svelte";
	import { formatDuration, runDuration } from "#lib/format.ts";
	import { artifactsPath, runPath } from "#lib/paths.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const runs = $derived(data.runs);

	let selected = $state<string[]>([]);
	let deletingRuns = $state(false);
	let deletingProject = $state(false);

	const visible = $derived(new Set(runs.items.map((run) => run.name)));
	const selection = $derived(selected.filter((name) => visible.has(name)));
	const allSelected = $derived(runs.items.length > 0 && selection.length === runs.items.length);

	const toggleAll = () => {
		selected = allSelected ? [] : runs.items.map((run) => run.name);
	};
</script>

<svelte:head>
	<title>{params.project} · Runs</title>
</svelte:head>

<div class="toolbar">
	<h1>{params.project}</h1>
	<nav class="views">
		<span aria-current="page">Runs</span>
		<a href={artifactsPath(params.entity, params.project)}>Artifacts</a>
	</nav>
	<span class="muted">{runs.total.toLocaleString("en-US")} runs</span>
	{#if selection.length > 0}
		<button onclick={() => (deletingRuns = true)}>
			Delete {selection.length.toLocaleString("en-US")}
			{selection.length === 1 ? "run" : "runs"}
		</button>
	{/if}
	<Pager page={runs.page} pages={runs.pages} size={runs.size} total={runs.total} unit="runs" />
	<button onclick={() => (deletingProject = true)}>Delete project</button>
</div>
<ConfirmDialog
	bind:open={deletingRuns}
	title={selection.length === 1 ? "Delete run" : "Delete runs"}
	action="?/deleteRuns"
	confirmLabel={selection.length === 1 ? "Delete run" : `Delete ${selection.length} runs`}
	onDone={() => (selected = [])}
>
	<p>
		Delete {selection.length === 1 ? "the selected run" : `${selection.length} selected runs`}
		from <strong>{params.project}</strong>?
	</p>
	<p>This removes their config, summary, metrics, system metrics, and logs.</p>
	<p>You cannot undo this.</p>
	{#snippet fields()}
		{#each selection as name (name)}
			<input type="hidden" name="run" value={name} />
		{/each}
	{/snippet}
</ConfirmDialog>
<ConfirmDialog
	bind:open={deletingProject}
	title="Delete project"
	action="?/deleteProject"
	confirmLabel="Delete project"
	confirmText={params.project}
>
	<p>
		Delete the project <strong>{params.project}</strong> and its {
			runs.total.toLocaleString("en-US")
		} {runs.total === 1 ? "run" : "runs"} and artifacts?
	</p>
	<p>You cannot undo this.</p>
</ConfirmDialog>
<div class="table-wrap">
	{#if runs.items.length === 0}
		<div class="empty">No runs yet.</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th class="pin">
						<label class="select">
							<input
								type="checkbox"
								aria-label="Select all runs"
								checked={allSelected}
								indeterminate={selection.length > 0 && !allSelected}
								onchange={toggleAll}
							/>
							Name
						</label>
					</th>
					<th>State</th>
					<th>ID</th>
					<th>Created</th>
					<th class="num">Runtime</th>
					<th class="num">Metrics</th>
					<th class="num">System</th>
					<th class="num">Logs</th>
					<th>Group</th>
					<th>Job Type</th>
					<th>Tags</th>
				</tr>
			</thead>
			<tbody>
				{#each runs.items as run (run.name)}
					{@const href = runPath(params.entity, params.project, run.name)}
					<tr>
						<td class="pin" title={run.displayName ?? run.name}>
							<span class="select">
								<input
									type="checkbox"
									aria-label="Select {run.displayName ?? run.name}"
									value={run.name}
									bind:group={selected}
								/>
								<a {href}>{run.displayName ?? run.name}</a>
							</span>
						</td>
						<td><StateBadge state={run.state} /></td>
						<td class="mono muted">{run.name}</td>
						<td><Time value={run.createdAt} /></td>
						<td class="num">{formatDuration(runDuration(run))}</td>
						<td class="num">
							<a href="{href}/metrics">{run.historyLineCount.toLocaleString("en-US")}</a>
						</td>
						<td class="num">
							<a href="{href}/system">{run.eventsLineCount.toLocaleString("en-US")}</a>
						</td>
						<td class="num">
							<a href="{href}/logs">{run.logLineCount.toLocaleString("en-US")}</a>
						</td>
						<td>{run.groupName ?? ""}</td>
						<td>{run.jobType ?? ""}</td>
						<td title={run.tags.join(", ")}>
							{#each run.tags as tag (tag)}<span class="tag">{tag}</span>{/each}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.select {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.select a {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.select input {
		flex: none;
		margin: 0;
	}
</style>
