import type { LiveConnection, LiveState } from "@colibri-social/sdk/live";
import { type Accessor, createSignal } from "solid-js";

export type ReactiveLive<T extends LiveConnection> = Omit<
	T,
	keyof LiveState
> & {
	[K in keyof LiveState]: Accessor<LiveState[K]>;
};

const LIVE_STATE_KEYS = [
	"status",
	"epoch",
	"retryAt",
	"granted",
	"denied",
	"host",
	"writeMode",
	"drain",
	"rateLimits",
] as const satisfies readonly (keyof LiveState)[];

const tracked = <T>(read: () => T, observe: (bump: () => void) => void) => {
	const [version, setVersion] = createSignal(0);

	observe(() => setVersion((value) => value + 1));

	return () => {
		version();

		return read();
	};
};

export const reactiveLive = <T extends LiveConnection>(
	live: T,
): ReactiveLive<T> => {
	const accessors = Object.fromEntries(
		LIVE_STATE_KEYS.map((key) => [
			key,
			tracked(
				() => live[key](),
				(bump) => live.on(key, bump),
			),
		]),
	);

	return { ...live, ...accessors } as ReactiveLive<T>;
};
