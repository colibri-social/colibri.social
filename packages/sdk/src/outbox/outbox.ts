import {
	ColibriError,
	classifyThrown,
	createLogger,
	isOffline,
} from "@colibri-social/lib";
import type { MessageView, SpaceRef } from "../types.js";
import { coalesce } from "./coalesce.js";
import { markTried, storeAttachment, withFreshKey } from "./entry-edits.js";
import { perform, type UploadFilesDeps } from "./perform.js";
import {
	landedAnyway,
	mayHaveLanded,
	OUTBOX_MAX_ATTEMPTS,
	outboxBackoff,
	withoutUploads,
	worthAnotherTry,
} from "./policy.js";
import { memoryQueue } from "./queue.js";
import {
	limitedCreateOf,
	OUTBOX_RATE_LIMIT_QUEUE,
	type RateBudget,
} from "./rate-budget.js";
import { OutboxStore } from "./store.js";
import type {
	OutboxEntry,
	OutboxEvent,
	OutboxOp,
	OutboxQueue,
	OutboxTarget,
	OutboxTicket,
} from "./types.js";

/**
 * Options for `new Outbox()`.
 */
export type OutboxOptions = {
	/**
	 * Runs each write. `ColibriClient` wires it to `Messages`, `Uploads` and
	 * `Spaces`.
	 */
	target: OutboxTarget;
	/**
	 * Stores queued writes. Defaults to `memoryQueue()`, which loses them on
	 * exit.
	 */
	queue?: OutboxQueue;
	/**
	 * Pauses the queue while this returns `true`, such as while the session
	 * refreshes.
	 */
	held?: () => boolean;
	/**
	 * Pauses the queue while this returns `false`.
	 * Defaults to `navigator.onLine` where it exists.
	 */
	online?: () => boolean;
	/**
	 * Calls `nudge` when the queue should try again at once, such as when the
	 * network comes back. Returns a function that stops listening.
	 */
	wake?: (nudge: () => void) => () => void;
	/**
	 * Jitters the backoff. Replace it in tests.
	 */
	random?: () => number;
	/**
	 * The clock. Replace it in tests.
	 */
	now?: () => number;
	budget?: RateBudget;
};

type Outcome = "done" | "wait";

const log = createLogger("outbox");

const RATE_LIMITED_WAIT_MS = 1000;

/**
 * Runs writes one after another, in the order they were queued, and retries
 * the ones that fail for a moment with backoff, up to 8 tries. A rejected
 * session counts as such a failure, so writes survive a session refresh.
 *
 * A write that fails for good rejects its ticket. A failed send stays in the
 * queue with `failed` set until `retry` or `discard`, and other failed
 * writes are dropped. Queued edits, deletes and reactions merge with the
 * writes they cancel or change, such as an edit of a message still waiting
 * to be sent.
 *
 * @example
 * ```ts
 * const ticket = outbox.enqueue({
 * 	t: "send",
 * 	channel,
 * 	rkey: nextTid(),
 * 	text: "Hello",
 * 	files: [],
 * });
 *
 * const { message } = await ticket.settled;
 * ```
 */
export class Outbox {
	private store: OutboxStore;
	private held: () => boolean;
	private online: () => boolean;
	private random: () => number;
	private now: () => number;
	private budget: RateBudget | undefined;
	private limitedUntil = 0;
	private abandoned = new Set<number>();
	private reuploaded = new Set<number>();
	private inFlight: number | undefined;
	private running = false;
	private again = false;
	private disposed = false;
	private notBefore = 0;
	private retryTimer: ReturnType<typeof setTimeout> | undefined;
	private stopWake: () => void;
	private deps: UploadFilesDeps;
	private loaded: Promise<void>;

	constructor(options: OutboxOptions) {
		const queue = options.queue ?? memoryQueue();

		this.held = options.held ?? (() => false);
		this.online = options.online ?? (() => !isOffline());
		this.random = options.random ?? Math.random;
		this.now = options.now ?? Date.now;
		this.budget = options.budget;
		this.store = new OutboxStore(queue, this.now);

		this.deps = {
			target: options.target,
			now: this.now,
			emit: this.store.emit,
			store: (seq, index, attachment) =>
				storeAttachment(this.store, this.now, seq, index, attachment),
		};

		this.loaded = queue.load().then(
			(entries) => {
				if (!this.disposed) this.store.adopt(entries);
			},
			() => undefined,
		);

		this.stopWake = options.wake?.(this.flush) ?? (() => {});
		void this.loaded.then(this.flush);
	}

	/**
	 * Resolves once the writes stored in the queue have been loaded.
	 */
	ready = (): Promise<void> => {
		return this.loaded;
	};

	/**
	 * The writes still queued, failed sends included, oldest first.
	 */
	entries = (): readonly OutboxEntry[] => {
		return this.store.entries();
	};

	/**
	 * The number of queued writes that haven't failed.
	 */
	pendingCount = (): number => {
		return this.entries().filter((entry) => !entry.failed).length;
	};

	isRateLimited = (channel: SpaceRef): boolean => {
		if (this.limitedUntil <= this.now()) return false;

		const waiting = this.entries().filter((entry) => {
			return !entry.failed && limitedCreateOf(entry.op)?.channel === channel;
		});

		return waiting.length >= OUTBOX_RATE_LIMIT_QUEUE;
	};

	restoreFailed = (op: OutboxOp, failure: string): number => {
		const entry: OutboxEntry = {
			seq: this.store.nextSeq(),
			op,
			createdAt: this.now(),
			attempts: 0,
			tried: true,
			failed: true,
			failure,
		};

		this.store.add(entry);
		this.store.changed();

		return entry.seq;
	};

	/**
	 * Receives progress, success and failure of each write.
	 *
	 * @returns A function that removes the listener.
	 */
	subscribe = (listener: (event: OutboxEvent) => void): (() => void) => {
		return this.store.subscribe(listener);
	};

	/**
	 * Receives the new list of entries after each change.
	 *
	 * @returns A function that removes the listener.
	 */
	onChange = (
		listener: (entries: readonly OutboxEntry[]) => void,
	): (() => void) => {
		return this.store.onChange(listener);
	};

	/**
	 * Queues a write and starts the queue.
	 *
	 * A send whose files add up to more than 256 MiB of queued uploads fails at
	 * once with code `FileTooLarge`.
	 */
	enqueue = (op: OutboxOp): OutboxTicket => {
		const coalesced = coalesce(
			{
				entries: this.store.entries,
				idle: (seq) => seq !== this.inFlight,
				replace: (entry) => this.store.replace(entry),
				remove: this.remove,
				emit: this.store.emit,
				settle: this.store.settle,
				ticket: this.store.ticket,
			},
			op,
		);

		if (coalesced) {
			this.flush();

			return coalesced;
		}

		const entry: OutboxEntry = {
			seq: this.store.nextSeq(),
			op,
			createdAt: this.now(),
			attempts: 0,
		};

		const tooLarge = this.store.overCap(entry);

		if (tooLarge) entry.failed = true;

		this.store.add(entry);

		const issued = this.store.ticket(entry.seq);

		if (tooLarge) queueMicrotask(() => this.fail(entry, this.tooLarge()));
		else queueMicrotask(this.flush);

		return issued;
	};

	/**
	 * Queues a failed send again, uploading its files again.
	 *
	 * The send gets a new record key, so it sorts below messages sent in the
	 * meantime. It keeps its key for 23 hours when an earlier try may have
	 * landed.
	 */
	retry = (seq: number) => {
		const entry = this.store.find(seq);

		if (!entry?.failed) return;

		const { failure: _failure, ...rest } = entry;

		const next: OutboxEntry =
			rest.op.t === "send"
				? {
						...rest,
						op: { ...rest.op, files: withoutUploads(rest.op.files) },
						failed: false,
						attempts: 0,
						...(rest.uncertain ? {} : { needsFreshKey: true }),
					}
				: { ...rest, failed: false, attempts: 0 };

		if (this.store.overCap(next)) {
			this.fail(entry, this.tooLarge());

			return;
		}

		this.store.replace(next);
		this.flush();
	};

	/**
	 * Removes a write from the queue and resolves its ticket. A write already
	 * in flight can still land, which emits `landedAfterDiscard`.
	 */
	discard = (seq: number) => {
		const entry = this.store.find(seq);

		if (!entry) return;
		if (this.inFlight === seq) this.abandoned.add(seq);

		this.remove(seq);
		this.store.emit({ type: "dropped", entry });
		this.store.settle(seq, {});
	};

	/**
	 * Tries the queue now, skipping the wait of a pending retry.
	 */
	flush = () => {
		if (this.retryTimer) clearTimeout(this.retryTimer);

		this.retryTimer = undefined;
		this.notBefore = 0;
		void this.run();
	};

	/**
	 * Waits until every write that hasn't failed has landed, such as before a
	 * process exits.
	 *
	 * @returns `false` when writes are still queued at the deadline.
	 */
	drain = async (deadlineMs: number): Promise<boolean> => {
		const deadline = this.now() + deadlineMs;

		await Promise.race([
			this.loaded,
			new Promise((resolve) => setTimeout(resolve, deadlineMs)),
		]);

		const settledAll = () => {
			return !this.entries().some((entry) => !entry.failed);
		};

		if (settledAll()) return true;

		this.flush();

		return new Promise<boolean>((resolve) => {
			const finish = (value: boolean) => {
				clearTimeout(timer);
				unwatch();
				resolve(value);
			};

			const timer = setTimeout(
				() => finish(settledAll()),
				Math.max(0, deadline - this.now()),
			);

			const unwatch = this.store.watchIdle(() => {
				if (settledAll()) finish(true);
			});
		});
	};

	/**
	 * Stops the queue and removes every listener. Stored writes stay in the queue
	 * storage.
	 */
	dispose = () => {
		this.disposed = true;

		if (this.retryTimer) clearTimeout(this.retryTimer);

		this.stopWake();
		this.store.clear();
	};

	private remove = (seq: number) => {
		this.reuploaded.delete(seq);
		this.store.remove(seq);
	};

	private tooLarge = () => {
		return new ColibriError({ code: "FileTooLarge", method: "outbox.send" });
	};

	private holdUntil = (until: number) => {
		this.limitedUntil = until;
		this.notBefore = until;
		this.schedule(until - this.now());
		this.store.changed();
	};

	private schedule = (delay: number) => {
		if (this.retryTimer) clearTimeout(this.retryTimer);

		this.retryTimer = setTimeout(() => {
			this.retryTimer = undefined;
			void this.run();
		}, delay);
	};

	private fail = (entry: OutboxEntry, error: ColibriError) => {
		log.warn("a queued write failed", {
			code: error.code,
			method: `outbox.${entry.op.t}`,
		});

		if (entry.op.t === "send") {
			this.store.replace({
				...entry,
				failed: true,
				attempts: 0,
				failure: error.code,
			});
		} else this.remove(entry.seq);

		this.store.changed();
		this.store.emit({ type: "failed", entry, code: error.code });
		this.store.settle(entry.seq, error);
	};

	private succeed = (entry: OutboxEntry, message?: MessageView) => {
		const current = this.store.find(entry.seq) ?? entry;
		const created = limitedCreateOf(entry.op);

		if (created) {
			this.budget?.note(
				created.kind,
				created.channel,
				created.id,
				created.rkey,
			);
		}

		this.remove(entry.seq);

		this.store.emit(
			message
				? { type: "sent", entry: current, message }
				: { type: "sent", entry: current },
		);

		this.store.settle(entry.seq, message ? { message } : {});
	};

	private attempt = async (head: OutboxEntry): Promise<Outcome> => {
		const fresh = await withFreshKey(this.store, this.now, head);
		const entry = markTried(this.store, fresh);

		if (this.abandoned.delete(entry.seq)) return "done";

		try {
			const message = await perform(this.deps, entry);

			if (this.abandoned.delete(entry.seq)) {
				this.store.emit(
					message
						? { type: "landedAfterDiscard", entry, message }
						: { type: "landedAfterDiscard", entry },
				);
			} else if (this.store.find(entry.seq)) this.succeed(entry, message);

			this.notBefore = 0;

			return "done";
		} catch (thrown) {
			return this.recover(entry, thrown);
		}
	};

	private noteUncertain = (entry: OutboxEntry, error: ColibriError) => {
		if (entry.op.t !== "send" || entry.uncertain) return entry;
		if (!mayHaveLanded(error)) return entry;

		const uncertain: OutboxEntry = { ...entry, uncertain: true };

		this.store.replace(uncertain);

		return uncertain;
	};

	private recover = (entry: OutboxEntry, thrown: unknown): Outcome => {
		const error = classifyThrown(thrown, { method: `outbox.${entry.op.t}` });
		const found = this.store.find(entry.seq);

		if (this.abandoned.delete(entry.seq)) {
			if (landedAnyway(entry.op, error)) {
				this.store.emit({ type: "landedAfterDiscard", entry });
			}

			return "done";
		}

		if (!found) return "done";

		if (landedAnyway(found.op, error)) {
			this.succeed(found);
			this.notBefore = 0;

			return "done";
		}

		const current = this.noteUncertain(found, error);

		if (this.held() || !this.online() || isOffline()) return "wait";

		if (
			error.code === "BlobNotFound" &&
			current.op.t === "send" &&
			!this.reuploaded.has(current.seq)
		) {
			const files = withoutUploads(current.op.files);

			this.reuploaded.add(current.seq);
			this.store.replace({ ...current, op: { ...current.op, files } });

			return "done";
		}

		if (error.code === "RateLimited") {
			const until = this.now() + (error.retryAfterMs ?? RATE_LIMITED_WAIT_MS);

			this.budget?.block(until);
			this.holdUntil(until);

			return "wait";
		}

		const attempts = current.attempts + 1;

		if (worthAnotherTry(error) && attempts < OUTBOX_MAX_ATTEMPTS) {
			this.store.replace({ ...current, attempts });

			const delay = error.retryAfterMs ?? outboxBackoff(attempts, this.random);

			this.notBefore = this.now() + delay;
			this.schedule(delay);

			return "wait";
		}

		this.fail(current, error);
		this.notBefore = 0;

		return "done";
	};

	private run = async (): Promise<void> => {
		if (this.disposed) return;

		if (this.running) {
			this.again = true;

			return;
		}

		this.running = true;
		this.again = false;

		try {
			await this.loaded;

			while (!this.disposed && !this.held() && this.online()) {
				const head = this.entries().find((entry) => !entry.failed);

				if (!head) break;

				const wait = this.notBefore - this.now();

				if (wait > 0) {
					this.schedule(wait);

					break;
				}

				const created = limitedCreateOf(head.op);

				const freesAt =
					created && this.budget?.check(created.kind, created.channel);

				if (freesAt !== undefined && freesAt > this.now()) {
					this.holdUntil(freesAt);

					break;
				}

				if (this.limitedUntil) {
					this.limitedUntil = 0;
					this.store.changed();
				}

				this.inFlight = head.seq;

				const outcome = await this.attempt(head);

				this.inFlight = undefined;

				if (outcome === "wait") break;
			}
		} finally {
			this.running = false;
			this.store.changed();

			if (this.again && !this.disposed) {
				this.again = false;
				void this.run();
			}
		}
	};
}
