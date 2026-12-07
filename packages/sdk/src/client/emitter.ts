import { classifyThrown, createLogger } from "@colibri-social/lib";

type Handler<T> = (value: T) => unknown;

const log = createLogger("client");

export const logUnhandled = (error: unknown) => {
	log.error("an event handler threw", {
		code: classifyThrown(error).code,
		stack: error instanceof Error ? error.stack : String(error),
	});
};

export class Emitter<Events extends Record<string, unknown>> {
	private handlers = new Map<keyof Events, Set<Handler<never>>>();
	private onError: (error: unknown) => void;

	constructor(onError: (error: unknown) => void) {
		this.onError = onError;
	}

	on = <K extends keyof Events>(
		event: K,
		handler: Handler<Events[K]>,
	): (() => void) => {
		const set = this.handlers.get(event) ?? new Set();

		set.add(handler as Handler<never>);
		this.handlers.set(event, set);

		return () => {
			set.delete(handler as Handler<never>);
		};
	};

	has = (event: keyof Events): boolean => {
		return (this.handlers.get(event)?.size ?? 0) > 0;
	};

	emit = <K extends keyof Events>(event: K, value: Events[K]) => {
		const fail = event === "error" ? logUnhandled : this.onError;

		for (const handler of this.handlers.get(event) ?? []) {
			try {
				const result = (handler as Handler<Events[K]>)(value);

				if (result instanceof Promise) result.catch(fail);
			} catch (error) {
				fail(error);
			}
		}
	};
}
