<script lang="ts">
	import { buildSections } from "#lib/charts.ts";
	import ChartBoard from "#lib/components/ChartBoard.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	const sections = $derived(buildSections(data.history, data.events));
	const stride = $derived(Math.max(data.history.stride, data.events.stride));
</script>

<ChartBoard {sections} {stride} />
