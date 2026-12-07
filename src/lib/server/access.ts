import { createRemoteJWKSet, errors, jwtVerify } from "jose";
import type { AccessConfig } from "./config";

const KEY_SET_ERRORS = new Set(["ERR_JOSE_GENERIC", "ERR_JWKS_TIMEOUT", "ERR_JWKS_INVALID"]);

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

const getKeySet = (issuer: string) => {
	let keySet = keySets.get(issuer);
	if (!keySet) {
		keySet = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
		keySets.set(issuer, keySet);
	}
	return keySet;
};

export const verifyAccessRequest = async (
	request: Request,
	config: AccessConfig
): Promise<boolean> => {
	const token = request.headers.get("Cf-Access-Jwt-Assertion");
	if (!token) {
		return false;
	}
	try {
		await jwtVerify(token, getKeySet(config.issuer), {
			issuer: config.issuer,
			audience: config.audience,
			algorithms: ["RS256"]
		});
		return true;
	} catch (e) {
		if (e instanceof errors.JOSEError && !KEY_SET_ERRORS.has(e.code)) {
			return false;
		}
		throw e;
	}
};
