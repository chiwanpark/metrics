<script lang="ts">
	import { clock } from "../clock.svelte";
	import { compareKeys, formatCell, keyMatcher } from "../format";
	import type { LineRow } from "../types";

	let {
		rows,
		pinned,
		hidden = [],
		filter = ""
	}: { rows: LineRow[]; pinned: string; hidden?: string[]; filter?: string } = $props();

	let wrap: HTMLDivElement | undefined = $state();

	const columns = $derived.by(() => {
		const kinds = new Map<string, boolean>();
		for (const row of rows) {
			for (const [key, value] of Object.entries(row.values ?? {})) {
				if (!kinds.get(key)) {
					kinds.set(key, typeof value === "number");
				}
			}
		}
		const matches = keyMatcher(filter);
		return [...kinds.keys()]
			.filter((key) => key !== pinned && !hidden.includes(key) && matches(key))
			.toSorted(compareKeys)
			.map((key) => ({ key, numeric: kinds.get(key) ?? false }));
	});
	const segments = $derived(new Set(rows.map((row) => row.segmentId)).size > 1);

	$effect(() => {
		void rows;
		if (wrap) {
			wrap.scrollTop = 0;
		}
	});
</script>

<div class="table-wrap" bind:this={wrap}>
	{#if rows.length === 0}
		<div class="empty">No rows.</div>
	{:else}
		<table class="grid">
			<thead>
				<tr>
					<th class="pin num">{pinned}</th>
					{#if segments}
						<th title="X-Wandb-Segment-Id">segment</th>
					{/if}
					{#each columns as column (column.key)}
						<th class:num={column.numeric} title={column.key}>{column.key}</th>
					{/each}
				</tr>
			</thead>
			<tbody>
				{#each rows as row (`${row.segmentId}:${row.lineNum}`)}
					{@const values = row.values ?? {}}
					{@const pin = formatCell(pinned, values[pinned], clock.local)}
					<tr
						class:rewound={row.rewindId !== null}
						title={row.rewindId === null ? undefined : `Replaced by rewind #${row.rewindId}`}
					>
						<td class="pin num v-{pin.kind}" title={pin.title || undefined}>
							{#if row.rewindId !== null}<span class="mark">↺</span>{/if}{pin.text}
						</td>
						{#if segments}
							<td class="mono muted" title={row.segmentId}>{row.segmentId.slice(0, 8)}</td>
						{/if}
						{#if row.values === null}
							<td class="raw mono" colspan={columns.length || 1} title={row.raw}>{row.raw}</td>
						{:else}
							{#each columns as column (column.key)}
								{@const cell = formatCell(column.key, values[column.key], clock.local)}
								<td
									class="v-{cell.kind}"
									class:num={cell.kind === "num"}
									title={cell.title || undefined}
								>
									{cell.text}
								</td>
							{/each}
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.rewound > td {
		color: var(--fg-muted);
		text-decoration: line-through;
		text-decoration-color: color-mix(in srgb, var(--fg-muted) 50%, transparent);
	}

	.mark {
		margin-right: 4px;
		color: var(--amber);
		text-decoration: none;
	}

	.raw {
		max-width: none;
		color: var(--red);
	}
</style>
