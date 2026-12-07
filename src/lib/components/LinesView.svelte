<script lang="ts">
	import { goto } from "$app/navigation";
	import { page as current } from "$app/state";
	import { PAGE_SIZES, withParams } from "../paging";
	import type { LineRow, Paged } from "../types";
	import LineTable from "./LineTable.svelte";
	import Pager from "./Pager.svelte";

	let {
		lines,
		pinned,
		hidden = [],
		includeRewound = null
	}: {
		lines: Paged<LineRow>;
		pinned: string;
		hidden?: string[];
		includeRewound?: boolean | null;
	} = $props();

	let filter = $state("");

	const navigate = (params: Record<string, string | number | null>) =>
		goto(withParams(current.url, params), { reset: false });

	const changeSize = (event: Event) => {
		const size = Number((event.currentTarget as HTMLSelectElement).value);
		const page = Math.floor(((lines.page - 1) * lines.size) / size) + 1;
		void navigate({ size, page: page === 1 ? null : page });
	};

	const changeRewound = (event: Event) => {
		void navigate({ rewound: (event.currentTarget as HTMLInputElement).checked ? 1 : null });
	};
</script>

<div class="toolbar">
	<input
		type="search"
		placeholder="Filter columns"
		aria-label="Filter columns"
		bind:value={filter}
	/>
	{#if includeRewound !== null}
		<label title="Show rows that a rewind replaced">
			<input type="checkbox" checked={includeRewound} onchange={changeRewound} />
			Rewound
		</label>
	{/if}
	<select aria-label="Rows per page" value={lines.size} onchange={changeSize}>
		{#each PAGE_SIZES as size (size)}
			<option value={size}>{size} / page</option>
		{/each}
	</select>
	<Pager page={lines.page} pages={lines.pages} size={lines.size} total={lines.total} unit="lines" />
</div>
<LineTable rows={lines.items} {pinned} {hidden} {filter} />
