<script lang="ts">
	import { page as current } from "$app/state";
	import { withParams } from "../paging";

	let {
		page,
		pages,
		size,
		total,
		unit,
		defaultPage = 1
	}: {
		page: number;
		pages: number;
		size: number;
		total: number;
		unit: string;
		defaultPage?: number;
	} = $props();

	const first = $derived(total === 0 ? 0 : (page - 1) * size + 1);
	const last = $derived(Math.min(page * size, total));
	const href = (target: number) =>
		withParams(current.url, { page: target === defaultPage ? null : target });
</script>

<nav class="pager" aria-label="Pagination">
	<span class="range muted">
		{first.toLocaleString("en-US")}–{last.toLocaleString("en-US")} of {
			total.toLocaleString("en-US")
		} {unit}
	</span>
	{#if pages > 1}
		<span class="buttons">
			{#if page > 1}
				<a class="button" href={href(1)} aria-label="First page">«</a>
				<a class="button" href={href(page - 1)} aria-label="Previous page">‹</a>
			{:else}
				<button disabled aria-label="First page">«</button>
				<button disabled aria-label="Previous page">‹</button>
			{/if}
			<span class="count">{page} / {pages}</span>
			{#if page < pages}
				<a class="button" href={href(page + 1)} aria-label="Next page">›</a>
				<a class="button" href={href(pages)} aria-label="Last page">»</a>
			{:else}
				<button disabled aria-label="Next page">›</button>
				<button disabled aria-label="Last page">»</button>
			{/if}
		</span>
	{/if}
</nav>

<style>
	.pager {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin-left: auto;
	}

	.range {
		white-space: nowrap;
	}

	.buttons {
		display: inline-flex;
		align-items: center;
		gap: 2px;
	}

	.buttons :global(.button),
	.buttons button {
		justify-content: center;
		min-width: 26px;
		padding: 0 6px;
	}

	.count {
		min-width: 4.5em;
		text-align: center;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
</style>
