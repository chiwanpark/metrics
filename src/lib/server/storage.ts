import { dev } from "$app/env";
import { env } from "cloudflare:workers";
import {
	AZURE_MAX_UPLOAD_BYTES,
	AZURE_UPLOAD_HEADERS,
	AzureBlobStore,
	readAzureConfig
} from "./azure-blob";
import { UserError } from "./errors";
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
	type SignedMethod,
	toHex,
	type UrlSigner
} from "./storage-common";

const OBJECT_ROUTE = "/sdk/objects/";
const OBJECT_PREFIX = "artifacts/objects/";
const MANIFEST_PREFIX = "artifacts/manifests/";
const URL_KEY_NAME = "object_url_key";
const R2_REGION = "auto";
const R2_SERVICE = "s3";
const DELETE_BATCH = 1000;

const UPLOADS_DISABLED_MESSAGE =
	"artifact uploads are disabled because the server has no artifact storage; set the R2 or Azure Blob Storage secrets of the server";

interface S3Config {
	accountId: string;
	accessKeyId: string;
	secretAccessKey: string;
	bucket: string;
}

const sha256Hex = async (text: string): Promise<string> =>
	toHex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));

export const isObjectKey = (key: string): boolean =>
	key.startsWith(OBJECT_PREFIX) && /^[0-9a-f]{32}$/.test(key.slice(OBJECT_PREFIX.length));

export const isManifestKey = (key: string): boolean => key.startsWith(MANIFEST_PREFIX);

export const md5HexFromBase64 = (digest: string): string | null => {
	let bytes: string;
	try {
		bytes = atob(digest);
	} catch {
		return null;
	}
	if (bytes.length !== 16) {
		return null;
	}
	return Array.from(bytes, (ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("");
};

export const objectKeyForMd5Hex = (md5Hex: string): string | null =>
	/^[0-9a-f]{32}$/i.test(md5Hex) ? `${OBJECT_PREFIX}${md5Hex.toLowerCase()}` : null;

export const objectKeyForDigest = (digest: string): string | null => {
	const hex = md5HexFromBase64(digest);
	return hex === null ? null : objectKeyForMd5Hex(hex);
};

export const manifestKey = (artifactId: number, name: string): string =>
	`${MANIFEST_PREFIX}${artifactId}/${name}`;

const amzTimestamp = (now: Date): string =>
	now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

class S3Signer implements UrlSigner {
	private readonly host: string;
	private signingKeys = new Map<string, Promise<CryptoKey>>();

	constructor(private readonly config: S3Config) {
		this.host = `${config.accountId}.r2.cloudflarestorage.com`;
	}

	private signingKey(date: string): Promise<CryptoKey> {
		let key = this.signingKeys.get(date);
		if (!key) {
			key = (async () => {
				let secret = await hmac(
					await hmacKey(encoder.encode(`AWS4${this.config.secretAccessKey}`)),
					date
				);
				for (const part of [R2_REGION, R2_SERVICE, "aws4_request"]) {
					secret = await hmac(await hmacKey(secret), part);
				}
				return hmacKey(secret);
			})();
			this.signingKeys.set(date, key);
		}
		return key;
	}

	async sign(target: ObjectTarget, now = new Date()): Promise<string> {
		const timestamp = amzTimestamp(now);
		const date = timestamp.slice(0, 8);
		const scope = `${date}/${R2_REGION}/${R2_SERVICE}/aws4_request`;
		const path = `/${encodeRfc3986(this.config.bucket)}/${encodeKeyPath(target.key)}`;
		const params: [string, string][] = [
			["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
			["X-Amz-Credential", `${this.config.accessKeyId}/${scope}`],
			["X-Amz-Date", timestamp],
			["X-Amz-Expires", String(SIGNED_URL_TTL_SECONDS)],
			["X-Amz-SignedHeaders", "host"]
		];
		if (target.uploadId !== undefined && target.partNumber !== undefined) {
			params.push(["partNumber", String(target.partNumber)], ["uploadId", target.uploadId]);
		}
		const query = params
			.map(([name, value]) => `${encodeRfc3986(name)}=${encodeRfc3986(value)}`)
			.toSorted()
			.join("&");
		const canonicalRequest = [
			target.method,
			path,
			query,
			`host:${this.host}\n`,
			"host",
			"UNSIGNED-PAYLOAD"
		].join("\n");
		const stringToSign = [
			"AWS4-HMAC-SHA256",
			timestamp,
			scope,
			await sha256Hex(canonicalRequest)
		].join("\n");
		const signature = toHex(await hmac(await this.signingKey(date), stringToSign));
		return `https://${this.host}${path}?${query}&X-Amz-Signature=${signature}`;
	}
}

const workerPayload = (target: ObjectTarget, expires: number): string =>
	[target.method, target.key, expires, target.uploadId ?? "", target.partNumber ?? ""].join("\n");

let urlKeyPromise: Promise<CryptoKey> | null = null;

const loadUrlKey = async (db: D1Database): Promise<CryptoKey> => {
	const select = db.prepare("SELECT value FROM server_secrets WHERE name = ?").bind(URL_KEY_NAME);
	let row = await select.first<{ value: string }>();
	if (!row) {
		const value = toHex(crypto.getRandomValues(new Uint8Array(32)));
		await db
			.prepare("INSERT INTO server_secrets (name, value) VALUES (?, ?) ON CONFLICT DO NOTHING")
			.bind(URL_KEY_NAME, value)
			.run();
		row = await select.first<{ value: string }>();
	}
	if (!row) {
		throw new Error("failed to create the object URL key");
	}
	return hmacKey(encoder.encode(row.value));
};

const getUrlKey = (db: D1Database): Promise<CryptoKey> => {
	if (!urlKeyPromise) {
		urlKeyPromise = loadUrlKey(db).catch((error: unknown) => {
			urlKeyPromise = null;
			throw error;
		});
	}
	return urlKeyPromise;
};

class WorkerSigner implements UrlSigner {
	constructor(private readonly origin: string, private readonly db: D1Database) {}

	async sign(target: ObjectTarget): Promise<string> {
		const expires = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS;
		const signature = toHex(
			await hmac(await getUrlKey(this.db), workerPayload(target, expires))
		);
		const params = new URLSearchParams({ expires: String(expires) });
		if (target.uploadId !== undefined && target.partNumber !== undefined) {
			params.set("uploadId", target.uploadId);
			params.set("partNumber", String(target.partNumber));
		}
		params.set("signature", signature);
		return `${this.origin}${OBJECT_ROUTE}${encodeKeyPath(target.key)}?${params}`;
	}
}

const timingSafeEqual = (a: string, b: string): boolean => {
	if (a.length !== b.length) {
		return false;
	}
	let diff = 0;
	for (let i = 0; i < a.length; i++) {
		diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}
	return diff === 0;
};

export const verifyObjectUrl = async (
	db: D1Database,
	url: URL,
	method: SignedMethod,
	key: string
): Promise<ObjectTarget | null> => {
	const expires = Number(url.searchParams.get("expires"));
	const signature = url.searchParams.get("signature") ?? "";
	if (!Number.isSafeInteger(expires) || expires < Date.now() / 1000) {
		return null;
	}
	const uploadId = url.searchParams.get("uploadId");
	const partNumber = url.searchParams.get("partNumber");
	const target: ObjectTarget = { method, key };
	if (uploadId !== null && partNumber !== null) {
		target.uploadId = uploadId;
		target.partNumber = Number(partNumber);
		if (!Number.isSafeInteger(target.partNumber)) {
			return null;
		}
	}
	const expected = toHex(await hmac(await getUrlKey(db), workerPayload(target, expires)));
	return timingSafeEqual(expected, signature) ? target : null;
};

const readS3Config = (): S3Config | null => {
	if (dev) {
		return null;
	}
	const accountId = env.R2_ACCOUNT_ID?.trim();
	const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
	const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
	const bucket = env.R2_BUCKET_NAME?.trim();
	if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
		return null;
	}
	return { accountId, accessKeyId, secretAccessKey, bucket };
};

const rangeHeader = (range: R2Range, size: number): string => {
	if ("suffix" in range && range.suffix !== undefined) {
		const length = Math.min(range.suffix, size);
		return `bytes ${size - length}-${size - 1}/${size}`;
	}
	const offset = "offset" in range && range.offset !== undefined ? range.offset : 0;
	const length = "length" in range && range.length !== undefined ? range.length : size - offset;
	return `bytes ${offset}-${offset + length - 1}/${size}`;
};

class R2Store implements ObjectStore {
	constructor(readonly bucket: R2Bucket) {}

	async readText(key: string): Promise<string | null> {
		const object = await this.bucket.get(key);
		return object ? object.text() : null;
	}

	async deleteKeys(keys: string[]): Promise<void> {
		for (let start = 0; start < keys.length; start += DELETE_BATCH) {
			await this.bucket.delete(keys.slice(start, start + DELETE_BATCH));
		}
	}

	async serve(key: string, request: Request, filename: string | null): Promise<Response> {
		const hasRange = request.headers.has("Range");
		let object: R2Object | R2ObjectBody | null;
		try {
			object = request.method === "HEAD"
				? await this.bucket.head(key)
				: await this.bucket.get(key, hasRange ? { range: request.headers } : {});
		} catch {
			return new Response("Range Not Satisfiable", { status: 416 });
		}
		if (!object) {
			return new Response("Not Found", { status: 404 });
		}
		const headers = new Headers();
		object.writeHttpMetadata(headers);
		headers.set("ETag", object.httpEtag);
		setObjectHeaders(headers, filename);
		const body = "body" in object ? (object as R2ObjectBody).body : null;
		if (!body) {
			headers.set("Content-Length", String(object.size));
			return new Response(null, { headers });
		}
		if (hasRange && object.range) {
			headers.set("Content-Range", rangeHeader(object.range, object.size));
			return new Response(body, { status: 206, headers });
		}
		return new Response(body, { headers });
	}
}

export const getWorkerUploadBucket = (): R2Bucket | null =>
	dev && !readAzureConfig() ? env.ARTIFACTS : null;

export const getObjectStore = (): ObjectStore => {
	const azure = readAzureConfig();
	return azure ? new AzureBlobStore(azure) : new R2Store(env.ARTIFACTS);
};

export const serveArtifactObject = (
	key: string,
	request: Request,
	filename: string | null = null
): Promise<Response> => getObjectStore().serve(key, request, filename);

export class ArtifactStorage {
	readonly uploadHeaders: string[];
	readonly maxUploadBytes: number | null;
	readonly uploads: boolean;
	private readonly store: ObjectStore;
	private readonly bucket: R2Bucket | null;
	private readonly signer: UrlSigner;
	private readonly workerSigner: UrlSigner;

	constructor(db: D1Database, origin: string) {
		this.workerSigner = new WorkerSigner(origin, db);
		const azure = readAzureConfig();
		if (azure) {
			const store = new AzureBlobStore(azure);
			this.store = store;
			this.signer = store;
			this.bucket = null;
			this.uploadHeaders = AZURE_UPLOAD_HEADERS;
			this.maxUploadBytes = AZURE_MAX_UPLOAD_BYTES;
			this.uploads = true;
		} else {
			const s3 = readS3Config();
			this.bucket = env.ARTIFACTS;
			this.store = new R2Store(this.bucket);
			this.signer = s3 ? new S3Signer(s3) : this.workerSigner;
			this.uploadHeaders = [];
			this.maxUploadBytes = null;
			this.uploads = s3 !== null || dev;
		}
	}

	checkUploads(): void {
		if (!this.uploads) {
			throw new UserError(UPLOADS_DISABLED_MESSAGE);
		}
	}

	get multipart(): boolean {
		return this.bucket !== null && this.uploads;
	}

	private multipartBucket(): R2Bucket {
		this.checkUploads();
		if (!this.bucket) {
			throw new Error("multipart uploads need the R2 storage");
		}
		return this.bucket;
	}

	async uploadUrl(key: string): Promise<string> {
		this.checkUploads();
		return this.signer.sign({ method: "PUT", key });
	}

	downloadUrl(key: string): Promise<string> {
		return this.signer.sign({ method: "GET", key });
	}

	workerDownloadUrl(key: string): Promise<string> {
		return this.workerSigner.sign({ method: "GET", key });
	}

	async partUploadUrl(key: string, uploadId: string, partNumber: number): Promise<string> {
		this.checkUploads();
		return this.signer.sign({ method: "PUT", key, uploadId, partNumber });
	}

	async createMultipartUpload(key: string): Promise<string> {
		const upload = await this.multipartBucket().createMultipartUpload(key, {
			httpMetadata: { contentType: "application/octet-stream" }
		});
		return upload.uploadId;
	}

	async completeMultipartUpload(
		key: string,
		uploadId: string,
		parts: { partNumber: number; etag: string }[]
	): Promise<void> {
		await this.multipartBucket().resumeMultipartUpload(key, uploadId).complete(parts);
	}

	readText(key: string): Promise<string | null> {
		return this.store.readText(key);
	}

	deleteKeys(keys: string[]): Promise<void> {
		return this.store.deleteKeys(keys);
	}
}
