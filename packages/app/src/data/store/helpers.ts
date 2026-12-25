import { isThreadSpace, spaceAuthority } from "@colibri-social/lib";
import type { Did, SpaceRef } from "@colibri-social/sdk";
import type { OutboxOp } from "@colibri-social/sdk/outbox";
import type { MuteSubject } from "@colibri-social/sdk/preferences";
import type { DataSource } from "../source";
import type { SpaceSnapshot } from "../space-cache";
import type { UnreadState } from "./types";

type ChannelWatcher = {
	watchChannel: (channel: SpaceRef) => () => void;
	viewChannel: (channel?: SpaceRef) => void;
};

const UNAVAILABLE_RETRY_MS = [60_000, 120_000, 300_000, 600_000];
const OUTBOX_NONCE = "outbox:";

export const watchesChannels = (
	source: DataSource,
): source is DataSource & ChannelWatcher => {
	return (
		typeof (source as Partial<ChannelWatcher>).watchChannel === "function" &&
		typeof (source as Partial<ChannelWatcher>).viewChannel === "function"
	);
};

export const reportsActivity = (
	source: DataSource,
): source is DataSource & { markActive: () => void } => {
	return typeof (source as { markActive?: unknown }).markActive === "function";
};

export const unavailableRetryDelay = (attempt: number): number => {
	const last = UNAVAILABLE_RETRY_MS.length - 1;

	return UNAVAILABLE_RETRY_MS[Math.min(attempt, last)] ?? 60_000;
};

export const appViewHost = (managingApp: string): string => {
	if (!managingApp.startsWith("did:web:")) return managingApp;

	return decodeURIComponent(managingApp.slice("did:web:".length));
};

export const outboxNonce = (seq: number) => {
	return `${OUTBOX_NONCE}${seq}`;
};

export const outboxSeq = (nonce: string) => {
	return nonce.startsWith(OUTBOX_NONCE)
		? Number(nonce.slice(OUTBOX_NONCE.length))
		: undefined;
};

export const channelOfOp = (op: OutboxOp): SpaceRef | undefined => {
	if (op.t === "forward") return op.to;
	if (op.t === "deleteThread") return undefined;

	return op.channel;
};

export const seededUnread = (snapshot: SpaceSnapshot | undefined) => {
	const seeded: Record<string, Record<string, UnreadState>> = {};

	for (const [community, entry] of Object.entries(snapshot?.spaces ?? {})) {
		if (entry.unread) seeded[community] = { ...entry.unread };
	}

	return seeded;
};

export const withPings = (state: UnreadState): UnreadState => {
	return { ...state, hasUnread: state.hasUnread || state.mentions > 0 };
};

export const sameRoleSet = (
	left: readonly string[] | undefined,
	right: readonly string[] | undefined,
) => {
	const before = new Set(left ?? []);
	const after = new Set(right ?? []);

	return (
		before.size === after.size && [...before].every((rkey) => after.has(rkey))
	);
};

export const communityOfRef = (ref: SpaceRef) => {
	return (spaceAuthority(ref) ?? "") as Did;
};

export const muteSubjectOf = (ref: SpaceRef): MuteSubject => {
	return isThreadSpace(ref)
		? { kind: "thread", thread: ref }
		: { kind: "channel", channel: ref };
};

export const readKey = (community: string, slug: string) => {
	return `${community} ${slug}`;
};

export const messageKey = (ref: SpaceRef, rkey: string) => {
	return `${ref} ${rkey}`;
};
