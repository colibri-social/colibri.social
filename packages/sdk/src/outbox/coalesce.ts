import { targets } from "./policy.js";
import type {
	OutboxEntry,
	OutboxEvent,
	OutboxOp,
	OutboxResult,
	OutboxTicket,
} from "./types.js";

export type CoalesceDeps = {
	entries: () => readonly OutboxEntry[];
	idle: (seq: number) => boolean;
	replace: (entry: OutboxEntry) => void;
	remove: (seq: number) => void;
	emit: (event: OutboxEvent) => void;
	settle: (seq: number, outcome: OutboxResult) => void;
	ticket: (seq: number) => OutboxTicket;
};

const resolved = (seq: number): OutboxTicket => {
	return { seq, settled: Promise.resolve({}) };
};

const drop = (deps: CoalesceDeps, entry: OutboxEntry) => {
	deps.remove(entry.seq);
	deps.emit({ type: "dropped", entry });
	deps.settle(entry.seq, {});
};

const coalesceEdit = (
	deps: CoalesceDeps,
	op: Extract<OutboxOp, { t: "edit" }>,
) => {
	const list = deps.entries();

	const send = list.find(
		(entry) =>
			entry.op.t === "send" &&
			deps.idle(entry.seq) &&
			targets(entry.op, op.channel, op.rkey),
	);

	if (send?.op.t === "send") {
		deps.replace({
			...send,
			op: {
				...send.op,
				text: op.text,
				...(op.facets ? { facets: op.facets } : { facets: undefined }),
				...(op.suppressedEmbeds
					? { suppressedEmbeds: op.suppressedEmbeds }
					: {}),
			},
		});

		return deps.ticket(send.seq);
	}

	const edit = list.find(
		(entry) =>
			entry.op.t === "edit" &&
			deps.idle(entry.seq) &&
			targets(entry.op, op.channel, op.rkey),
	);

	if (!edit) return undefined;

	deps.replace({ ...edit, op, attempts: 0 });

	return deps.ticket(edit.seq);
};

export const coalesce = (
	deps: CoalesceDeps,
	op: OutboxOp,
): OutboxTicket | undefined => {
	if (op.t === "edit") return coalesceEdit(deps, op);

	if (op.t === "delete") {
		const related = deps
			.entries()
			.filter(
				(entry) =>
					entry.op.t !== "delete" &&
					deps.idle(entry.seq) &&
					targets(entry.op, op.channel, op.rkey),
			);

		const send = related.find((entry) => entry.op.t === "send");

		for (const entry of related) drop(deps, entry);

		return send ? resolved(send.seq) : undefined;
	}

	if (op.t === "react") {
		const opposite = deps
			.entries()
			.find(
				(entry) =>
					entry.op.t === "react" &&
					deps.idle(entry.seq) &&
					entry.op.add !== op.add &&
					entry.op.emoji === op.emoji &&
					targets(entry.op, op.channel, op.rkey),
			);

		if (opposite) {
			drop(deps, opposite);

			return resolved(opposite.seq);
		}
	}

	return undefined;
};
