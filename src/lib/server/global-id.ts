export const toGlobalId = (type: string, id: number): string => btoa(`${type}:${id}`);

export const fromGlobalId = (type: string, globalId: string): number | null => {
	let decoded: string;
	try {
		decoded = atob(globalId);
	} catch {
		return null;
	}
	const prefix = `${type}:`;
	if (!decoded.startsWith(prefix)) {
		return null;
	}
	const id = Number(decoded.slice(prefix.length));
	return Number.isSafeInteger(id) ? id : null;
};
