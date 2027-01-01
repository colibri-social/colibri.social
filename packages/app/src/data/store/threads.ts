import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { Did, SpaceRef, ThreadView } from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { mentionedDids } from "../adapters/facets";
import { skeyOf } from "../ids";
import { createRecordStore } from "../record-store";
import { withoutFutureActivity } from "../thread-summary";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";
import { createLazyLoad } from "./load";
import type { Load } from "./types";
import type { UnreadStore } from "./unread";

const GONE = "gone";

const log = createLogger("store");

export const createThreads = (core: StoreCore, unread: UnreadStore) => {
	const {
		source,
		snapshot,
		threadLoads,
		threadMemberLoads,
		channels,
		persist,
		spaceCache,
		onScreen,
	} = core;

	const homes = createRecordStore<SpaceRef | typeof GONE>();
	const pendingFollows = new Set<SpaceRef>();
	const locating = new Set<SpaceRef>();

	const withPendingFollow = (thread: ThreadView): ThreadView => {
		if (thread.viewer.following || !pendingFollows.has(thread.space)) {
			return thread;
		}

		return { ...thread, viewer: { ...thread.viewer, following: true } };
	};

	const threadsOf = (ref: SpaceRef): Load<ThreadView[]> => {
		const existing = threadLoads.get(ref);

		if (existing) return existing;

		const community = communityOfRef(ref);

		const created = createLazyLoad(
			() =>
				source.listThreads(ref).then((list) =>
					list
						.map((entry) => withPendingFollow(withoutFutureActivity(entry)))
						.map((entry) =>
							onScreen(entry.space) && entry.viewer.hasUnread
								? {
										...entry,
										viewer: {
											...entry.viewer,
											hasUnread: false,
											unreadMentions: 0,
										},
									}
								: entry,
						),
				),
			"thread.list",
			snapshot?.spaces[community]?.threads?.[ref],
			{ replay: true },
		);

		threadLoads.set(ref, created);

		persist(() => {
			const list = created.peek?.();

			if (list) spaceCache?.offerThreads(community, ref, list);
		});

		return created;
	};

	const markThreadSeen = (
		space: SpaceRef,
		options: { keepMentions?: boolean } = {},
	) => {
		const community = communityOfRef(space);
		const slug = skeyOf(space);
		const live = unread.unread[community]?.[slug];

		if (live?.hasUnread || live?.mentions) {
			unread.setUnread(community, slug, {
				...live,
				hasUnread: false,
				mentions: options.keepMentions ? live.mentions : 0,
			});
		}

		const isUnread = (entry: ThreadView) => {
			return (
				entry.space === space &&
				(entry.viewer.hasUnread || !!entry.viewer.unreadMentions)
			);
		};

		for (const load of threadLoads.values()) {
			load.update((list) =>
				list.some(isUnread)
					? list.map((entry) =>
							entry.space === space
								? {
										...entry,
										viewer: {
											...entry.viewer,
											hasUnread: false,
											unreadMentions: 0,
										},
									}
								: entry,
						)
					: list,
			);
		}
	};

	const upsertThread = (incoming: ThreadView) => {
		const thread = withPendingFollow(incoming);
		const previousHome = untrack(() => homes.get(thread.space));
		let moved = !!previousHome && previousHome !== thread.channel;

		batch(() => {
			for (const [parent, load] of threadLoads) {
				if (parent === thread.channel) continue;

				load.update((list) => {
					if (!list.some((entry) => entry.space === thread.space)) return list;

					moved = true;

					return list.filter((entry) => entry.space !== thread.space);
				});
			}

			homes.put(thread.space, thread.channel);

			threadLoads.get(thread.channel)?.update((list) => {
				const index = list.findIndex((entry) => entry.space === thread.space);

				if (index < 0) return [...list, withoutFutureActivity(thread)];

				const next = [...list];

				next[index] = withoutFutureActivity(thread, list[index]);

				return next;
			});
		});

		if (moved) void threadMemberLoads.get(thread.space)?.refresh();
	};

	const forget = (ref: SpaceRef) => {
		homes.put(ref, GONE);
	};

	const removeThread = (thread: ThreadView) => {
		batch(() => {
			forget(thread.space);

			threadLoads
				.get(thread.channel)
				?.update((list) =>
					list.filter((entry) => entry.space !== thread.space),
				);
		});
	};

	source.subscribe((event) => {
		if (event.$type === "threadRemovedEvent") {
			const drop = (list: ThreadView[]) => {
				return list.some((entry) => entry.space === event.space)
					? list.filter((entry) => entry.space !== event.space)
					: list;
			};

			const known = event.channel && threadLoads.get(event.channel);

			batch(() => {
				forget(event.space);

				if (known) known.update(drop);
				else for (const load of threadLoads.values()) load.update(drop);
			});

			return;
		}

		if (event.$type !== "threadEvent") return;

		if (event.event === "delete") {
			removeThread(event.thread);

			return;
		}

		if (event.thread.viewer.following) {
			pendingFollows.delete(event.thread.space);
		}

		upsertThread(event.thread);
	});

	const findThread = (ref: SpaceRef) => {
		for (const load of threadLoads.values()) {
			const hit = load.value()?.find((entry) => entry.space === ref);

			if (hit) return hit;
		}

		return undefined;
	};

	const isGone = (ref: SpaceRef) => {
		return homes.get(ref) === GONE;
	};

	const homeOf = (ref: SpaceRef): SpaceRef | undefined => {
		const known = homes.get(ref);

		return known === GONE ? undefined : (known ?? findThread(ref)?.channel);
	};

	const locate = (ref: SpaceRef) => {
		if (locating.has(ref)) return;

		locating.add(ref);

		void source
			.getThread(ref)
			.then(upsertThread, (thrown: unknown) => {
				const { code } = classifyThrown(thrown, { method: "thread.locate" });

				log.warn("thread lookup failed", { code });
				forget(ref);
			})
			.finally(() => locating.delete(ref));
	};

	const patchThread = async (
		thread: ThreadView,
		next: ThreadView,
		call: () => Promise<unknown>,
	) => {
		upsertThread(next);

		try {
			const result = await call();

			if (result && typeof result === "object" && "space" in result) {
				upsertThread(result as ThreadView);
			}
		} catch (error) {
			upsertThread(thread);

			throw error;
		}
	};

	const anchorLoads = new Map<SpaceRef, Promise<ThreadView["anchorMessage"]>>();

	const anchorMessageOf = (thread: ThreadView) => {
		if (thread.anchorMessage) return Promise.resolve(thread.anchorMessage);
		if (!thread.anchor) return Promise.resolve(undefined);

		const existing = anchorLoads.get(thread.space);

		if (existing) return existing;

		const load = source
			.getThread(thread.space)
			.then((full) => full.anchorMessage)
			.catch((error: unknown) => {
				anchorLoads.delete(thread.space);

				throw error;
			});

		anchorLoads.set(thread.space, load);

		return load;
	};

	const threadMembersOf = (
		thread: SpaceRef,
	): Load<Did[]> & {
		refresh: () => Promise<void>;
	} => {
		let load = threadMemberLoads.get(thread);

		if (!load) {
			const community = communityOfRef(thread);

			const created = createLazyLoad(
				() => source.listThreadMembers(thread),
				"thread.listMembers",
				snapshot?.spaces[community]?.threadMembers?.[thread],
			);

			load = created;
			threadMemberLoads.set(thread, load);

			persist(() => {
				const roster = created.peek?.();

				if (roster) spaceCache?.offerThreadMembers(community, thread, roster);
			});
		}

		const fetched = load;

		return {
			value: () => {
				const roster = fetched.value();

				if (!roster) return undefined;

				const live = (channels.get(thread)?.messages() ?? []).flatMap(
					(message) => [message.author.did, ...mentionedDids(message.facets)],
				);

				const added = live.filter((did) => !roster.includes(did));

				return added.length ? [...roster, ...new Set(added)] : roster;
			},
			loading: fetched.loading,
			error: fetched.error,
			retry: fetched.retry,
			refresh: fetched.refresh,
		};
	};

	const addThreadMember = (thread: SpaceRef, did: Did) => {
		return threadMemberLoads
			.get(thread)
			?.update((list) => (list.includes(did) ? list : [...list, did]));
	};

	return {
		threadsOf,
		markThreadSeen,
		upsertThread,
		removeThread,
		findThread,
		pendingFollows,
		isGone,
		homeOf,
		locate,
		forget,
		patchThread,
		anchorMessageOf,
		threadMembersOf,
		addThreadMember,
	};
};

export type Threads = ReturnType<typeof createThreads>;
