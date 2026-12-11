import { hasObjectKey } from "./artifacts";
import { authenticate } from "./auth";
import { getEntityName } from "./config";
import { getDB } from "./db";
import { getArtifactsBucket, objectKeyForMd5Hex, serveObject } from "./storage";

export const serveArtifactFile = async (
	request: Request,
	entity: string,
	md5Hex: string
): Promise<Response> => {
	const db = getDB();
	if (!(await authenticate(db, request))) {
		return new Response("invalid API key", { status: 401 });
	}
	if (entity !== getEntityName()) {
		return new Response(`entity "${entity}" does not exist`, { status: 404 });
	}
	const key = objectKeyForMd5Hex(md5Hex);
	if (!key || !(await hasObjectKey(db, key))) {
		return new Response("Not Found", { status: 404 });
	}
	return serveObject(getArtifactsBucket(), key, request);
};
