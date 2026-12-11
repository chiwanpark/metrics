export const typeDefs = `
	scalar JSONString
	scalar DateTime
	scalar Int64

	type Query {
		viewer: User
		serverInfo: ServerInfo
		entity(name: String): Entity
		project(name: String, entityName: String): Project
		model(name: String, entityName: String): Project
		artifact(id: ID!): Artifact
		artifactCollection(id: ID!): ArtifactCollection
		clientIDMapping(clientID: ID!): ClientIDMapping
	}

	type Mutation {
		upsertBucket(input: UpsertBucketInput!): UpsertBucketPayload
		createRunFiles(input: CreateRunFilesInput!): CreateRunFilesPayload
		rewindRun(input: RewindRunInput!): RewindRunPayload
		deleteRun(input: DeleteRunInput!): DeleteRunPayload
		deleteModel(input: DeleteModelInput!): DeleteModelPayload
		createArtifact(input: CreateArtifactInput!): CreateArtifactPayload
		createArtifactManifest(input: CreateArtifactManifestInput!): CreateArtifactManifestPayload
		updateArtifactManifest(input: UpdateArtifactManifestInput!): UpdateArtifactManifestPayload
		createArtifactFiles(input: CreateArtifactFilesInput!): CreateArtifactFilesPayload
		completeMultipartUploadArtifact(
			input: CompleteMultipartUploadArtifactInput!
		): CompleteMultipartUploadArtifactPayload
		commitArtifact(input: CommitArtifactInput!): CommitArtifactPayload
		useArtifact(input: UseArtifactInput!): UseArtifactPayload
		updateArtifact(input: UpdateArtifactInput!): UpdateArtifactPayload
		addAliases(input: AddAliasesInput!): AddAliasesPayload
		deleteAliases(input: DeleteAliasesInput!): DeleteAliasesPayload
		deleteArtifact(input: DeleteArtifactInput!): DeleteArtifactPayload
		updateArtifactSequence(input: UpdateArtifactSequenceInput!): UpdateArtifactSequencePayload
		deleteArtifactSequence(input: DeleteArtifactSequenceInput!): DeleteArtifactSequencePayload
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
		xxhashDigestsEnabled: Boolean!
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
		internalId: ID!
		name: String!
		entityName: String!
		entity: Entity!
		createdAt: DateTime
		run(name: String!): Run
		bucket(name: String!, missingOk: Boolean): Run
		artifact(name: String!): Artifact
		artifactType(name: String!): ArtifactType
		artifactTypes(after: String, first: Int, before: String, last: Int): ArtifactTypeConnection!
		artifactCollection(name: String!): ArtifactCollection
		artifactSequence(name: String!): ArtifactSequence
		artifactCollections(
			after: String
			first: Int
			before: String
			last: Int
			filters: JSONString
			order: String
			collectionTypes: [ArtifactCollectionType!]
		): ArtifactCollectionConnection!
		artifactCollectionMembership(name: String!): ArtifactCollectionMembership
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
		projectId: Int!
		readOnly: Boolean
		systemMetrics: JSONString
		historyKeys: JSONString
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
		outputArtifacts(after: String, first: Int, before: String, last: Int): ArtifactConnection!
		inputArtifacts(after: String, first: Int, before: String, last: Int): ArtifactConnection!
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

	enum ArtifactState {
		PENDING
		COMMITTED
		DELETED
	}

	enum ArtifactDigestAlgorithm {
		MANIFEST_MD5
		MANIFEST_XXH128
	}

	enum ArtifactManifestType {
		FULL
		INCREMENTAL
		PATCH
	}

	enum ArtifactStorageLayout {
		V1
		V2
	}

	enum ArtifactCollectionType {
		SEQUENCE
		PORTFOLIO
	}

	enum ArtifactCollectionState {
		READY
		DELETED
	}

	enum CompleteMultipartAction {
		Complete
	}

	union ArtifactCreator = Run | User

	type ClientIDMapping {
		serverID: ID!
	}

	type Tag {
		id: ID!
		name: String!
		tagCategoryName: String
		attributes: JSONString
	}

	type TagConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [TagEdge!]!
	}

	type TagEdge {
		node: Tag!
		cursor: String!
	}

	type ArtifactType {
		id: ID!
		name: String!
		description: String
		createdAt: DateTime!
		project: Project
		artifact(name: String!): Artifact
		artifactCollection(name: String!): ArtifactCollection
		artifactSequence(name: String!): ArtifactSequence
		artifactCollections(
			after: String
			first: Int
			before: String
			last: Int
			filters: JSONString
			order: String
			collectionTypes: [ArtifactCollectionType!]
		): ArtifactCollectionConnection!
		artifactSequences(
			after: String
			first: Int
			before: String
			last: Int
			filters: JSONString
			order: String
		): ArtifactCollectionConnection!
	}

	type ArtifactTypeConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [ArtifactTypeEdge!]!
	}

	type ArtifactTypeEdge {
		node: ArtifactType
		cursor: String!
	}

	interface ArtifactCollection {
		id: ID!
		name: String!
		state: ArtifactCollectionState!
		description: String
		createdAt: DateTime!
		updatedAt: DateTime
		project: Project
		defaultArtifactType: ArtifactType!
		tags(after: String, first: Int): TagConnection!
		aliases(after: String, first: Int, before: String, last: Int): ArtifactAliasConnection!
		artifactMembership(aliasName: String!): ArtifactCollectionMembership
		artifacts(
			after: String
			first: Int
			before: String
			last: Int
			order: String
			filters: JSONString
		): VersionedArtifactConnection!
	}

	type ArtifactSequence implements ArtifactCollection {
		id: ID!
		name: String!
		state: ArtifactCollectionState!
		description: String
		createdAt: DateTime!
		updatedAt: DateTime
		project: Project
		defaultArtifactType: ArtifactType!
		tags(after: String, first: Int): TagConnection!
		aliases(after: String, first: Int, before: String, last: Int): ArtifactAliasConnection!
		artifactMembership(aliasName: String!): ArtifactCollectionMembership
		artifacts(
			after: String
			first: Int
			before: String
			last: Int
			order: String
			filters: JSONString
		): VersionedArtifactConnection!
		latestArtifact: Artifact
		digestAlgorithm: ArtifactDigestAlgorithm!
	}

	type ArtifactCollectionConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [ArtifactCollectionEdge!]!
	}

	type ArtifactCollectionEdge {
		node: ArtifactCollection
		cursor: String!
	}

	type ArtifactAlias {
		id: ID!
		alias: String!
		artifactCollectionName: String!
		artifactCollection: ArtifactCollection
		artifact: Artifact
	}

	type ArtifactAliasConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [ArtifactAliasEdge!]!
	}

	type ArtifactAliasEdge {
		node: ArtifactAlias
		cursor: String!
	}

	type ArtifactCollectionMembership {
		id: ID!
		versionIndex: Int
		createdAt: DateTime!
		aliases: [ArtifactAlias!]!
		aliasesConnection(after: String, first: Int): ArtifactAliasConnection!
		artifactCollection: ArtifactCollection
		artifact: Artifact
		files(names: [String!], after: String, first: Int): FileConnection!
	}

	type ArtifactCollectionMembershipConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [ArtifactCollectionMembershipEdge!]!
	}

	type ArtifactCollectionMembershipEdge {
		node: ArtifactCollectionMembership
		cursor: String!
	}

	type Artifact {
		id: ID!
		artifactSequence: ArtifactSequence!
		versionIndex: Int
		artifactType: ArtifactType!
		description: String
		metadata: JSONString
		labels: JSONString
		ttlDurationSeconds: Int64!
		ttlIsInherited: Boolean!
		tags: [Tag!]!
		historyStep: Int64
		state: ArtifactState!
		size: Int64!
		digest: String!
		digestAlgorithm: ArtifactDigestAlgorithm!
		commitHash: String
		fileCount: Int64!
		createdAt: DateTime!
		updatedAt: DateTime
		aliases: [ArtifactAlias!]!
		currentManifest: ArtifactManifest
		files(names: [String!], after: String, first: Int): FileConnection!
		artifactMemberships(after: String, first: Int): ArtifactCollectionMembershipConnection!
		usedBy(after: String, first: Int): RunConnection!
		createdBy: ArtifactCreator
	}

	type ArtifactConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [ArtifactEdge!]!
	}

	type ArtifactEdge {
		node: Artifact
		cursor: String!
	}

	type VersionedArtifactConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [VersionedArtifactEdge!]!
	}

	type VersionedArtifactEdge {
		node: Artifact!
		version: String!
		cursor: String!
	}

	type RunConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [RunEdge!]!
	}

	type RunEdge {
		node: Run!
		cursor: String!
	}

	type ArtifactManifest {
		id: ID!
		type: ArtifactManifestType!
		createdAt: DateTime!
		digest: String!
		artifact: Artifact!
		file: File!
	}

	type File {
		id: ID!
		name: String!
		displayName: String!
		url(upload: Boolean): String
		directUrl: String!
		sizeBytes: Int64!
		storagePath: String
		mimetype: String
		updatedAt: DateTime
		digest: String
		md5: String
		uploadUrl: String
		uploadHeaders: [String!]!
		uploadMultipartUrls: UploadMultipartUrls
		artifact: Artifact
	}

	type FileConnection {
		totalCount: Int!
		pageInfo: PageInfo!
		edges: [FileEdge!]!
	}

	type FileEdge {
		node: File
		cursor: String!
	}

	type UploadMultipartUrls {
		uploadID: String!
		uploadUrlParts: [UploadUrlPart!]!
	}

	type UploadUrlPart {
		partNumber: Int64!
		uploadUrl: String!
	}

	input ArtifactAliasInput {
		alias: String!
		artifactCollectionName: String!
	}

	input ArtifactCollectionAliasInput {
		alias: String!
		artifactCollectionName: String!
		entityName: String!
		projectName: String!
	}

	input TagInput {
		tagName: String!
		tagCategoryName: String
		attributes: JSONString
	}

	input CreateArtifactInput {
		entityName: String!
		projectName: String!
		artifactTypeName: String!
		artifactCollectionName: String!
		artifactCollectionNames: [String!]
		runName: String
		digest: String!
		digestAlgorithm: ArtifactDigestAlgorithm
		description: String
		labels: JSONString
		aliases: [ArtifactAliasInput!]
		tags: [TagInput!]
		metadata: JSONString
		ttlDurationSeconds: Int64
		historyStep: Int64
		enableDigestDeduplication: Boolean
		distributedID: String
		clientID: ID
		sequenceClientID: ID
		storageRegion: String
		clientMutationId: String
	}

	type CreateArtifactPayload {
		artifact: Artifact!
		clientMutationId: String
	}

	input CreateArtifactManifestInput {
		artifactID: ID!
		baseArtifactID: ID
		name: String!
		digest: String!
		entityName: String!
		projectName: String!
		runName: String
		type: ArtifactManifestType
		includeUpload: Boolean
		clientMutationId: String
	}

	type CreateArtifactManifestPayload {
		artifactManifest: ArtifactManifest!
		clientMutationId: String
	}

	input UpdateArtifactManifestInput {
		artifactManifestID: ID!
		digest: String
		baseArtifactID: ID
		clientMutationId: String
	}

	type UpdateArtifactManifestPayload {
		artifactManifest: ArtifactManifest!
		clientMutationId: String
	}

	input UploadPartsInput {
		partNumber: Int64!
		hexMD5: String!
	}

	input CreateArtifactFileSpecInput {
		artifactID: ID!
		name: String!
		md5: String!
		digest: String
		mimetype: String
		artifactManifestID: ID
		uploadPartsInput: [UploadPartsInput!]
	}

	input CreateArtifactFilesInput {
		artifactFiles: [CreateArtifactFileSpecInput!]!
		storageLayout: ArtifactStorageLayout!
		digestAlgorithm: ArtifactDigestAlgorithm
		cloudRegionID: String
		clientMutationId: String
	}

	type CreateArtifactFilesPayload {
		files: FileConnection!
		clientMutationId: String
	}

	input CompleteMultipartUploadArtifactInput {
		completeMultipartAction: CompleteMultipartAction!
		completedParts: [UploadPartsInput!]!
		artifactID: ID!
		storagePath: String!
		uploadID: String!
		clientMutationId: String
	}

	type CompleteMultipartUploadArtifactPayload {
		digest: String
		clientMutationId: String
	}

	input CommitArtifactInput {
		artifactID: ID!
		clientMutationId: String
	}

	type CommitArtifactPayload {
		artifact: Artifact!
		clientMutationId: String
	}

	input UseArtifactInput {
		entityName: String!
		projectName: String!
		runName: String!
		artifactID: ID!
		usedAs: String
		artifactEntityName: String
		artifactProjectName: String
		clientMutationId: String
	}

	type UseArtifactPayload {
		artifact: Artifact!
		clientMutationId: String
	}

	input UpdateArtifactInput {
		artifactID: ID!
		description: String
		metadata: JSONString
		labels: JSONString
		aliases: [ArtifactAliasInput!]
		tagsToAdd: [TagInput!]
		tagsToDelete: [TagInput!]
		ttlDurationSeconds: Int64
		clientMutationId: String
	}

	type UpdateArtifactPayload {
		artifact: Artifact!
		artifactMembership: ArtifactCollectionMembership
		clientMutationId: String
	}

	input AddAliasesInput {
		artifactID: ID!
		aliases: [ArtifactCollectionAliasInput!]!
		clientMutationId: String
	}

	type AddAliasesPayload {
		success: Boolean!
		clientMutationId: String
	}

	input DeleteAliasesInput {
		artifactID: ID!
		aliases: [ArtifactCollectionAliasInput!]!
		clientMutationId: String
	}

	type DeleteAliasesPayload {
		success: Boolean!
		clientMutationId: String
	}

	input DeleteArtifactInput {
		artifactID: ID!
		deleteAliases: Boolean
		clientMutationId: String
	}

	type DeleteArtifactPayload {
		artifact: Artifact!
		clientMutationId: String
	}

	input UpdateArtifactSequenceInput {
		artifactSequenceID: ID!
		name: String
		description: String
		clientMutationId: String
	}

	type UpdateArtifactSequencePayload {
		artifactCollection: ArtifactCollection
		clientMutationId: String
	}

	input DeleteArtifactSequenceInput {
		artifactSequenceID: ID!
		clientMutationId: String
	}

	type DeleteArtifactSequencePayload {
		artifactCollection: ArtifactCollection
		clientMutationId: String
	}
`;
