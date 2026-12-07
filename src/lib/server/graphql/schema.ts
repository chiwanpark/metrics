export const typeDefs = `
	scalar JSONString
	scalar DateTime

	type Query {
		viewer: User
		serverInfo: ServerInfo
		entity(name: String): Entity
		project(name: String, entityName: String): Project
		model(name: String, entityName: String): Project
	}

	type Mutation {
		upsertBucket(input: UpsertBucketInput!): UpsertBucketPayload
		createRunFiles(input: CreateRunFilesInput!): CreateRunFilesPayload
		rewindRun(input: RewindRunInput!): RewindRunPayload
		deleteRun(input: DeleteRunInput!): DeleteRunPayload
		deleteModel(input: DeleteModelInput!): DeleteModelPayload
	}

	type User {
		id: ID!
		name: String
		username: String
		email: String
		entity: String
		admin: Boolean
		flags: JSONString
		teams: EntityConnection
	}

	type EntityConnection {
		edges: [EntityEdge!]!
	}

	type EntityEdge {
		node: Entity
	}

	type Entity {
		id: ID!
		name: String!
		organization: Organization
	}

	type Organization {
		id: ID!
		name: String!
		coreWeaveOrganizationId: String
	}

	type ServerInfo {
		features: [ServerFeature!]!
	}

	type ServerFeature {
		name: String!
		isEnabled: Boolean!
	}

	type Project {
		id: ID!
		name: String!
		entityName: String!
		entity: Entity!
		createdAt: DateTime
		run(name: String!): Run
		bucket(name: String!, missingOk: Boolean): Run
	}

	type Run {
		id: ID!
		name: String!
		displayName: String
		description: String
		notes: String
		state: String
		config: JSONString
		summaryMetrics: JSONString
		wandbConfig(keys: [String!]): JSONString
		tags: [String!]!
		group: String
		jobType: String
		host: String
		commit: String
		sweepName: String
		stopped: Boolean
		project: Project
		user: User
		historyLineCount: Int
		eventsLineCount: Int
		logLineCount: Int
		logLines(
			after: String
			before: String
			first: Int
			last: Int
			useImprovedPagination: Boolean
		): LogLineConnection
		historyTail: String
		eventsTail: String
		createdAt: DateTime
		updatedAt: DateTime
		heartbeatAt: DateTime
	}

	type LogLineConnection {
		edges: [LogLineEdge!]!
		pageInfo: PageInfo!
	}

	type LogLineEdge {
		node: LogLine!
		cursor: String!
	}

	type LogLine {
		id: ID!
		number: Int
		line: String
		level: String
		label: String
		timestamp: String
	}

	type PageInfo {
		startCursor: String
		endCursor: String
		hasNextPage: Boolean!
		hasPreviousPage: Boolean!
	}

	input UpsertBucketInput {
		id: String
		name: String
		groupName: String
		modelName: String
		entityName: String
		description: String
		displayName: String
		notes: String
		commit: String
		config: JSONString
		host: String
		debug: Boolean
		jobProgram: String
		jobRepo: String
		jobType: String
		state: String
		sweep: String
		tags: [String!]
		summaryMetrics: JSONString
		clientMutationId: String
	}

	type UpsertBucketPayload {
		bucket: Run
		inserted: Boolean
		clientMutationId: String
	}

	input CreateRunFilesInput {
		entityName: String!
		projectName: String!
		runName: String!
		files: [String!]!
		clientMutationId: String
	}

	type CreateRunFilesPayload {
		runID: ID!
		uploadHeaders: [String!]!
		files: [RunFileUpload!]!
		clientMutationId: String
	}

	type RunFileUpload {
		name: String!
		uploadUrl: String
	}

	input RewindRunInput {
		runName: String!
		entityName: String
		projectName: String
		metricName: String!
		metricValue: Float!
		clientMutationId: String
	}

	type RewindRunPayload {
		rewoundRun: Run
		clientMutationId: String
	}

	input DeleteRunInput {
		id: ID!
		deleteArtifacts: Boolean
		clientMutationId: String
	}

	type DeleteRunPayload {
		clientMutationId: String
	}

	input DeleteModelInput {
		id: ID!
		clientMutationId: String
	}

	type DeleteModelPayload {
		success: Boolean
		clientMutationId: String
	}
`;
