const segment = encodeURIComponent;

export const entityPath = (entity: string): string => `/${segment(entity)}`;

export const projectPath = (entity: string, project: string): string =>
	`${entityPath(entity)}/${segment(project)}`;

export const runPath = (entity: string, project: string, run: string): string =>
	`${projectPath(entity, project)}/runs/${segment(run)}`;

export const comparePath = (entity: string, project: string, runs: string[]): string => {
	const query = new URLSearchParams(runs.map((run) => ["run", run])).toString();
	return `${projectPath(entity, project)}/compare${query ? `?${query}` : ""}`;
};

export const chartDataPath = (entity: string, project: string): string =>
	`${projectPath(entity, project)}/chart-data`;

export const artifactsPath = (entity: string, project: string): string =>
	`${projectPath(entity, project)}/artifacts`;

export const artifactPath = (entity: string, project: string, type: string, name: string): string =>
	`${artifactsPath(entity, project)}/${segment(type)}/${segment(name)}`;

export const artifactVersionPath = (
	entity: string,
	project: string,
	type: string,
	name: string,
	version: string
): string => `${artifactPath(entity, project, type, name)}/${segment(version)}`;

export const artifactFilePath = (versionPath: string, file: string): string =>
	`${versionPath}/files/${file.split("/").map(segment).join("/")}`;
