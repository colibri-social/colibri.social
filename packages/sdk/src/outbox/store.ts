import { ColibriError } from "@colibri-social/lib";
import { bytesOf, OUTBOX_MAX_QUEUED_BYTES } from "./policy.js";
import type {
	OutboxEntry,
	OutboxEvent,
	OutboxQueue,
	OutboxResult,
	OutboxTicket,
} from "./types.js";

type Waiter = {
	resolve: (result: OutboxResult) => void;
	reject: (error: ColibriError) => void;
};

export class OutboxStore {
	private list: readonly OutboxEntry[] = [];
	private listeners = new Set<(event: OutboxEvent) => void>();
	private changeListeners = new Set<
		(entries: readonly OutboxEntry[]) => void
	>();
	private waiters = new Map<number, Waiter[]>();
	private idleChecks = new Set<() => void>();
	private lastSeq = 0;
	private queue: OutboxQueue;
	private now: () => number;

	constructor(queue: OutboxQueue, now: () => number) {
		this.queue = queue;
		this.now = now;
	}

	entries = (): readonly OutboxEntry[] => {
		return this.list;
	};

	set = (next: readonly OutboxEntry[]) => {
		this.list = next;

		for (const listener of [...this.changeListeners]) listener(next);
	};

	onChange = (
		listener: (entries: readonly OutboxEntry[]) => void,
	): (() => void) => {
		this.changeListeners.add(listener);

		return () => this.changeListeners.delete(listener);
	};

	subscribe = (listener: (event: OutboxEvent) => void): (() => void) => {
		this.listeners.add(listener);

		return () => this.listeners.delete(listener);
	};

	emit = (event: OutboxEvent) => {
		for (const listener of [...this.listeners]) listener(event);
	};

	watchIdle = (check: () => void): (() => void) => {
		this.idleChecks.add(check);

		return () => this.idleChecks.delete(check);
	};

	changed = () => {
		for (const check of [...this.idleChecks]) check();
	};

	adopt = (loaded: OutboxEntry[]) => {
		if (loaded.length === 0) return;

		for (const entry of loaded) {
			this.lastSeq = Math.max(this.lastSeq, entry.seq);
		}

		const known = new Set(this.list.map((entry) => entry.seq));

		this.set(
			[...loaded.filter((entry) => !known.has(entry.seq)), ...this.list].sort(
				(left, right) => left.seq - right.seq,
			),
		);

		this.changed();
	};

	find = (seq: number) => {
		return this.list.find((entry) => entry.seq === seq);
	};

	save = (entry: OutboxEntry) => {
		return this.queue.put(entry).catch(() => undefined);
	};

	add = (entry: OutboxEntry) => {
		this.set([...this.list, entry]);
		void this.save(entry);
		this.changed();
	};

	replace = (entry: OutboxEntry, persist = true) => {
		this.set(this.list.map((item) => (item.seq === entry.seq ? entry : item)));

		if (persist) void this.save(entry);
	};

	remove = (seq: number) => {
		this.set(this.list.filter((item) => item.seq !== seq));
		void this.queue.remove(seq).catch(() => undefined);
		this.changed();
	};

	settle = (seq: number, outcome: OutboxResult | ColibriError) => {
		const pending = this.waiters.get(seq);

		this.waiters.delete(seq);

		for (const waiter of pending ?? []) {
			if (outcome instanceof ColibriError) waiter.reject(outcome);
			else waiter.resolve(outcome);
		}
	};

	ticket = (seq: number): OutboxTicket => {
		const settled = new Promise<OutboxResult>((resolve, reject) => {
			const list = this.waiters.get(seq) ?? [];

			list.push({ resolve, reject });
			this.waiters.set(seq, list);
		});

		void settled.catch(() => undefined);

		return { seq, settled };
	};

	overCap = (entry: OutboxEntry) => {
		const bytes = bytesOf(entry.op);

		const queued = this.list.reduce(
			(total, item) =>
				item.seq === entry.seq || item.failed
					? total
					: total + bytesOf(item.op),
			0,
		);

		return bytes > 0 && queued + bytes > OUTBOX_MAX_QUEUED_BYTES;
	};

	nextSeq = () => {
		this.lastSeq = Math.max(this.lastSeq + 1, this.now());

		return this.lastSeq;
	};

	clear = () => {
		this.listeners.clear();
		this.changeListeners.clear();
		this.idleChecks.clear();
	};
}
