import type { ColibriError } from "@colibri-social/lib";
import type { Did, MessageView, SpaceRef } from "@colibri-social/sdk";
import { batch, createSignal, untrack } from "solid-js";
import { withArrivalOrder } from "../../arrival-order";
import { withQueuedWrites } from "../../outbox/overlay";
import { newerCursor } from "../feed-order";
import { communityOfRef } from "../helpers";
import type { FeedGap, PendingMessage } from "../types";
import type { ChannelDeps } from "./deps";

type OpenAttempt = { started: number; promise: Promise<void> };

export const createFeedState = (ref: SpaceRef, deps: ChannelDeps) => {
	const { core, writes } = deps;

	const [storedMessages, setMessageList] = createSignal<readonly MessageView[]>(
		[],
	);

	const messages = withQueuedWrites(
		storedMessages,
		writes.outbox.entries,
		ref,
		core.viewer.did,
	);

	const shownMessages = withArrivalOrder(messages, writes.arrivals, ref);
	const [pending, setPending] = createSignal<readonly PendingMessage[]>([]);
	const [ready, setReady] = createSignal(false);
	const [confirmed, setConfirmed] = createSignal(false);
	const [openError, setOpenError] = createSignal<ColibriError>();
	const [cursor, setCursor] = createSignal<string>();
	const [loadingOlder, setLoadingOlder] = createSignal(false);
	const [unreadAfter, setUnreadAfter] = createSignal<string>();
	const [gap, setGap] = createSignal<FeedGap>();
	const [loadingNewer, setLoadingNewer] = createSignal(false);
	const [typingSet, setTypingSet] = createSignal<readonly Did[]>([]);
	const discardedSends = new Map<string, "waiting" | "retracting">();

	const state = {
		ref,
		community: communityOfRef(ref),
		storedMessages,
		setMessageList,
		messages,
		shownMessages,
		pending,
		setPending,
		ready,
		setReady,
		confirmed,
		setConfirmed,
		openError,
		setOpenError,
		cursor,
		setCursor,
		loadingOlder,
		setLoadingOlder,
		unreadAfter,
		setUnreadAfter,
		gap,
		setGap,
		loadingNewer,
		setLoadingNewer,
		typingSet,
		setTypingSet,
		typingTimers: new Map<Did, ReturnType<typeof setTimeout>>(),
		discardedSends,
		opening: false,
		attempt: undefined as OpenAttempt | undefined,
		readThrough: undefined as string | undefined,
		confirmedEpoch: undefined as string | undefined,
		provisionalFrom: undefined as string | undefined,
		predecessor: undefined as string | undefined,
		unresolvedEntry: false,
		onSettled: () => {},
		threads: deps.threads.threadsOf(ref),
		track: (
			run: (isCurrent: () => boolean) => Promise<void>,
		): Promise<void> => {
			const entry = {
				started: Date.now(),
				promise: Promise.resolve(),
			};

			const isCurrent = () => {
				return state.attempt === entry;
			};

			state.attempt = entry;
			state.opening = true;

			entry.promise = run(isCurrent).finally(() => {
				if (!isCurrent()) return;

				state.attempt = undefined;
				state.opening = false;
				state.onSettled();
			});

			return entry.promise;
		},
		remember: (): void => {
			const cache = core.cache;

			if (!cache || !ready()) return;

			const held = gap();
			const next = held ? held.cursor : cursor();

			cache.offer(ref, held ? held.latest : messages(), {
				cursor: next,
				hasMore: !!next,
				readCursor: state.readThrough,
			});
		},
		editLatest: (
			change: (latest: readonly MessageView[]) => readonly MessageView[],
		): void => {
			const held = untrack(gap);

			if (!held) return;

			setGap({ ...held, latest: change(held.latest) });
			state.remember();
		},
		withoutDiscarded: (
			list: readonly MessageView[],
		): readonly MessageView[] => {
			return discardedSends.size > 0 &&
				list.some((message) => discardedSends.has(message.rkey))
				? list.filter((message) => !discardedSends.has(message.rkey))
				: list;
		},
		setMessages: (
			next:
				| readonly MessageView[]
				| ((current: readonly MessageView[]) => readonly MessageView[]),
		): void => {
			setMessageList((current) =>
				state.withoutDiscarded(
					typeof next === "function" ? next(current) : next,
				),
			);

			state.remember();
		},
		paint: (window: {
			messages: MessageView[];
			cursor?: string;
			readCursor?: string;
		}): void => {
			batch(() => {
				state.predecessor = undefined;
				setMessageList(window.messages);
				setCursor(window.cursor);

				state.readThrough = newerCursor(
					window.readCursor,
					deps.unread.knownReadState(ref)?.cursor,
					state.readThrough,
				);

				setReady(true);
			});
		},
	};

	return state;
};

export type FeedState = ReturnType<typeof createFeedState>;
