import {
	classifyThrown,
	createLogger,
	createSnapshotScheduler,
	realSnapshotClock,
	type SnapshotClock,
	type SnapshotScheduler,
} from "@colibri-social/lib";

const log = createLogger("remote/read-cursors");

export const READ_CURSOR_DEBOUNCE_MS = 1_000;
const READ_CURSOR_MAX_INTERVAL_MS = 5_000;
export const READ_CURSOR_RETRY_BASE_MS = 2_000;
export const READ_CURSOR_RETRY_MAX_MS = 60_000;

export type ChannelCursor = { channel: string; cursor: string };

export type ReadCursorIo = {
	hydrate: (community: string) => Promise<readonly ChannelCursor[]>;
	persist: (community: string, cursors: ChannelCursor[]) => Promise<void>;
	push: (community: string, cursors: ChannelCursor[]) => Promise<void>;
};

type CommunityState = {
	cursors: Map<string, string>;
	hydrated?: Promise<void>;
};

export const createReadCursorWriter = <H = ReturnType<typeof setTimeout>>(
	io: ReadCursorIo,
	options: {
		clock?: SnapshotClock<H>;
		debounceMs?: number;
		maxIntervalMs?: number;
		retryBaseMs?: number;
	} = {},
) => {
	const clock = (options.clock ??
		realSnapshotClock) as unknown as SnapshotClock<H>;

	const state = new Map<string, CommunityState>();
	const schedulers = new Map<string, SnapshotScheduler<string>>();
	const chains = new Map<string, Promise<void>>();
	const persists = new Map<string, Promise<void>>();
	const failures = new Map<string, number>();
	const retries = new Map<string, H>();
	const retryBaseMs = options.retryBaseMs ?? READ_CURSOR_RETRY_BASE_MS;

	const entryFor = (community: string) => {
		let entry = state.get(community);

		if (!entry) {
			entry = { cursors: new Map() };
			state.set(community, entry);
		}

		return entry;
	};

	const bump = (community: string, channel: string, cursor: string) => {
		const entry = entryFor(community);
		const current = entry.cursors.get(channel);

		if (current !== undefined && current >= cursor) return false;

		entry.cursors.set(channel, cursor);

		return true;
	};

	const hydrate = (community: string) => {
		const entry = entryFor(community);

		entry.hydrated ??= io.hydrate(community).then(
			(cursors) => {
				for (const { channel, cursor } of cursors) {
					bump(community, channel, cursor);
				}
			},
			(error: unknown) => {
				entry.hydrated = undefined;

				throw error;
			},
		);

		return entry.hydrated;
	};

	const track = (
		queues: Map<string, Promise<void>>,
		community: string,
		work: () => Promise<void>,
	) => {
		const chain = (queues.get(community) ?? Promise.resolve()).then(work);

		queues.set(community, chain);

		void chain.finally(() => {
			if (queues.get(community) === chain) queues.delete(community);
		});

		return chain;
	};

	const persistLater = (community: string, cursors: ChannelCursor[]) => {
		return track(persists, community, async () => {
			try {
				await io.persist(community, cursors);
			} catch (error) {
				log.warn("could not store read positions on the account", {
					code: classifyThrown(error, { method: "space.putRecord" }).code,
				});
			}
		});
	};

	const retryLater = (community: string) => {
		const attempt = (failures.get(community) ?? 0) + 1;

		const delay = Math.min(
			retryBaseMs * 2 ** (attempt - 1),
			READ_CURSOR_RETRY_MAX_MS,
		);

		failures.set(community, attempt);

		const pending = retries.get(community);

		if (pending !== undefined) clock.clearTimer(pending);

		retries.set(
			community,
			clock.setTimer(() => {
				retries.delete(community);
				void write(community);
			}, delay),
		);
	};

	const write = (community: string): Promise<void> => {
		const pending = retries.get(community);

		if (pending !== undefined) {
			clock.clearTimer(pending);
			retries.delete(community);
		}

		return track(chains, community, async () => {
			try {
				await hydrate(community);

				const cursors = [...entryFor(community).cursors].map(
					([channel, cursor]) => ({ channel, cursor }),
				);

				if (cursors.length === 0) return;

				void persistLater(community, cursors);

				await io.push(community, cursors);
				failures.delete(community);
			} catch (error) {
				log.warn("could not save read positions", {
					code: classifyThrown(error, { method: "channel.putReadCursors" })
						.code,
				});

				retryLater(community);
			}
		});
	};

	const schedulerFor = (community: string) => {
		let scheduler = schedulers.get(community);

		if (!scheduler) {
			scheduler = createSnapshotScheduler<string, H>({
				maxIntervalMs: options.maxIntervalMs ?? READ_CURSOR_MAX_INTERVAL_MS,
				debounceMs: options.debounceMs ?? READ_CURSOR_DEBOUNCE_MS,
				clock,
				write: (target) => void write(target),
			});

			schedulers.set(community, scheduler);
		}

		return scheduler;
	};

	return {
		record: (community: string, channel: string, cursor: string) => {
			if (!bump(community, channel, cursor)) return false;

			schedulerFor(community).schedule(community);

			return true;
		},
		adopt: (community: string, cursors: readonly ChannelCursor[]) => {
			for (const { channel, cursor } of cursors) {
				bump(community, channel, cursor);
			}
		},
		recall: (community: string, channel: string) =>
			state.get(community)?.cursors.get(channel),
		flush: async () => {
			for (const scheduler of schedulers.values()) scheduler.flush();

			await Promise.all([...chains.values()]);
		},
	};
};
