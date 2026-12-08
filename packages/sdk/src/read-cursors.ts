import {
	classifyThrown,
	createLogger,
	createSnapshotScheduler,
	realSnapshotClock,
	type SnapshotClock,
	type SnapshotScheduler,
} from "@colibri-social/lib";

/**
 * How long the writer waits after the last read before saving.
 */
export const READ_CURSOR_DEBOUNCE_MS = 1_000;
/**
 * The first retry delay after a failed save. It doubles up to a minute.
 */
export const READ_CURSOR_RETRY_BASE_MS = 2_000;

const READ_CURSOR_MAX_INTERVAL_MS = 5_000;
const READ_CURSOR_RETRY_MAX_MS = 60_000;

/**
 * How far an account has read in a channel, as a message record key.
 */
export type ChannelCursor = { channel: string; cursor: string };

/**
 * Where read positions go. `hydrate` loads the stored positions of a
 * Space, `persist` stores them on the account, and `push` sends them to
 * the AppView.
 */
export type ReadCursorIo = {
	hydrate: (community: string) => Promise<readonly ChannelCursor[]>;
	persist: (community: string, cursors: ChannelCursor[]) => Promise<void>;
	push: (community: string, cursors: ChannelCursor[]) => Promise<void>;
};

/**
 * Timing options for `ReadCursorWriter`. `maxIntervalMs` caps how long
 * saves wait while reads keep coming. Defaults to 5 seconds.
 */
export type ReadCursorWriterOptions<H> = {
	clock?: SnapshotClock<H>;
	debounceMs?: number;
	maxIntervalMs?: number;
	retryBaseMs?: number;
};

type CommunityState = {
	cursors: Map<string, string>;
	hydrated?: Promise<void>;
};

const log = createLogger("remote/read-cursors");

/**
 * Batches read positions per Space and saves them in the background. A
 * position only moves forward. Failed saves retry with backoff.
 */
export class ReadCursorWriter<H = ReturnType<typeof setTimeout>> {
	private io: ReadCursorIo;
	private clock: SnapshotClock<H>;
	private debounceMs: number;
	private maxIntervalMs: number;
	private retryBaseMs: number;
	private state = new Map<string, CommunityState>();
	private schedulers = new Map<string, SnapshotScheduler<string>>();
	private chains = new Map<string, Promise<void>>();
	private persists = new Map<string, Promise<void>>();
	private failures = new Map<string, number>();
	private retries = new Map<string, H>();

	constructor(io: ReadCursorIo, options: ReadCursorWriterOptions<H> = {}) {
		this.io = io;

		this.clock = (options.clock ??
			realSnapshotClock) as unknown as SnapshotClock<H>;

		this.debounceMs = options.debounceMs ?? READ_CURSOR_DEBOUNCE_MS;
		this.maxIntervalMs = options.maxIntervalMs ?? READ_CURSOR_MAX_INTERVAL_MS;
		this.retryBaseMs = options.retryBaseMs ?? READ_CURSOR_RETRY_BASE_MS;
	}

	/**
	 * Records a read position and schedules a save. Returns `false` when the
	 * position isn't newer than the known one.
	 */
	record = (community: string, channel: string, cursor: string): boolean => {
		if (!this.bump(community, channel, cursor)) return false;

		this.schedulerFor(community).schedule(community);

		return true;
	};

	/**
	 * Takes in positions from elsewhere, such as another device, without
	 * saving them.
	 */
	adopt = (community: string, cursors: readonly ChannelCursor[]) => {
		for (const { channel, cursor } of cursors) {
			this.bump(community, channel, cursor);
		}
	};

	/**
	 * Returns the known read position of a channel.
	 */
	recall = (community: string, channel: string): string | undefined => {
		return this.state.get(community)?.cursors.get(channel);
	};

	/**
	 * Saves every pending position now and waits for the saves to finish.
	 */
	flush = async (): Promise<void> => {
		for (const scheduler of this.schedulers.values()) scheduler.flush();

		await Promise.all([...this.chains.values()]);
	};

	private entryFor = (community: string): CommunityState => {
		let entry = this.state.get(community);

		if (!entry) {
			entry = { cursors: new Map() };
			this.state.set(community, entry);
		}

		return entry;
	};

	private bump = (community: string, channel: string, cursor: string) => {
		const entry = this.entryFor(community);
		const current = entry.cursors.get(channel);

		if (current !== undefined && current >= cursor) return false;

		entry.cursors.set(channel, cursor);

		return true;
	};

	private hydrate = (community: string): Promise<void> => {
		const entry = this.entryFor(community);

		entry.hydrated ??= this.io.hydrate(community).then(
			(cursors) => {
				for (const { channel, cursor } of cursors) {
					this.bump(community, channel, cursor);
				}
			},
			(error: unknown) => {
				entry.hydrated = undefined;

				throw error;
			},
		);

		return entry.hydrated;
	};

	private track = (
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

	private persistLater = (community: string, cursors: ChannelCursor[]) => {
		return this.track(this.persists, community, async () => {
			try {
				await this.io.persist(community, cursors);
			} catch (error) {
				log.warn("could not store read positions on the account", {
					code: classifyThrown(error, { method: "space.putRecord" }).code,
				});
			}
		});
	};

	private retryLater = (community: string) => {
		const attempt = (this.failures.get(community) ?? 0) + 1;

		const delay = Math.min(
			this.retryBaseMs * 2 ** (attempt - 1),
			READ_CURSOR_RETRY_MAX_MS,
		);

		this.failures.set(community, attempt);

		const pending = this.retries.get(community);

		if (pending !== undefined) this.clock.clearTimer(pending);

		this.retries.set(
			community,
			this.clock.setTimer(() => {
				this.retries.delete(community);
				void this.write(community);
			}, delay),
		);
	};

	private write = (community: string): Promise<void> => {
		const pending = this.retries.get(community);

		if (pending !== undefined) {
			this.clock.clearTimer(pending);
			this.retries.delete(community);
		}

		return this.track(this.chains, community, async () => {
			try {
				await this.hydrate(community);

				const cursors = [...this.entryFor(community).cursors].map(
					([channel, cursor]) => ({ channel, cursor }),
				);

				if (cursors.length === 0) return;

				void this.persistLater(community, cursors);

				await this.io.push(community, cursors);
				this.failures.delete(community);
			} catch (error) {
				log.warn("could not save read positions", {
					code: classifyThrown(error, { method: "channel.putReadCursors" })
						.code,
				});

				this.retryLater(community);
			}
		});
	};

	private schedulerFor = (community: string): SnapshotScheduler<string> => {
		let scheduler = this.schedulers.get(community);

		if (!scheduler) {
			scheduler = createSnapshotScheduler<string, H>({
				maxIntervalMs: this.maxIntervalMs,
				debounceMs: this.debounceMs,
				clock: this.clock,
				write: (target) => void this.write(target),
			});

			this.schedulers.set(community, scheduler);
		}

		return scheduler;
	};
}
