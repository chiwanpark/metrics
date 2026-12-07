import { env } from "cloudflare:workers";

export const getEntityName = (): string => env.ENTITY_NAME;
