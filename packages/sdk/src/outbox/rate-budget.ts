import { spaceAuthority, tidMillis } from "@colibri-social/lib";
import type { SpaceRef } from "../types.js";
import type { OutboxOp } from "./types.js";

export type RateLimitWindow = {
	windowMs: number;
	channel: number;
	space: number;
	global: number;
};

export type RateLimits = {
	messages: readonly RateLimitWindow[];
	reactions: readonly RateLimitWindow[];
};

export type RateLimitKind = keyof RateLimits;

export type RateBudgetOptions = {
	limits?: RateLimits | (() => RateLimits | undefined);
	now?: () => number;
};

export type RateLimitedCreate = {
	kind: RateLimitKind;
	channel: SpaceRef;
	id: string;
	rkey?: string;
};

type Mark = {
	kind: RateLimitKind;
	channel: SpaceRef;
	space: string | undefined;
	at: number;
};

export const OUTBOX_RATE_LIMIT_QUEUE = 3;

export const reactionId = (target: string, emoji: string) => {
	return `${target} ${emoji}`;
};

export const limitedCreateOf = (
	op: OutboxOp,
): RateLimitedCreate | undefined => {
	switch (op.t) {
		case "send":
			return {
				kind: "messages",
				channel: op.channel,
				id: op.rkey,
				rkey: op.rkey,
			};
		case "forward":
			return {
				kind: "messages",
				channel: op.to,
				id: op.forwardRkey,
				rkey: op.forwardRkey,
			};
		case "react":
			return op.add
				? {
						kind: "reactions",
						channel: op.channel,
						id: reactionId(op.rkey, op.emoji),
					}
				: undefined;
		default:
			return undefined;
	}
};

const SCOPES = ["channel", "space", "global"] as const;
const UNKNOWN_LIMITS_KEEP_MS = 60 * 60 * 1000;

export class RateBudget {
	private source: RateLimits | (() => RateLimits | undefined) | undefined;
	private marks = new Map<string, Mark>();
	private blockedUntil = 0;
	private now: () => number;

	constructor(options: RateBudgetOptions = {}) {
		this.source = options.limits;
		this.now = options.now ?? Date.now;
	}

	setLimits = (limits: RateLimits | undefined) => {
		this.source = limits;
	};

	note = (
		kind: RateLimitKind,
		channel: SpaceRef,
		id: string,
		rkey?: string,
	) => {
		this.prune();

		const key = `${kind} ${channel} ${id}`;

		if (this.marks.has(key)) return;

		const at = (rkey ? tidMillis(rkey) : undefined) ?? this.now();

		this.marks.set(key, {
			kind,
			channel,
			space: spaceAuthority(channel),
			at,
		});
	};

	block = (until: number) => {
		this.blockedUntil = Math.max(this.blockedUntil, until);
	};

	check = (kind: RateLimitKind, channel: SpaceRef): number | undefined => {
		const now = this.now();

		if (this.blockedUntil > now) return this.blockedUntil;

		const space = spaceAuthority(channel);
		let freesAt: number | undefined;

		for (const window of this.limits()?.[kind] ?? []) {
			const since = now - window.windowMs;

			const recent = [...this.marks.values()].filter(
				(mark) => mark.kind === kind && mark.at > since,
			);

			for (const scope of SCOPES) {
				const times = recent
					.filter((mark) => {
						if (scope === "channel") return mark.channel === channel;
						if (scope === "space") return !!space && mark.space === space;

						return true;
					})
					.map((mark) => mark.at)
					.sort((a, b) => a - b);

				const over = times.length - window[scope];

				if (over < 0) continue;

				const frees = (times[over] ?? now) + window.windowMs;

				freesAt = freesAt === undefined ? frees : Math.max(freesAt, frees);
			}
		}

		return freesAt;
	};

	private limits = (): RateLimits | undefined => {
		return typeof this.source === "function" ? this.source() : this.source;
	};

	private prune = () => {
		const windows = [
			...(this.limits()?.messages ?? []),
			...(this.limits()?.reactions ?? []),
		];

		const keep = windows.length
			? Math.max(...windows.map((window) => window.windowMs))
			: UNKNOWN_LIMITS_KEEP_MS;

		const cutoff = this.now() - keep;

		for (const [key, mark] of this.marks) {
			if (mark.at <= cutoff) this.marks.delete(key);
		}
	};
}
