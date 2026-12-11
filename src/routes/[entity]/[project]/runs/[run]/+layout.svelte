<script lang="ts">
	import ConfirmDialog from "#lib/components/ConfirmDialog.svelte";
	import StateBadge from "#lib/components/StateBadge.svelte";
	import Time from "#lib/components/Time.svelte";
	import { formatDuration, runDuration } from "#lib/format.ts";
	import { runPath } from "#lib/paths.ts";
	import { refreshAll } from "$app/navigation";
	import { page } from "$app/state";
	import type { LayoutProps } from "./$types";

	let { data, params, children }: LayoutProps = $props();

	const run = $derived(data.run);
	const base = $derived(runPath(params.entity, params.project, params.run));
	const tabs = $derived([
		{ href: base, label: "Overview", count: null },
		{ href: `${base}/charts`, label: "Charts", count: null },
		{ href: `${base}/logs`, label: "Logs", count: run.logLineCount },
		{ href: `${base}/metrics`, label: "Metrics", count: run.historyLineCount },
		{ href: `${base}/system`, label: "System", count: run.eventsLineCount },
		{ href: `${base}/artifacts`, label: "Artifacts", count: data.artifactCount }
	]);

	let refreshing = $state(false);
	let deleting = $state(false);

	const refresh = async () => {
		refreshing = true;
		try {
			await refreshAll();
		} finally {
			refreshing = false;
		}
	};
</script>

<svelte:head>
	<title>{run.displayName ?? run.name} · {params.project}</title>
</svelte:head>

<div class="run">
	<header class="head">
		<div class="title">
			<StateBadge state={run.state} />
			<h1 title={run.displayName ?? run.name}>{run.displayName ?? run.name}</h1>
			<span class="mono muted">{run.name}</span>
		</div>
		<div class="meta muted">
			<span title="Start time"><Time value={run.createdAt} /></span>
			<span title="Duration">{formatDuration(runDuration(run))}</span>
		</div>
		<button class="refresh" onclick={refresh} disabled={refreshing}>
			{refreshing ? "Refreshing…" : "Refresh"}
		</button>
		<button onclick={() => (deleting = true)}>Delete</button>
	</header>
	<ConfirmDialog
		bind:open={deleting}
		title="Delete run"
		action="{base}?/delete"
		confirmLabel="Delete run"
	>
		<p>
			Delete the run <strong>{run.displayName ?? run.name}</strong> (<span class="mono">{
				run.name
			}</span>)?
		</p>
		<p>
			This removes its config, summary, metrics, system metrics, and logs. Its artifacts stay in the
			project.
		</p>
		<p>You cannot undo this.</p>
	</ConfirmDialog>
	<nav class="tabs">
		{#each tabs as tab (tab.href)}
			<a
				href={tab.href}
				class:active={page.url.pathname === tab.href}
				aria-current={page.url.pathname === tab.href ? "page" : undefined}
			>
				{tab.label}
				{#if tab.count !== null}
					<span class="count">{tab.count.toLocaleString("en-US")}</span>
				{/if}
			</a>
		{/each}
	</nav>
	<div class="content">
		{@render children()}
	</div>
</div>

<style>
	.run {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		min-height: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px 12px;
		padding: 8px 12px 6px;
	}

	.title {
		display: flex;
		flex: 0 1 auto;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	h1 {
		overflow: hidden;
		font-size: 15px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 0 10px;
		white-space: nowrap;
	}

	.refresh {
		margin-left: auto;
	}

	.tabs {
		display: flex;
		flex: none;
		gap: 2px;
		padding: 0 8px;
		overflow-x: auto;
		border-bottom: 1px solid var(--border);
	}

	.tabs a {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 8px;
		border-bottom: 2px solid transparent;
		color: var(--fg-muted);
		white-space: nowrap;
	}

	.tabs a:hover {
		color: var(--fg);
		text-decoration: none;
	}

	.tabs a.active {
		border-bottom-color: var(--accent);
		color: var(--fg);
		font-weight: 500;
	}

	.count {
		padding: 0 5px;
		border-radius: 8px;
		background: var(--bg-hover);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.content {
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		min-height: 0;
	}
</style>
