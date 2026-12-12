// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	namespace Cloudflare {
		interface Env {
			R2_ACCOUNT_ID?: string;
			R2_BUCKET_NAME?: string;
			R2_ACCESS_KEY_ID?: string;
			R2_SECRET_ACCESS_KEY?: string;
			AZURE_STORAGE_ACCOUNT?: string;
			AZURE_STORAGE_KEY?: string;
			AZURE_STORAGE_CONTAINER?: string;
			AZURE_STORAGE_ENDPOINT?: string;
		}
	}
}

export {};
