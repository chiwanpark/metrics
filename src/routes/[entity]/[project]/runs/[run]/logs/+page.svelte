<script lang="ts">
	import { parseAnsi } from "#lib/ansi.ts";
	import { clock } from "#lib/clock.svelte.ts";
	import Pager from "#lib/components/Pager.svelte";
	import { formatDateTime } from "#lib/format.ts";
	import { PAGE_SIZES, withParams } from "#lib/paging.ts";
	import type { LogStream } from "#lib/types.ts";
	import { goto } from "$app/navigation";
	import { page as current } from "$app/state";
	import { onMount } from "svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	const TIMESTAMPS_KEY = "metrics:log-timestamps";
	const STREAMS: { value: LogStream; label: string }[] = [
		{ value: "all", label: "All streams" },
		{ value: "stdout", label: "stdout" },
		{ value: "stderr", label: "stderr" }
	];

	let wrap: HTMLDivElement | undefined = $state();
	let showTimestamps = $state(true);
	let search = $state("");

	const logs = $derived(data.logs);
	const segments = $derived(new Set(logs.items.map((line) => line.segmentId)).size > 1);
	const labels = $derived(logs.items.some((line) => line.label !== ""));
	const filtered = $derived(data.stream !== "all" || data.search !== "");

	onMount(() => {
		showTimestamps = localStorage.getItem(TIMESTAMPS_KEY) !== "0";
	});

	$effect(() => {
		search = data.search;
	});

	$effect(() => {
		void logs;
		if (wrap) {
			wrap.scrollTop = data.tail ? wrap.scrollHeight : 0;
		}
	});

	const navigate = (params: Record<string, string | number | null>) =>
		goto(withParams(current.url, params), { reset: false });

	const submitSearch = (event: SubmitEvent) => {
		event.preventDefault();
		void navigate({ q: search.trim() || null, page: null });
	};

	const changeStream = (event: Event) => {
		const value = (event.currentTarget as HTMLSelectElement).value;
		void navigate({ stream: value === "all" ? null : value, page: null });
	};

	const changeTimestamps = (event: Event) => {
		showTimestamps = (event.currentTarget as HTMLInputElement).checked;
		localStorage.setItem(TIMESTAMPS_KEY, showTimestamps ? "1" : "0");
	};

	const changeSize = (event: Event) => {
		const size = Number((event.currentTarget as HTMLSelectElement).value);
		const page = data.tail ? null : Math.floor(((logs.page - 1) * logs.size) / size) + 1;
		void navigate({ size, page });
	};

	const formatTimestamp = (value: string | null): { text: string; title: string } => {
		if (value === null) {
			return { text: "", title: "" };
		}
		const date = new Date(value);
		return Number.isNaN(date.getTime())
			? { text: value, title: value }
			: { text: formatDateTime(date, clock.local), title: date.toISOString() };
	};
</script>

<div class="toolbar">
	<form class="search" role="search" onsubmit={submitSearch}>
		<input
			type="search"
			placeholder="Search lines"
			aria-label="Search lines"
			bind:value={search}
		/>
	</form>
	<select aria-label="Stream" value={data.stream} onchange={changeStream}>
		{#each STREAMS as stream (stream.value)}
			<option value={stream.value}>{stream.label}</option>
		{/each}
	</select>
	<label>
		<input type="checkbox" checked={showTimestamps} onchange={changeTimestamps} />
		Timestamps
	</label>
	<select aria-label="Lines per page" value={logs.size} onchange={changeSize}>
		{#each PAGE_SIZES as size (size)}
			<option value={size}>{size} / page</option>
		{/each}
	</select>
	<Pager
		page={logs.page}
		pages={logs.pages}
		size={logs.size}
		total={logs.total}
		unit="lines"
		defaultPage={logs.pages}
	/>
</div>
<div class="log-wrap" bind:this={wrap}>
	{#if logs.items.length === 0}
		<div class="empty">{filtered ? "No matching lines." : "No logs."}</div>
	{:else}
		<table class="log mono">
			<tbody>
				{#each logs.items as line (`${line.segmentId}:${line.lineNum}`)}
					{@const time = formatTimestamp(line.timestamp)}
					<tr class:stderr={line.level === "error"}>
						<td class="num">{line.lineNum + 1}</td>
						{#if showTimestamps}
							<td class="time" title={time.title || undefined}>{time.text}</td>
						{/if}
						{#if segments}
							<td class="meta" title={line.segmentId}>{line.segmentId.slice(0, 8)}</td>
						{/if}
						{#if labels}
							<td class="meta" title={line.label}>{line.label}</td>
						{/if}
						<td class="content">
							{#each parseAnsi(line.content) as span, index (index)}<span
									style={span.style || undefined}
								>{span.text}</span>{/each}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.search {
		display: contents;
	}

	.log-wrap {
		flex: 1 1 auto;
		min-height: 0;
		overflow: auto;
		background: var(--bg-soft);
	}

	.log {
		width: 100%;
		border-collapse: collapse;
		line-height: 1.5;
	}

	.log td {
		padding: 0 8px;
		vertical-align: top;
	}

	.log tr:hover > td {
		background: var(--bg-hover);
	}

	.num {
		width: 1%;
		color: var(--fg-muted);
		text-align: right;
		font-variant-numeric: tabular-nums;
		user-select: none;
		white-space: nowrap;
	}

	.time,
	.meta {
		width: 1%;
		color: var(--fg-muted);
		white-space: nowrap;
	}

	.meta {
		max-width: 16ch;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.content {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.stderr > td.num {
		box-shadow: inset 2px 0 var(--red);
	}

	.stderr > .content {
		color: var(--red);
	}
</style>
