import { untrack } from "svelte";
import { SvelteMap, SvelteSet } from "svelte/reactivity";
import { type ChartSection, sectionSeries, seriesId, type SeriesRef } from "./charts";
import type { ChartDataRequest, ChartDataResponse, LineStream } from "./types";

const STREAMS: LineStream[] = ["history", "events"];

const strideKey = (run: string, stream: LineStream) => JSON.stringify([run, stream]);

const toRequest = (refs: SeriesRef[]): ChartDataRequest => {
	const runs = new Map<string, Record<LineStream, string[]>>();
	for (const ref of refs) {
		const keys = runs.get(ref.run) ?? { history: [], events: [] };
		keys[ref.stream].push(ref.key);
		runs.set(ref.run, keys);
	}
	return { runs: [...runs].map(([name, keys]) => ({ name, ...keys })) };
};

const responseError = async (response: Response): Promise<string> => {
	const body: unknown = await response.json().catch(() => null);
	const message = typeof body === "object" && body !== null && "message" in body
		? body.message
		: null;
	return typeof message === "string" ? message : `${response.status} ${response.statusText}`;
};

export class ChartLoader {
	readonly open = new SvelteSet<string>();
	error: string | null = $state(null);
	readonly #url: () => string;
	readonly #points = new SvelteMap<string, number[][]>();
	readonly #texts = new Map<string, string>();
	readonly #strides = new SvelteMap<string, number>();
	readonly #loading = new SvelteSet<string>();
	#token: unknown = undefined;
	#requested = new Set<string>();

	constructor(url: () => string) {
		this.#url = url;
	}

	points = (series: SeriesRef): number[][] | undefined => this.#points.get(series.id);

	loading = (section: ChartSection): boolean =>
		sectionSeries(section).some((series) => this.#loading.has(series.id));

	stride = (run: string): number =>
		Math.max(1, ...STREAMS.map((stream) => this.#strides.get(strideKey(run, stream)) ?? 1));

	toggle = (title: string, open: boolean): void => {
		if (open) {
			this.open.add(title);
		} else {
			this.open.delete(title);
		}
	};

	load(token: unknown, sections: ChartSection[]): void {
		const needed = sections
			.filter((section) => this.open.has(section.title))
			.flatMap(sectionSeries);
		untrack(() => {
			if (token !== this.#token) {
				this.#token = token;
				this.#requested = new Set();
				this.#loading.clear();
				this.error = null;
			}
			const missing = new Map<string, SeriesRef>();
			for (const series of needed) {
				if (!this.#requested.has(series.id)) {
					missing.set(series.id, series);
				}
			}
			if (missing.size > 0) {
				void this.#fetch([...missing.values()]);
			}
		});
	}

	async #fetch(refs: SeriesRef[]): Promise<void> {
		const token = this.#token;
		const requested = this.#requested;
		for (const series of refs) {
			requested.add(series.id);
			this.#loading.add(series.id);
		}
		try {
			const response = await fetch(this.#url(), {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(toRequest(refs))
			});
			if (!response.ok) {
				throw new Error(await responseError(response));
			}
			const data = (await response.json()) as ChartDataResponse;
			if (token === this.#token) {
				this.#apply(refs, data);
				this.error = null;
			}
		} catch (e) {
			if (token === this.#token) {
				for (const series of refs) {
					requested.delete(series.id);
				}
				this.error = e instanceof Error ? e.message : String(e);
			}
		} finally {
			if (token === this.#token) {
				for (const series of refs) {
					this.#loading.delete(series.id);
				}
			}
		}
	}

	#apply(refs: SeriesRef[], data: ChartDataResponse): void {
		const received = new Map<string, string>();
		const streams = new Set(refs.map((series) => strideKey(series.run, series.stream)));
		for (const run of data.runs) {
			for (const stream of STREAMS) {
				for (const series of run[stream].series) {
					received.set(seriesId(run.name, stream, series.key), series.points);
				}
				const key = strideKey(run.name, stream);
				if (streams.has(key)) {
					this.#strides.set(key, run[stream].stride);
				}
			}
		}
		for (const series of refs) {
			const text = received.get(series.id) ?? "[]";
			if (this.#texts.get(series.id) !== text || !this.#points.has(series.id)) {
				this.#texts.set(series.id, text);
				this.#points.set(series.id, JSON.parse(text) as number[][]);
			}
		}
	}
}
