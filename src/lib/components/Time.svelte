<script lang="ts">
	import { clock } from "../clock.svelte";
	import { formatDateTime } from "../format";

	let { value }: { value: string | null } = $props();

	const date = $derived(value === null ? null : new Date(value));
	const valid = $derived(date !== null && !Number.isNaN(date.getTime()));
</script>

{#if date && valid}
	<time datetime={date.toISOString()} title={date.toISOString()}>
		{formatDateTime(date, clock.local)}
	</time>
{/if}
