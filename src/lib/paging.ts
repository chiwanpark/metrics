export const PAGE_SIZES = [50, 100, 250, 500];
export const DEFAULT_PAGE_SIZE = 100;

export interface PageQuery {
	page: number;
	size: number;
}

export const readPageQuery = (url: URL): PageQuery => {
	const size = Number(url.searchParams.get("size"));
	const page = Number(url.searchParams.get("page"));
	return {
		size: PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE,
		page: Number.isSafeInteger(page) && page >= 1 ? page : 1
	};
};

export const pageCount = (total: number, size: number): number =>
	Math.max(1, Math.ceil(total / size));

export const withParams = (
	url: { readonly href: string },
	params: Record<string, string | number | null>
): string => {
	const next = new URL(url.href);
	for (const [key, value] of Object.entries(params)) {
		if (value === null) {
			next.searchParams.delete(key);
		} else {
			next.searchParams.set(key, String(value));
		}
	}
	return next.pathname + next.search;
};
