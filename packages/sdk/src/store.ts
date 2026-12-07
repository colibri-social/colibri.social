export type KeyValueStore = {
	get: (key: string) => string | undefined;
	set: (key: string, value: string) => void;
	delete: (key: string) => void;
};

export class MemoryStore implements KeyValueStore {
	private values = new Map<string, string>();

	get = (key: string): string | undefined => {
		return this.values.get(key);
	};

	set = (key: string, value: string) => {
		this.values.set(key, value);
	};

	delete = (key: string) => {
		this.values.delete(key);
	};
}
