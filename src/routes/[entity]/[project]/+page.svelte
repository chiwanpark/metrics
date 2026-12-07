<script lang="ts">
	import Pager from "#lib/components/Pager.svelte";
	import StateBadge from "#lib/components/StateBadge.svelte";
	import Time from "#lib/components/Time.svelte";
	import { formatDuration, runDuration } from "#lib/format.ts";
	import { runPath } from "#lib/paths.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const runs = $derived(data.runs);
</script>

<svelte:head>
	<title>{params.project} · Runs</title>
</svelte:head>

<div class="toolbar">
	<h1>{params.project}</h1>
	<span class="muted">{runs.total.toLocaleString("en-US")} runs</span>
	<Pager page={runs.page} pages={runs.pages} size={runs.size} total={runs.total} unit="runs" />
</div>
<div class="table-wrap">
	{#if runs.items.length === 0}
		<div class="empty">No runs yet.</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th class="pin">Name</th>
					<th>State</th>
					<th>ID</th>
					<th>User</th>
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
							<a {href}>{run.displayName ?? run.name}</a>
						</td>
						<td><StateBadge state={run.state} /></td>
						<td class="mono muted">{run.name}</td>
						<td>{run.username ?? ""}</td>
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
