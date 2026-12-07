import { env } from "cloudflare:workers";

export const getEntityName = (): string => env.ENTITY_NAME;

export interface AccessConfig {
	issuer: string;
	audience: string;
}

export const getAccessConfig = (): AccessConfig | null => {
	const teamDomain: string = env.ACCESS_TEAM_DOMAIN.trim();
	const audience: string = env.ACCESS_AUD.trim();
	if (!teamDomain || !audience) {
		return null;
	}
	const url = new URL(teamDomain.includes("://") ? teamDomain : `https://${teamDomain}`);
	if (url.protocol !== "https:") {
		throw new Error("ACCESS_TEAM_DOMAIN must use https");
	}
	return { issuer: url.origin, audience };
};
