import type { GraphQLFieldResolver } from "graphql";
import { isJsonObject, parseLooseJson } from "../../loose-json";
import { UserError } from "../errors";
import type { ArtifactStorage } from "../storage";

export interface Context {
	db: D1Database;
	entityName: string;
	storage: ArtifactStorage;
}

export type ResolverMap = Record<string, GraphQLFieldResolver<never, Context, never>>;

export const checkEntity = (entityName: string | null | undefined, context: Context): void => {
	if (entityName && entityName !== context.entityName) {
		throw new UserError(
			`entity "${entityName}" does not exist; this server has only entity "${context.entityName}"`
		);
	}
};

export const checkJsonObject = (
	value: string | null | undefined,
	field: string
): string | null => {
	if (value === null || value === undefined) {
		return null;
	}
	let parsed: unknown;
	try {
		parsed = parseLooseJson(value);
	} catch {
		throw new UserError(`${field} is not valid JSON`);
	}
	if (!isJsonObject(parsed)) {
		throw new UserError(`${field} must be a JSON object`);
	}
	return value;
};
