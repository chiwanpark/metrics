export const SIGNED_URL_TTL_SECONDS = 24 * 60 * 60;

export const encoder = new TextEncoder();

export type SignedMethod = "GET" | "PUT";

export interface ObjectTarget {
	method: SignedMethod;
	key: string;
	uploadId?: string;
	partNumber?: number;
}

export interface UrlSigner {
	sign(target: ObjectTarget): Promise<string>;
}

export interface ObjectStore {
	readText(key: string): Promise<string | null>;
	deleteKeys(keys: string[]): Promise<void>;
	serve(key: string, request: Request, filename: string | null): Promise<Response>;
}

export const toHex = (bytes: ArrayBuffer | Uint8Array): string =>
	Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

export const hmacKey = (secret: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<CryptoKey> =>
	crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

export const hmac = async (key: CryptoKey, text: string): Promise<ArrayBuffer> =>
	crypto.subtle.sign("HMAC", key, encoder.encode(text));

export const encodeRfc3986 = (value: string): string =>
	encodeURIComponent(value).replace(
		/[!'()*]/g,
		(ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
	);

export const encodeKeyPath = (key: string): string => key.split("/").map(encodeRfc3986).join("/");

export const contentDisposition = (filename: string): string =>
	`attachment; filename*=UTF-8''${encodeRfc3986(filename)}`;

export const setObjectHeaders = (headers: Headers, filename: string | null): void => {
	headers.set("Accept-Ranges", "bytes");
	headers.set("Cache-Control", "private, max-age=0");
	if (filename !== null) {
		headers.set("Content-Disposition", contentDisposition(filename));
	}
};
