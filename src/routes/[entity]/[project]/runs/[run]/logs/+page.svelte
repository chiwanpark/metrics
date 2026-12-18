<script lang="ts">
	import { parseAnsi, stripAnsi } from "#lib/ansi.ts";
	import { clock } from "#lib/clock.svelte.ts";
	import Pager from "#lib/components/Pager.svelte";
	import { formatDateTime } from "#lib/format.ts";
	import { PAGE_SIZES, withParams } from "#lib/paging.ts";
	import { runPath } from "#lib/paths.ts";
	import type { LogSegment, LogStream } from "#lib/types.ts";
	import { goto } from "$app/navigation";
	import { page as current } from "$app/state";
	import { onMount } from "svelte";
	import type { PageProps } from "./$types";

	let { data, params }: PageProps = $props();

	const TIMESTAMPS_KEY = "metrics:log-timestamps";
	const STREAMS: { value: LogStream; label: string }[] = [
		{ value: "all", label: "All streams" },
		{ value: "stdout", label: "stdout" },
		{ value: "stderr", label: "stderr" }
	];
	const COPY_LABELS = {
		page: { idle: "Copy", busy: "Copying…", done: "Copied", failed: "Copy failed" },
		all: { idle: "Copy all", busy: "Copying…", done: "Copied", failed: "Copy failed" }
	};

	type CopyTarget = keyof typeof COPY_LABELS;
	type CopyStatus = "busy" | "done" | "failed";

	let wrap: HTMLDivElement | undefined = $state();
	let showTimestamps = $state(true);
	let search = $state("");
	let selectingLines = false;
	let copying = $state<{ target: CopyTarget; status: CopyStatus } | null>(null);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	const logs = $derived(data.logs);
	const segmentsById = $derived(
		new Map(logs.segments.map((segment) => [segment.segmentId, segment]))
	);
	const showSegments = $derived(logs.segments.length > 1 || logs.segment !== null);
	const dividers = $derived(logs.segments.length > 1 && logs.segment === null);
	const labels = $derived(logs.items.some((line) => line.label !== ""));
	const filtered = $derived(data.stream !== "all" || data.search !== "" || logs.segment !== null);
	const columns = $derived(2 + (showTimestamps ? 1 : 0) + (labels ? 1 : 0));
	const downloadHref = $derived(
		`${runPath(params.entity, params.project, params.run)}/logs/download`
	);

	onMount(() => {
		showTimestamps = localStorage.getItem(TIMESTAMPS_KEY) !== "0";
		return () => clearTimeout(copyTimer);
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

	const navigate = (query: Record<string, string | number | null>) =>
		goto(withParams(current.url, query), { reset: false });

	const submitSearch = (event: SubmitEvent) => {
		event.preventDefault();
		void navigate({ q: search.trim() || null, page: null });
	};

	const changeStream = (event: Event) => {
		const value = (event.currentTarget as HTMLSelectElement).value;
		void navigate({ stream: value === "all" ? null : value, page: null });
	};

	const changeSegment = (event: Event) => {
		const value = (event.currentTarget as HTMLSelectElement).value;
		void navigate({ segment: value || null, page: null });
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

	const copyLabel = (target: CopyTarget): string =>
		COPY_LABELS[target][copying?.target === target ? copying.status : "idle"];

	const fetchAllLogs = async (): Promise<Blob> => {
		const response = await fetch(downloadHref);
		if (!response.ok) {
			throw new Error(`Failed to fetch the logs: ${response.status}`);
		}
		return new Blob([await response.text()], { type: "text/plain" });
	};

	const writeClipboard = async (target: CopyTarget): Promise<void> => {
		if (target === "page") {
			await navigator.clipboard.writeText(
				logs.items.map((line) => `${stripAnsi(line.content)}\n`).join("")
			);
		} else if (typeof ClipboardItem !== "undefined") {
			await navigator.clipboard.write([new ClipboardItem({ "text/plain": fetchAllLogs() })]);
		} else {
			await navigator.clipboard.writeText(await (await fetchAllLogs()).text());
		}
	};

	const copy = async (target: CopyTarget) => {
		clearTimeout(copyTimer);
		copying = { target, status: "busy" };
		let status: CopyStatus;
		try {
			await writeClipboard(target);
			status = "done";
		} catch (error) {
			console.error(error);
			status = "failed";
		}
		copying = { target, status };
		copyTimer = setTimeout(() => (copying = null), 2000);
	};

	const trackPointer = (event: PointerEvent) => {
		selectingLines = !!wrap && event.target instanceof Node && wrap.contains(event.target);
	};

	const selectAllLines = (event: KeyboardEvent) => {
		const modifier = event.ctrlKey || event.metaKey;
		if (!modifier || event.altKey || event.shiftKey || event.key.toLowerCase() !== "a") {
			return;
		}
		const target = event.target;
		if (!wrap || !selectingLines || (target !== document.body && !wrap.contains(target as Node))) {
			return;
		}
		event.preventDefault();
		const range = document.createRange();
		range.selectNodeContents(wrap.firstElementChild ?? wrap);
		const selection = getSelection();
		selection?.removeAllRanges();
		selection?.addRange(range);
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

	const segmentName = (segment: LogSegment): string =>
		segment.index === 1 ? "Initial run" : `Resume ${segment.index - 1}`;

	const segmentLabel = (segment: LogSegment): string => {
		const started = formatTimestamp(segment.startedAt).text;
		return started ? `${segmentName(segment)} · ${started}` : segmentName(segment);
	};

	const startsSegment = (index: number): boolean => {
		if (!dividers) {
			return false;
		}
		return index === 0
			? logs.startsSegment
			: logs.items[index - 1].segmentId !== logs.items[index].segmentId;
	};
</script>

<svelte:document onpointerdown={trackPointer} onkeydown={selectAllLines} />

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
	{#if showSegments}
		<select aria-label="Segment" value={logs.segment ?? ""} onchange={changeSegment}>
			<option value="">All segments</option>
			{#each logs.segments as segment (segment.segmentId)}
				<option value={String(segment.index)} title={segment.segmentId}>
					{segmentLabel(segment)}
				</option>
			{/each}
		</select>
	{/if}
	<label>
		<input type="checkbox" checked={showTimestamps} onchange={changeTimestamps} />
		Timestamps
	</label>
	<span class="actions">
		<button
			type="button"
			title="Copy the lines on this page"
			disabled={logs.items.length === 0 || copying?.status === "busy"}
			onclick={() => copy("page")}
		>
			{copyLabel("page")}
		</button>
		<button
			type="button"
			title="Copy all lines of the run"
			disabled={data.run.logLineCount === 0 || copying?.status === "busy"}
			onclick={() => copy("all")}
		>
			{copyLabel("all")}
		</button>
		<a class="button" href={downloadHref} download title="Download all lines of the run">
			Download
		</a>
	</span>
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
				{#each logs.items as line, index (`${line.segmentId}:${line.lineNum}`)}
					{@const time = formatTimestamp(line.timestamp)}
					{@const segment = segmentsById.get(line.segmentId)}
					{#if segment && startsSegment(index)}
						<tr class="divider">
							<td colspan={columns} title={segment.segmentId}>{segmentLabel(segment)}</td>
						</tr>
					{/if}
					<tr class:stderr={line.level === "error"}>
						<td class="num">{line.lineNum + 1}</td>
						{#if showTimestamps}
							<td class="time" title={time.title || undefined}>{time.text}</td>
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

	.actions {
		display: inline-flex;
		align-items: center;
		gap: 4px;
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

	.log tr.divider > td {
		padding: 4px 8px;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
		background: var(--bg);
		color: var(--fg-muted);
	}

	.log tr.divider:first-child > td {
		border-top: none;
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
