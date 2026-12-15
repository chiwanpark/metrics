<script lang="ts">
	import { ChartLoader } from "#lib/chart-loader.svelte.ts";
	import { buildCompareSections, PALETTE } from "#lib/charts.ts";
	import ChartBoard from "#lib/components/ChartBoard.svelte";
	import StateBadge from "#lib/components/StateBadge.svelte";
	import { artifactsPath, chartDataPath, comparePath, projectPath, runPath } from "#lib/paths.ts";
	import { refreshAll } from "$app/navigation";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	let hidden = $state<string[]>([]);
	let refreshing = $state(false);
	const loader = new ChartLoader(() => chartDataPath(params.entity, params.project));

	const runs = $derived(
		data.runs.map((run, i) => ({
			...run,
			label: run.displayName ?? run.name,
			color: PALETTE[i % PALETTE.length]
		}))
	);
	const shownRuns = $derived(runs.filter((run) => !hidden.includes(run.name)));
	const sections = $derived(buildCompareSections(shownRuns));
	const stride = $derived(Math.max(1, ...shownRuns.map((run) => loader.stride(run.name))));

	$effect(() => {
		loader.load(data.runs, sections);
	});

	const toggle = (name: string) => {
		hidden = hidden.includes(name) ? hidden.filter((item) => item !== name) : [...hidden, name];
	};

	const without = (name: string) =>
		comparePath(
			params.entity,
			params.project,
			runs.map((run) => run.name).filter((item) => item !== name)
		);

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
	<title>{params.project} · Compare runs</title>
</svelte:head>

<div class="toolbar">
	<h1>{params.project}</h1>
	<nav class="views">
		<a href={projectPath(params.entity, params.project)}>Runs</a>
		<a href={artifactsPath(params.entity, params.project)}>Artifacts</a>
		<span aria-current="page">Compare</span>
	</nav>
	<span class="muted">
		{runs.length.toLocaleString("en-US")}
		{runs.length === 1 ? "run" : "runs"}
	</span>
	<button class="refresh" onclick={refresh} disabled={refreshing || runs.length === 0}>
		{refreshing ? "Refreshing…" : "Refresh"}
	</button>
</div>
{#if data.missing.length > 0}
	<div class="notice">
		{data.missing.length === 1 ? "This run does not exist:" : "These runs do not exist:"}
		{#each data.missing as name (name)}<span class="tag mono">{name}</span>{/each}
	</div>
{/if}
{#if runs.length === 0}
	<div class="empty">
		Select runs in the <a href={projectPath(params.entity, params.project)}>runs table</a> and click
		Compare.
	</div>
{:else}
	<ul class="runs" aria-label="Compared runs">
		{#each runs as run (run.name)}
			{@const shown = !hidden.includes(run.name)}
			<li class:off={!shown}>
				<label title={shown ? "Hide in charts" : "Show in charts"}>
					<input
						type="checkbox"
						aria-label="Show {run.label}"
						checked={shown}
						onchange={() => toggle(run.name)}
					/>
					<span class="swatch" style:background={run.color}></span>
				</label>
				<a
					href="{runPath(params.entity, params.project, run.name)}/charts"
					title={run.name}
				>{run.label}</a>
				<StateBadge state={run.state} />
				<a
					class="remove"
					href={without(run.name)}
					title="Remove from comparison"
					aria-label="Remove {run.label} from comparison"
				>×</a>
			</li>
		{/each}
	</ul>
	<ChartBoard
		{sections}
		{loader}
		{stride}
		showLegend
		empty="No numeric metrics in the shown runs."
	/>
{/if}

<style>
	.refresh {
		margin-left: auto;
	}

	.notice {
		padding: 6px 12px;
		border-bottom: 1px solid var(--border);
		color: var(--amber);
	}

	.notice .tag {
		margin-left: 4px;
	}

	.runs {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		gap: 4px 6px;
		margin: 0;
		padding: 6px 12px;
		border-bottom: 1px solid var(--border);
		list-style: none;
	}

	.runs li {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		padding: 2px 4px 2px 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--bg-soft);
		white-space: nowrap;
	}

	.runs li.off {
		opacity: 0.55;
	}

	.runs label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		cursor: pointer;
	}

	.runs input {
		margin: 0;
	}

	.runs li > a:not(.remove) {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.swatch {
		width: 12px;
		height: 3px;
		border-radius: 1px;
	}

	.remove {
		padding: 0 4px;
		color: var(--fg-muted);
		font-size: 14px;
		line-height: 1;
	}

	.remove:hover {
		color: var(--fg);
		text-decoration: none;
	}
</style>
