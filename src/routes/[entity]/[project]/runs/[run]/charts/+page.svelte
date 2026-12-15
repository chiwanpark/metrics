<script lang="ts">
	import { ChartLoader } from "#lib/chart-loader.svelte.ts";
	import { buildSections } from "#lib/charts.ts";
	import ChartBoard from "#lib/components/ChartBoard.svelte";
	import { chartDataPath } from "#lib/paths.ts";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const loader = new ChartLoader(() => chartDataPath(params.entity, params.project));
	const sections = $derived(buildSections(params.run, data.charts));

	$effect(() => {
		loader.load(data.charts, sections);
	});
</script>

<ChartBoard {sections} {loader} stride={loader.stride(params.run)} />
