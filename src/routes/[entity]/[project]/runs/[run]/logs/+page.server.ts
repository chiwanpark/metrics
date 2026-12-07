import { readPageQuery } from "#lib/paging.ts";
import { getDB } from "#lib/server/db.ts";
import { readLogPage } from "#lib/server/viewer.ts";
import { LOG_STREAMS, type LogStream } from "#lib/types.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ parent, url }) => {
	const { run } = await parent();
	const { page, size } = readPageQuery(url);
	const streamParam = url.searchParams.get("stream") as LogStream;
	const stream = LOG_STREAMS.includes(streamParam) ? streamParam : "all";
	const search = url.searchParams.get("q") ?? "";
	const tail = !url.searchParams.has("page");
	return {
		stream,
		search,
		tail,
		logs: await readLogPage(getDB(), run, { page: tail ? null : page, size, stream, search })
	};
};
