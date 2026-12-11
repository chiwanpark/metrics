export class Selection<T> {
	selected = $state<T[]>([]);
	readonly #keys: () => T[];

	constructor(keys: () => T[]) {
		this.#keys = keys;
	}

	readonly items = $derived.by(() => {
		const visible = new Set(this.#keys());
		return this.selected.filter((key) => visible.has(key));
	});

	readonly all = $derived.by(() => {
		const count = this.#keys().length;
		return count > 0 && this.items.length === count;
	});

	readonly some = $derived(this.items.length > 0 && !this.all);

	toggleAll = (): void => {
		this.selected = this.all ? [] : this.#keys();
	};

	clear = (): void => {
		this.selected = [];
	};
}
