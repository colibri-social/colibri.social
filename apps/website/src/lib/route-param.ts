export const decodeParam = (value: string) => {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
};
