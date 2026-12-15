<script lang="ts">
	import { onMount } from "svelte";
	import { SvelteSet } from "svelte/reactivity";
	import type { ChartLoader } from "../chart-loader.svelte";
	import type { ChartSection, XAxis } from "../charts";
	import { keyMatcher } from "../format";
	import Chart from "./Chart.svelte";

	let {
		sections,
		loader,
		stride,
		showLegend = false,
		empty = "No numeric metrics."
	}: {
		sections: ChartSection[];
		loader: ChartLoader;
		stride: number;
		showLegend?: boolean;
		empty?: string;
	} = $props();

	const X_AXIS_KEY = "metrics:chart-x-axis";
	const X_AXES: { value: XAxis; label: string; title: string }[] = [
		{ value: "step", label: "Step", title: "Steps for metrics, runtime for system metrics" },
		{
			value: "wall",
			label: "Wall time",
			title: "Wall clock time since the start of the run for all charts"
		},
		{ value: "real", label: "Real time", title: "Date and time for all charts" }
	];

	let filter = $state("");
	let smoothing = $state(0);
	let xAxis: XAxis = $state("step");
	let resetZoom = $state(0);
	const zoomed = new SvelteSet<string>();

	onMount(() => {
		const stored = localStorage.getItem(X_AXIS_KEY);
		xAxis = X_AXES.find((option) => option.value === stored)?.value ?? "step";
	});

	const changeXAxis = (value: XAxis) => {
		xAxis = value;
		localStorage.setItem(X_AXIS_KEY, value);
	};

	const onzoom = (id: string, isZoomed: boolean) => {
		if (isZoomed) {
			zoomed.add(id);
		} else {
			zoomed.delete(id);
		}
	};

	const visible = $derived.by(() => {
		const matches = keyMatcher(filter);
		return sections
			.map((section) => ({
				...section,
				charts: section.charts.filter((chart) =>
					matches(chart.title) || chart.keys.some((key) => matches(key))
				)
			}))
			.filter((section) => section.charts.length > 0);
	});
	const total = $derived(sections.reduce((sum, section) => sum + section.charts.length, 0));
	const shown = $derived(visible.reduce((sum, section) => sum + section.charts.length, 0));
</script>

<div class="toolbar">
	<input type="search" placeholder="Search charts" aria-label="Search charts" bind:value={filter} />
	<div class="segmented" role="group" aria-label="X-axis">
		{#each X_AXES as option (option.value)}
			<button
				type="button"
				title={option.title}
				aria-pressed={xAxis === option.value}
				onclick={() => changeXAxis(option.value)}
			>
				{option.label}
			</button>
		{/each}
	</div>
	<button
		type="button"
		title="Show the whole x-axis range of all charts. Drag on a chart to zoom in, and double-click it to reset its zoom."
		disabled={zoomed.size === 0}
		onclick={() => resetZoom++}
	>
		Reset zoom
	</button>
	<label title="Exponential moving average">
		Smoothing
		<input type="range" min="0" max="0.99" step="0.01" bind:value={smoothing} />
		<span class="smoothing mono">{smoothing.toFixed(2)}</span>
	</label>
	<span class="info muted">
		{#if loader.error}
			<span class="error" title={loader.error}>Failed to load charts ·</span>
		{/if}
		{shown} / {total} charts
		{#if stride > 1}
			<span title="Each point shows the mean of a range of lines. The band shows the min and max.">
				· sampled
			</span>
		{/if}
	</span>
</div>
<div class="charts">
	{#if visible.length === 0}
		<div class="empty">{total === 0 ? empty : "No matching charts."}</div>
	{/if}
	{#each visible as section (section.title)}
		{@const open = loader.open.has(section.title)}
		<details
			{open}
			ontoggle={(event) => loader.toggle(section.title, event.currentTarget.open)}
		>
			<summary>
				<h2>{section.title}</h2>
				<span class="muted">{section.charts.length}</span>
				{#if open && loader.loading(section)}
					<span class="muted">Loading…</span>
				{/if}
			</summary>
			{#if open}
				<div class="grid">
					{#each section.charts as chart (chart.id)}
						<Chart
							{chart}
							pointsOf={loader.points}
							sync={xAxis === "step" ? section.sync : xAxis}
							{xAxis}
							{smoothing}
							{showLegend}
							{resetZoom}
							{onzoom}
						/>
					{/each}
				</div>
			{/if}
		</details>
	{/each}
</div>

<style>
	.segmented {
		display: inline-flex;
	}

	.segmented button {
		border-radius: 0;
	}

	.segmented button + button {
		margin-left: -1px;
	}

	.segmented button:first-child {
		border-radius: 4px 0 0 4px;
	}

	.segmented button:last-child {
		border-radius: 0 4px 4px 0;
	}

	.segmented button[aria-pressed="true"] {
		background: var(--bg);
		color: var(--accent);
		border-color: var(--accent);
		position: relative;
	}

	.smoothing {
		width: 2.5em;
	}

	input[type="range"] {
		width: 110px;
	}

	.info {
		margin-left: auto;
		white-space: nowrap;
	}

	.error {
		color: var(--red);
	}

	.charts {
		flex: 1 1 auto;
		min-height: 0;
		padding: 4px 12px 16px;
		overflow: auto;
	}

	details + details {
		margin-top: 4px;
	}

	summary {
		display: flex;
		align-items: baseline;
		gap: 6px;
		padding: 6px 0;
		cursor: pointer;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary::before {
		color: var(--fg-muted);
		font-size: 10px;
		content: "▶";
		transition: transform 0.1s;
	}

	details[open] > summary::before {
		transform: rotate(90deg);
	}

	h2 {
		font-size: 13px;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: 8px;
	}
</style>
