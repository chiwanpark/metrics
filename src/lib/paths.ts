const segment = encodeURIComponent;

export const entityPath = (entity: string): string => `/${segment(entity)}`;

export const projectPath = (entity: string, project: string): string =>
	`${entityPath(entity)}/${segment(project)}`;

export const runPath = (entity: string, project: string, run: string): string =>
	`${projectPath(entity, project)}/runs/${segment(run)}`;
