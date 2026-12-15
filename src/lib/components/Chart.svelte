<script module lang="ts">
	const STEP_INCREMENTS = Array.from({ length: 13 }, (_, power) => 10 ** power).flatMap((
		scale
	) => [scale, scale * 2, scale * 5]);

	const RUNTIME_INCREMENTS = [
		1,
		2,
		5,
		10,
		15,
		30,
		60,
		120,
		300,
		600,
		900,
		1800,
		3600,
		7200,
		10_800,
		21_600,
		43_200,
		86_400,
		172_800,
		604_800,
		1_209_600,
		2_592_000
	];
</script>

<script lang="ts">
	import "uplot/dist/uPlot.min.css";
	import { onMount, untrack } from "svelte";
	import type uPlot from "uplot";
	import {
		type ChartLine,
		type ChartSpec,
		formatTick,
		formatTimeTick,
		PALETTE,
		type SeriesRef,
		smooth,
		type XAxis
	} from "../charts";
	import { clock } from "../clock.svelte";
	import { formatDateTime, formatDuration, formatNumber } from "../format";

	let {
		chart,
		pointsOf,
		sync,
		xAxis = "step",
		smoothing = 0,
		height = 150,
		showLegend = false,
		resetZoom = 0,
		onzoom
	}: {
		chart: ChartSpec;
		pointsOf: (series: SeriesRef) => number[][] | undefined;
		sync: string;
		xAxis?: XAxis;
		smoothing?: number;
		height?: number;
		showLegend?: boolean;
		resetZoom?: number;
		onzoom?: (id: string, zoomed: boolean) => void;
	} = $props();

	let panel: HTMLElement | undefined = $state();
	let target: HTMLDivElement | undefined = $state();
	let UPlot: typeof uPlot | null = $state(null);
	let visible = $state(false);
	let theme = $state(0);
	let hover: number | null = $state(null);
	let plot: uPlot | null = null;

	const kind = $derived(
		xAxis === "real" ? "time" : xAxis === "wall" ? "runtime" : chart.axis
	);

	const loaded = $derived(chart.lines.map((line) => pointsOf(line.series)));

	const lineData = $derived(loaded.map((data) => data ?? []));

	const status = $derived(
		loaded.every((data) => data === undefined)
			? "Loading…"
			: lineData.every((data) => data.length === 0)
			? "No data"
			: null
	);

	const xOf = (line: ChartLine, point: number[]): number | null => {
		if (xAxis === "step") {
			return typeof point[0] === "number" ? point[0] : null;
		}
		if (typeof point[1] !== "number") {
			return null;
		}
		return xAxis === "wall" ? point[1] - (line.start ?? point[1]) : point[1];
	};

	const band = $derived(
		lineData.length === 1 && lineData[0].some((point) => point.length > 3)
	);

	const colors = $derived(
		chart.lines.map((line, i) => line.color ?? PALETTE[i % PALETTE.length])
	);

	const multiple = $derived(showLegend || chart.lines.length > 1);

	const aligned = $derived.by(() => {
		const lines = chart.lines.map((line, i) =>
			lineData[i].flatMap((point) => {
				const x = xOf(line, point);
				return x === null ? [] : [{ x, point }];
			})
		);
		const xs = [...new Set(lines.flatMap((points) => points.map(({ x }) => x)))].toSorted(
			(a, b) => a - b
		);
		const index = new Map(xs.map((x, i) => [x, i]));
		const column = (points: { x: number; point: number[] }[], at: number) => {
			const values: (number | null)[] = Array.from({ length: xs.length }, () => null);
			for (const { x, point } of points) {
				values[index.get(x) ?? 0] = point[at] ?? point[2] ?? null;
			}
			return values;
		};
		const ys = lines.map((points) => smooth(column(points, 2), smoothing));
		const bands = band
			? [column(lines[0], 4), column(lines[0], 3)]
			: [];
		return { xs, ys, data: [xs, ...ys, ...bands] as uPlot.AlignedData };
	});

	const lastIndex = (values: (number | null)[]) => values.findLastIndex((value) => value !== null);

	const valueAt = (values: (number | null)[], at: number | null): number | null => {
		const last = lastIndex(values);
		if (at === null) {
			return last >= 0 ? values[last] : null;
		}
		if (at > last || at < values.findIndex((value) => value !== null)) {
			return null;
		}
		return values.slice(0, at + 1).findLast((value) => value !== null) ?? null;
	};

	const legend = $derived(
		chart.lines.map((line, i) => {
			const value = valueAt(aligned.ys[i], hover);
			return {
				key: line.key,
				label: line.label,
				title: line.title ?? line.key,
				color: colors[i],
				value: value === null || value === undefined ? "" : formatNumber(value)
			};
		})
	);

	const formatX = (value: number) => {
		if (kind === "time") {
			return formatDateTime(new Date(value * 1000), clock.local);
		}
		return kind === "runtime"
			? formatDuration(value)
			: `step ${value.toLocaleString("en-US")}`;
	};

	const hoverX = $derived(hover === null ? null : aligned.xs[hover]);

	const options = (width: number, element: HTMLElement): uPlot.Options => {
		const style = getComputedStyle(element);
		const axis = style.color;
		const grid = style.borderTopColor;
		const font = `11px ${style.fontFamily}`;
		const axisKind = kind;
		const strokes = colors;
		const tickValues = (
			_u: uPlot,
			splits: number[],
			_axis: number,
			_space: number,
			increment: number
		) =>
			splits.map((value) => {
				if (axisKind === "time") {
					return formatTimeTick(value, increment);
				}
				return axisKind === "runtime" ? formatDuration(value) : formatTick(value);
			});
		const hidden: uPlot.Series = {
			stroke: "transparent",
			width: 0,
			spanGaps: true,
			points: { show: false }
		};
		return {
			width,
			height,
			padding: [8, 18, 0, 0],
			legend: { show: false },
			scales: { x: { time: axisKind === "time" } },
			series: [
				{},
				...chart.lines.map((line, i) => ({
					label: line.label,
					stroke: strokes[i],
					width: 1.5,
					spanGaps: true,
					points: { show: false }
				})),
				...(band ? [hidden, hidden] : [])
			],
			bands: band ? [{ series: [2, 3], fill: `${strokes[0]}2a` }] : [],
			cursor: {
				sync: { key: sync, setSeries: false },
				drag: { x: true, y: false },
				points: { size: 5 }
			},
			axes: [
				{
					stroke: axis,
					font,
					size: 20,
					gap: 3,
					space: 70,
					incrs: axisKind === "time"
						? undefined
						: axisKind === "runtime"
						? RUNTIME_INCREMENTS
						: STEP_INCREMENTS,
					ticks: { show: false },
					grid: { stroke: grid, width: 1 },
					values: tickValues
				},
				{
					stroke: axis,
					font,
					gap: 4,
					space: 24,
					ticks: { show: false },
					grid: { stroke: grid, width: 1 },
					values: (_u, splits) => splits.map(formatTick),
					size: (_u, values) =>
						values ? Math.max(3, ...values.map((value) => value.length)) * 6.5 + 8 : 32
				}
			],
			hooks: {
				setCursor: [
					(u) => {
						hover = u.cursor.idx ?? null;
					}
				],
				setScale: [
					(u, key) => {
						if (key === "x") {
							onzoom?.(chart.id, isZoomed(u));
						}
					}
				]
			}
		};
	};

	const isZoomed = (u: uPlot): boolean => {
		const xs = u.data[0];
		const { min, max } = u.scales.x;
		if (xs.length === 0 || min === undefined || max === undefined) {
			return false;
		}
		const first = xs[0];
		const last = xs[xs.length - 1];
		const epsilon = (last - first) * 1e-9;
		return min > first + epsilon || max < last - epsilon;
	};

	const onScheme = () => {
		theme++;
	};

	onMount(() => {
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					visible = true;
					observer.disconnect();
				}
			},
			{ rootMargin: "200px" }
		);
		if (panel) {
			observer.observe(panel);
		}
		const scheme = matchMedia("(prefers-color-scheme: dark)");
		scheme.addEventListener("change", onScheme);
		void import("uplot").then((module) => {
			UPlot = module.default;
		});
		return () => {
			observer.disconnect();
			scheme.removeEventListener("change", onScheme);
		};
	});

	$effect(() => {
		if (!visible || !UPlot || !target || !panel) {
			return;
		}
		void theme;
		const element = target;
		const id = chart.id;
		const created = new UPlot(
			options(element.clientWidth, panel),
			untrack(() => aligned.data),
			element
		);
		plot = created;
		const resize = new ResizeObserver(() => {
			created.setSize({ width: element.clientWidth, height });
		});
		resize.observe(element);
		return () => {
			resize.disconnect();
			created.destroy();
			plot = null;
			onzoom?.(id, false);
		};
	});

	$effect(() => {
		const data = aligned.data;
		plot?.setData(data);
	});

	$effect(() => {
		if (resetZoom > 0 && plot) {
			plot.setData(plot.data);
		}
	});
</script>

<section class="chart" bind:this={panel}>
	<header>
		<h3 title={chart.title}>{chart.title}</h3>
		{#if hoverX !== null}
			<span class="x">{formatX(hoverX)}</span>
		{/if}
		{#if !multiple}
			<span class="value" style:color={legend[0].color}>{legend[0].value}</span>
		{/if}
	</header>
	<div class="area">
		<div class="plot" bind:this={target} style:height="{height}px"></div>
		{#if status}
			<div class="status">{status}</div>
		{/if}
	</div>
	{#if multiple}
		<ul class="legend">
			{#each legend as item (item.key)}
				<li title={item.title}>
					<span class="swatch" style:background={item.color}></span>
					{item.label}
					<span class="value">{item.value}</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.chart {
		min-width: 0;
		padding: 4px 6px 6px;
		border: 1px solid var(--border);
		border-radius: 6px;
		color: var(--fg-muted);
	}

	header {
		display: flex;
		align-items: baseline;
		gap: 8px;
		min-height: 18px;
		padding: 0 4px 2px;
	}

	h3 {
		flex: 1 1 auto;
		min-width: 0;
		overflow: hidden;
		color: var(--fg);
		font-size: 12px;
		font-weight: 500;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.x {
		flex: none;
		font-size: 11px;
	}

	.value {
		flex: none;
		font-family: var(--font-mono);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}

	.plot {
		overflow: hidden;
	}

	.area {
		position: relative;
	}

	.status {
		display: flex;
		position: absolute;
		inset: 0;
		align-items: center;
		justify-content: center;
		font-size: 11px;
		pointer-events: none;
	}

	.plot :global(.u-select) {
		background: color-mix(in srgb, var(--accent) 15%, transparent);
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0 10px;
		margin: 2px 0 0;
		padding: 0 4px;
		font-size: 11px;
		list-style: none;
	}

	.legend li {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		white-space: nowrap;
	}

	.legend .value {
		color: var(--fg);
	}

	.swatch {
		width: 8px;
		height: 2px;
		border-radius: 1px;
	}
</style>
