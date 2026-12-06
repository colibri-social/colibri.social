import type { ColibriError } from "@colibri-social/lib";
import { classifyThrown, createLogger } from "@colibri-social/lib";
import { batch, createRoot, createSignal, untrack } from "solid-js";
import { keepUnchanged } from "../merge";
import type { LoadOptions, MutableLoad } from "./types";

const log = createLogger("store");

export const createLoad = <T>(
	fetch: () => Promise<T>,
	method: string,
	seed?: T,
	options: LoadOptions = {},
): MutableLoad<T> => {
	const [value, setValue] = createSignal<T | undefined>(seed);
	const [loading, setLoading] = createSignal(seed === undefined);
	const [error, setError] = createSignal<ColibriError>();
	let attempt = 0;
	let running: Promise<void> | undefined;
	let inFlight = false;
	let stale = false;
	let journal: ((current: T) => T)[] = [];

	const replayed = (result: T) => {
		const changes = journal;

		journal = [];

		return changes.reduce((current, change) => change(current), result);
	};

	const run = (quiet = false): Promise<void> => {
		const current = ++attempt;

		inFlight = true;
		stale = false;
		journal = [];

		if (!quiet) {
			batch(() => {
				setLoading(true);
				setError(undefined);
			});
		}

		let request: Promise<T>;

		try {
			request = fetch();
		} catch (thrown) {
			request = Promise.reject(thrown);
		}

		const settled = request.then(
			(result) => {
				if (current !== attempt) return;

				inFlight = false;

				const next = replayed(result);

				batch(() => {
					setValue((previous) =>
						quiet && previous !== undefined
							? keepUnchanged(previous, next)
							: next,
					);

					setLoading(false);
				});

				if (stale) void run(true);
			},
			(thrown: unknown) => {
				if (current !== attempt) return;

				inFlight = false;
				journal = [];

				const failure = classifyThrown(thrown, { method });

				log.warn("load failed", { method, code: failure.code });

				if (quiet && untrack(value) !== undefined) return;

				batch(() => {
					setError(failure);
					setLoading(false);
				});
			},
		);

		running = settled;

		return settled;
	};

	void run(seed !== undefined);

	const update = (change: (current: T) => T) => {
		if (options.replay && inFlight) journal.push(change);

		setValue((current) => (current === undefined ? current : change(current)));
	};

	const retry = (): Promise<void> => {
		return untrack(loading) ? (running ?? Promise.resolve()) : run();
	};

	const refresh = () => {
		if (inFlight) {
			stale = true;

			return running ?? Promise.resolve();
		}

		return untrack(value) === undefined ? Promise.resolve() : run(true);
	};

	return { value, loading, error, retry, update, refresh };
};

export const createLazyLoad = <T>(
	fetch: () => Promise<T>,
	method: string,
	seed?: T,
	options: LoadOptions = {},
): MutableLoad<T> & { start: () => void } => {
	let inner: MutableLoad<T> | undefined;
	let pendingSeed = seed;
	const [started, setStarted] = createSignal(false);

	const ensure = () => {
		if (!inner) {
			inner = createRoot(() => createLoad(fetch, method, pendingSeed, options));
			setStarted(true);
		}

		return inner;
	};

	return {
		value: () => ensure().value(),
		loading: () => ensure().loading(),
		error: () => ensure().error(),
		retry: () => ensure().retry() ?? Promise.resolve(),
		update: (change) => {
			if (inner) inner.update(change);
			else if (pendingSeed !== undefined) pendingSeed = change(pendingSeed);
		},
		refresh: () => inner?.refresh() ?? Promise.resolve(),
		peek: () => (started() ? inner?.value() : undefined),
		start: () => {
			ensure();
		},
	};
};
