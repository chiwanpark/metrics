import { getDB } from "#lib/server/db.ts";
import {
	getWorkerUploadBucket,
	isManifestKey,
	isObjectKey,
	serveArtifactObject,
	verifyObjectUrl
} from "#lib/server/storage.ts";
import type { RequestHandler } from "./$types";

const MD5_HEX_LENGTH = 32;

const forbidden = () => new Response("Forbidden", { status: 403 });

const isStorageKey = (key: string): boolean => isObjectKey(key) || isManifestKey(key);

const readBody = async (request: Request): Promise<ReadableStream | ArrayBuffer | null> => {
	const length = Number(request.headers.get("Content-Length"));
	if (!request.body || length === 0) {
		return new ArrayBuffer(0);
	}
	if (!Number.isSafeInteger(length) || length < 0) {
		return null;
	}
	if (typeof FixedLengthStream !== "function") {
		return request.arrayBuffer();
	}
	const { readable, writable } = new FixedLengthStream(length);
	request.body.pipeTo(writable).catch(() => {});
	return readable;
};

export const GET: RequestHandler = async ({ request, params, url }) => {
	if (!isStorageKey(params.key) || !(await verifyObjectUrl(getDB(), url, "GET", params.key))) {
		return forbidden();
	}
	return serveArtifactObject(params.key, request);
};

export const PUT: RequestHandler = async ({ request, params, url }) => {
	const key = params.key;
	const bucket = getWorkerUploadBucket();
	const target = isStorageKey(key) ? await verifyObjectUrl(getDB(), url, "PUT", key) : null;
	if (!bucket || !target) {
		return forbidden();
	}
	const body = await readBody(request);
	if (body === null) {
		return new Response("Content-Length is required", { status: 411 });
	}
	if (target.uploadId !== undefined && target.partNumber !== undefined) {
		const part = await bucket
			.resumeMultipartUpload(key, target.uploadId)
			.uploadPart(target.partNumber, body);
		return new Response(null, { headers: { ETag: `"${part.etag}"` } });
	}
	let object: R2Object | null;
	try {
		object = await bucket.put(key, body, {
			md5: isObjectKey(key) ? key.slice(-MD5_HEX_LENGTH) : undefined,
			httpMetadata: {
				contentType: request.headers.get("Content-Type") ?? "application/octet-stream"
			}
		});
	} catch (error) {
		console.warn(`failed to store ${key}:`, error);
		return new Response(
			"Failed to store the object; check that the content matches its MD5 digest",
			{ status: 400 }
		);
	}
	return new Response(null, { headers: { ETag: object ? object.httpEtag : "" } });
};
