<script lang="ts">
	import { MAX_COMPARE_RUNS } from "#lib/charts.ts";
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import Pager from "#lib/components/Pager.svelte";
	import StateBadge from "#lib/components/StateBadge.svelte";
	import Time from "#lib/components/Time.svelte";
	import { formatDuration, runDuration } from "#lib/format.ts";
	import { artifactsPath, comparePath, runPath } from "#lib/paths.ts";
	import { Selection } from "#lib/selection.svelte.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const runs = $derived(data.runs);

	const selection = new Selection(() => runs.items.map((run) => run.name));
	const selected = $derived(selection.items);
	let deletingRuns = $state(false);
	let deletingProject = $state(false);
	const compareHref = $derived(
		comparePath(
			params.entity,
			params.project,
			runs.items.map((run) => run.name).filter((name) => selected.includes(name))
		)
	);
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
	{#if selected.length > 0}
		{#if selected.length <= MAX_COMPARE_RUNS}
			<a class="button" href={compareHref} title="Compare the charts of the selected runs">
				Compare {selected.length === 1 ? "run" : `${selected.length.toLocaleString("en-US")} runs`}
			</a>
		{:else}
			<button disabled title="Select at most {MAX_COMPARE_RUNS} runs to compare">
				Compare {selected.length.toLocaleString("en-US")} runs
			</button>
		{/if}
		<button onclick={() => (deletingRuns = true)}>
			Delete {selected.length.toLocaleString("en-US")}
			{selected.length === 1 ? "run" : "runs"}
		</button>
	{/if}
	<Pager page={runs.page} pages={runs.pages} size={runs.size} total={runs.total} unit="runs" />
	<button onclick={() => (deletingProject = true)}>Delete project</button>
</div>
<ConfirmDialog
	bind:open={deletingRuns}
	title={selected.length === 1 ? "Delete run" : "Delete runs"}
	action="?/deleteRuns"
	confirmLabel={selected.length === 1 ? "Delete run" : `Delete ${selected.length} runs`}
	onDone={selection.clear}
>
	<p>
		Delete {selected.length === 1 ? "the selected run" : `${selected.length} selected runs`}
		from <strong>{params.project}</strong>?
	</p>
	<p>This removes their config, summary, metrics, system metrics, and logs.</p>
	<p>You cannot undo this.</p>
	{#snippet fields()}
		{#each selected as name (name)}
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
								checked={selection.all}
								indeterminate={selection.some}
								onchange={selection.toggleAll}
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
									bind:group={selection.selected}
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
