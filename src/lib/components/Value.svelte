<script lang="ts">
	import { formatValue } from "../format";

	let { value }: { value: unknown } = $props();

	const formatted = $derived(formatValue(value));
</script>

<span class="v-{formatted.kind}" title={formatted.title || undefined}>{formatted.text}</span>
