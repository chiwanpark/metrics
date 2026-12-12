import { dev } from "$app/env";
import { env } from "cloudflare:workers";
import {
	encodeKeyPath,
	encoder,
	encodeRfc3986,
	hmac,
	hmacKey,
	type ObjectStore,
	type ObjectTarget,
	setObjectHeaders,
	SIGNED_URL_TTL_SECONDS,
	type UrlSigner
} from "./storage-common";

const API_VERSION = "2025-05-05";
const DELETE_BATCH = 256;
const ERROR_TEXT_LENGTH = 500;

export const AZURE_MAX_UPLOAD_BYTES = 50_000 * 1024 * 1024;
export const AZURE_UPLOAD_HEADERS = ["x-ms-blob-type:BlockBlob"];

const STANDARD_SIGNED_HEADERS = [
	"content-encoding",
	"content-language",
	"content-length",
	"content-md5",
	"content-type",
	"date",
	"if-modified-since",
	"if-match",
	"if-none-match",
	"if-unmodified-since",
	"range"
];

const PASSED_RESPONSE_HEADERS = [
	"Content-Type",
	"Content-Length",
	"Content-Range",
	"ETag",
	"Last-Modified"
];

export interface AzureConfig {
	account: string;
	key: string;
	container: string;
	endpoint: string;
}

export const readAzureConfig = (): AzureConfig | null => {
	const account = env.AZURE_STORAGE_ACCOUNT?.trim();
	const key = env.AZURE_STORAGE_KEY?.trim();
	const container = env.AZURE_STORAGE_CONTAINER?.trim();
	const endpoint = env.AZURE_STORAGE_ENDPOINT?.trim();
	if (!account || !key || !container || (dev && !endpoint)) {
		return null;
	}
	return {
		account,
		key,
		container,
		endpoint: (endpoint || `https://${account}.blob.core.windows.net`).replace(/\/+$/, "")
	};
};

const toBase64 = (bytes: ArrayBuffer): string =>
	btoa(String.fromCharCode(...new Uint8Array(bytes)));

let accountKeyCache: { secret: string; key: Promise<CryptoKey> } | null = null;

const accountKey = (secret: string): Promise<CryptoKey> => {
	if (accountKeyCache?.secret !== secret) {
		accountKeyCache = {
			secret,
			key: hmacKey(Uint8Array.from(atob(secret), (ch) => ch.charCodeAt(0)))
		};
	}
	return accountKeyCache.key;
};

const sasTime = (ms: number): string => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const errorText = async (response: Response): Promise<string> =>
	`${response.status} ${(await response.text()).slice(0, ERROR_TEXT_LENGTH)}`;

const parseBatchFailures = (text: string, keys: string[]): string[] => {
	const statuses = new Map<number, string>();
	for (const match of text.matchAll(/Content-ID:\s*(\d+)[\s\S]*?HTTP\/1\.1 (\d{3})([^\r\n]*)/g)) {
		statuses.set(Number(match[1]), `${match[2]}${match[3]}`);
	}
	const failures: string[] = [];
	keys.forEach((key, index) => {
		const status = statuses.get(index);
		if (status === undefined) {
			failures.push(`${key}: no response`);
		} else if (!status.startsWith("202") && !status.startsWith("404")) {
			failures.push(`${key}: ${status}`);
		}
	});
	return failures;
};

export class AzureBlobStore implements ObjectStore, UrlSigner {
	constructor(private readonly config: AzureConfig) {}

	private blobUrl(key: string): URL {
		return new URL(
			`${this.config.endpoint}/${encodeRfc3986(this.config.container)}/${encodeKeyPath(key)}`
		);
	}

	private async signature(text: string): Promise<string> {
		return toBase64(await hmac(await accountKey(this.config.key), text));
	}

	async sign(target: ObjectTarget): Promise<string> {
		if (target.uploadId !== undefined) {
			throw new Error("Azure Blob Storage does not support multipart upload URLs");
		}
		const permissions = target.method === "PUT" ? "cw" : "r";
		const expiry = sasTime(Date.now() + SIGNED_URL_TTL_SECONDS * 1000);
		const protocol = this.config.endpoint.startsWith("https:") ? "https" : "";
		const stringToSign = [
			permissions,
			"",
			expiry,
			`/blob/${this.config.account}/${this.config.container}/${target.key}`,
			"",
			"",
			protocol,
			API_VERSION,
			"b",
			"",
			"",
			"",
			"",
			"",
			"",
			""
		].join("\n");
		const params = new URLSearchParams({ sv: API_VERSION, se: expiry, sr: "b", sp: permissions });
		if (protocol) {
			params.set("spr", protocol);
		}
		params.set("sig", await this.signature(stringToSign));
		return `${this.blobUrl(target.key)}?${params}`;
	}

	private async authorization(
		method: string,
		url: URL,
		headers: Headers,
		contentLength: number
	): Promise<string> {
		const standard = STANDARD_SIGNED_HEADERS.map((name) =>
			name === "content-length"
				? (contentLength > 0 ? String(contentLength) : "")
				: (headers.get(name) ?? "")
		);
		const canonicalHeaders = [...headers]
			.filter(([name]) => name.startsWith("x-ms-"))
			.toSorted(([a], [b]) => compare(a, b))
			.map(([name, value]) => `${name}:${value.replace(/\s+/g, " ").trim()}\n`)
			.join("");
		const query = new Map<string, string[]>();
		for (const [name, value] of url.searchParams) {
			const lower = name.toLowerCase();
			query.set(lower, [...(query.get(lower) ?? []), value]);
		}
		const canonicalQuery = [...query]
			.toSorted(([a], [b]) => compare(a, b))
			.map(([name, values]) => `\n${name}:${values.toSorted(compare).join(",")}`)
			.join("");
		const stringToSign = [method, ...standard].join("\n") + "\n" + canonicalHeaders
			+ `/${this.config.account}${url.pathname}${canonicalQuery}`;
		return `SharedKey ${this.config.account}:${await this.signature(stringToSign)}`;
	}

	private async send(
		method: string,
		url: URL,
		headers = new Headers(),
		body?: Uint8Array<ArrayBuffer>
	): Promise<Response> {
		headers.set("x-ms-date", new Date().toUTCString());
		headers.set("x-ms-version", API_VERSION);
		headers.set(
			"Authorization",
			await this.authorization(method, url, headers, body?.byteLength ?? 0)
		);
		return fetch(url, { method, headers, body });
	}

	async readText(key: string): Promise<string | null> {
		const response = await this.send("GET", this.blobUrl(key));
		if (response.status === 404) {
			await response.body?.cancel();
			return null;
		}
		if (!response.ok) {
			throw new Error(`failed to read ${key} from Azure: ${await errorText(response)}`);
		}
		return response.text();
	}

	async deleteKeys(keys: string[]): Promise<void> {
		const failures: string[] = [];
		for (let start = 0; start < keys.length; start += DELETE_BATCH) {
			failures.push(...(await this.deleteBatch(keys.slice(start, start + DELETE_BATCH))));
		}
		if (failures.length > 0) {
			throw new Error(
				`failed to delete ${failures.length} blobs from Azure: ${failures.slice(0, 5).join("; ")}`
			);
		}
	}

	private async deleteBatch(keys: string[]): Promise<string[]> {
		const boundary = `batch_${crypto.randomUUID()}`;
		const date = new Date().toUTCString();
		const parts = await Promise.all(keys.map(async (key, index) => {
			const url = this.blobUrl(key);
			const authorization = await this.authorization(
				"DELETE",
				url,
				new Headers({ "x-ms-date": date }),
				0
			);
			return [
				`--${boundary}`,
				"Content-Type: application/http",
				"Content-Transfer-Encoding: binary",
				`Content-ID: ${index}`,
				"",
				`DELETE ${url.pathname} HTTP/1.1`,
				`x-ms-date: ${date}`,
				`Authorization: ${authorization}`,
				"Content-Length: 0",
				"",
				""
			].join("\r\n");
		}));
		const response = await this.send(
			"POST",
			new URL(
				`${this.config.endpoint}/${
					encodeRfc3986(this.config.container)
				}?restype=container&comp=batch`
			),
			new Headers({ "Content-Type": `multipart/mixed; boundary=${boundary}` }),
			encoder.encode(`${parts.join("")}--${boundary}--\r\n`)
		);
		if (response.status !== 202) {
			throw new Error(`failed to delete blobs from Azure: ${await errorText(response)}`);
		}
		return parseBatchFailures(await response.text(), keys);
	}

	private async blobRange(url: URL, range: string | null): Promise<string | null | false> {
		if (range === null) {
			return null;
		}
		if (/^bytes=\d+-\d*$/.test(range)) {
			return range;
		}
		const suffix = /^bytes=-(\d+)$/.exec(range);
		if (!suffix) {
			return null;
		}
		const response = await this.send("HEAD", url);
		if (!response.ok) {
			return null;
		}
		const size = Number(response.headers.get("Content-Length"));
		const length = Math.min(Number(suffix[1]), size);
		if (length === 0) {
			return false;
		}
		return `bytes=${size - length}-${size - 1}`;
	}

	async serve(key: string, request: Request, filename: string | null): Promise<Response> {
		const method = request.method === "HEAD" ? "HEAD" : "GET";
		const url = this.blobUrl(key);
		const headers = new Headers();
		if (method === "GET") {
			const range = await this.blobRange(url, request.headers.get("Range"));
			if (range === false) {
				return new Response("Range Not Satisfiable", { status: 416 });
			}
			if (range !== null) {
				headers.set("x-ms-range", range);
			}
		}
		const response = await this.send(method, url, headers);
		if (response.status === 404) {
			await response.body?.cancel();
			return new Response("Not Found", { status: 404 });
		}
		if (response.status === 416) {
			await response.body?.cancel();
			const contentRange = response.headers.get("Content-Range");
			return new Response("Range Not Satisfiable", {
				status: 416,
				headers: contentRange ? { "Content-Range": contentRange } : {}
			});
		}
		if (!response.ok) {
			console.warn(`failed to read ${key} from Azure: ${await errorText(response)}`);
			return new Response("Bad Gateway", { status: 502 });
		}
		const result = new Headers();
		for (const name of PASSED_RESPONSE_HEADERS) {
			const value = response.headers.get(name);
			if (value !== null) {
				result.set(name, value);
			}
		}
		setObjectHeaders(result, filename);
		return new Response(method === "HEAD" ? null : response.body, {
			status: response.status,
			headers: result
		});
	}
}
