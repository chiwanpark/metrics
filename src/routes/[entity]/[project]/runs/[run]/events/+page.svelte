<script lang="ts">
	import LinesView from "#lib/components/LinesView.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
</script>

<LinesView lines={data.lines} pinned="_timestamp" hidden={["_wandb"]} />
