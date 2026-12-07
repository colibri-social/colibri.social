type Listener<T> = (value: T) => void;

export type StateStore<S> = {
	get: <K extends keyof S>(key: K) => S[K];
	set: <K extends keyof S>(key: K, value: S[K]) => void;
	on: <K extends keyof S>(key: K, listener: Listener<S[K]>) => () => void;
};

export const createStateStore = <S extends object>(
	initial: S,
): StateStore<S> => {
	const values = { ...initial };
	const listeners = new Map<keyof S, Set<Listener<never>>>();

	return {
		get: (key) => {
			return values[key];
		},
		set: (key, value) => {
			if (Object.is(values[key], value)) return;

			values[key] = value;

			for (const listener of [...(listeners.get(key) ?? [])]) {
				(listener as Listener<typeof value>)(value);
			}
		},
		on: (key, listener) => {
			const set = listeners.get(key) ?? new Set();

			set.add(listener as Listener<never>);
			listeners.set(key, set);

			return () => {
				set.delete(listener as Listener<never>);
			};
		},
	};
};
