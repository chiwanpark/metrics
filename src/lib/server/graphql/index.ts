import {
	buildSchema,
	defaultFieldResolver,
	execute,
	type ExecutionResult,
	GraphQLError,
	type GraphQLFieldResolver,
	parse,
	validate
} from "graphql";
import { type Context, resolvers, UserError } from "./resolvers";
import { typeDefs } from "./schema";

export interface GraphQLRequest {
	query?: unknown;
	variables?: unknown;
	operationName?: unknown;
}

export interface GraphQLResponse {
	status: number;
	body: ExecutionResult;
}

const schema = buildSchema(typeDefs);

const fieldResolver: GraphQLFieldResolver<unknown, Context> = (source, args, context, info) => {
	const resolver = resolvers[info.parentType.name]?.[info.fieldName] as
		| GraphQLFieldResolver<unknown, Context>
		| undefined;
	return (resolver ?? defaultFieldResolver)(source, args, context, info);
};

const maskError = (error: GraphQLError): GraphQLError => {
	const original = error.originalError;
	if (!original || original instanceof UserError || original instanceof GraphQLError) {
		return error;
	}
	console.error(original);
	return new GraphQLError("Internal server error", { nodes: error.nodes, path: error.path });
};

const badRequest = (errors: readonly GraphQLError[]): GraphQLResponse => ({
	status: 400,
	body: { errors }
});

export const executeGraphQL = async (
	request: GraphQLRequest,
	context: Context
): Promise<GraphQLResponse> => {
	if (typeof request.query !== "string") {
		return badRequest([new GraphQLError("query must be a string")]);
	}
	if (request.variables != null && typeof request.variables !== "object") {
		return badRequest([new GraphQLError("variables must be an object")]);
	}
	if (request.operationName != null && typeof request.operationName !== "string") {
		return badRequest([new GraphQLError("operationName must be a string")]);
	}
	let document;
	try {
		document = parse(request.query);
	} catch (error) {
		if (error instanceof GraphQLError) {
			return badRequest([error]);
		}
		throw error;
	}
	const validationErrors = validate(schema, document);
	if (validationErrors.length > 0) {
		return badRequest(validationErrors);
	}
	const result = await execute({
		schema,
		document,
		rootValue: {},
		contextValue: context,
		variableValues: request.variables as Record<string, unknown> | null | undefined,
		operationName: (request.operationName as string | null | undefined) || null,
		fieldResolver
	});
	return {
		status: 200,
		body: result.errors ? { ...result, errors: result.errors.map(maskError) } : result
	};
};
