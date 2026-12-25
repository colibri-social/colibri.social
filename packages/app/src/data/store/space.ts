import type {
	CategoryView,
	ChannelView,
	CommunityView,
	Did,
	MemberView,
	SpaceRef,
} from "@colibri-social/sdk";
import { createSignal, untrack } from "solid-js";
import {
	type GuestChannel,
	normalizeChannelLayout,
	sameChannel,
	withGuestChannel,
} from "../channel-layout";
import { channelSlug, isVoiceChannel, skeyOf } from "../ids";
import {
	type createNotificationStore,
	type createSpaceNotificationPrefs,
	isUnreadPing,
} from "../notifications";
import { countChange, createRoleActions } from "../role-store";
import type { DataSource } from "../source";
import { voice } from "../voice";
import type { BackgroundGate } from "./background-gate";
import type { StoreCore } from "./core";
import { muteSubjectOf, readKey, withPings } from "./helpers";
import { createLazyLoad, createLoad } from "./load";
import type { PresenceState } from "./presence";
import type { Summaries } from "./summaries";
import type { Load, SpaceData } from "./types";
import type { UnreadStore } from "./unread";

const MEMBER_PAGE_SIZE = 1_000;

type SpaceDeps = {
	gate: BackgroundGate;
	summaries: Summaries;
	unread: UnreadStore;
	presence: PresenceState;
	syncViewer: (community: Did, viewerRoles?: readonly string[]) => void;
	spaceNotifications: ReturnType<typeof createSpaceNotificationPrefs>;
	notifications: ReturnType<typeof createNotificationStore>;
};

export const createSpaceBuilder = (core: StoreCore, deps: SpaceDeps) => {
	const { source, snapshot, spaces, clock, viewer, persist, spaceCache } = core;
	const { gate, summaries, unread, presence, syncViewer } = deps;

	return (community: CommunityView): SpaceData => {
		const existing = spaces.get(community.did);

		if (existing) return existing;

		const cached = snapshot?.spaces[community.did];
		const background = gate.viewingCommunity() !== community.did;
		let gateWait: Promise<void> | undefined;

		const whenSeeded = <T>(seed: unknown, fetch: () => Promise<T>) => {
			if (!background || seed === undefined) return fetch;

			return () => {
				gateWait ??= gate.backgroundGate(community.did);

				return gateWait.then(fetch);
			};
		};

		const categories = createLoad(
			whenSeeded(cached?.categories, () =>
				source
					.listCategories(community.did)
					.then((list) =>
						core.pendingChannels.overCategories(community.did, list),
					),
			),
			"category.list",
			cached?.categories,
		);

		const channelList = createLoad(
			whenSeeded(cached?.channels, () =>
				source
					.listChannels(community.did)
					.then((list) =>
						core.pendingChannels.overChannels(community.did, list),
					),
			),
			"channel.list",
			cached?.channels,
		);

		for (const summary of cached?.summaries ?? []) {
			summaries.putSummary(summary);
		}

		for (const [slug, read] of Object.entries(cached?.reads ?? {})) {
			unread.cachedReads.set(readKey(community.did, slug), read);
		}

		const summariesLoaded = whenSeeded(cached?.summaries, () =>
			summaries.loadSummaries(community.did),
		)();

		core.categoryLoads.set(community.did, categories);
		core.channelLoads.set(community.did, channelList);

		const roles = createLoad(
			whenSeeded(cached?.roles, () => source.listRoles(community.did)),
			"role.list",
			cached?.roles,
			{ replay: true },
		);

		core.roleLoads.set(community.did, roles);

		const members = createLazyLoad(
			async () => {
				const all: MemberView[] = [];
				const startedAt = clock();
				let cursor: string | undefined;

				do {
					const page = await source.listMembers(community.did, {
						limit: MEMBER_PAGE_SIZE,
						cursor,
					});

					all.push(...page.items);
					cursor = page.cursor;
				} while (cursor);

				presence.presences.putAll(
					all.flatMap((member) => {
						const did = member.actor.did;
						const current = member.actor.presence;
						const stale = presence.seededPresence.delete(did);

						if (stale && !current) {
							presence.presences.remove(did);
							presence.voiceTouchedAt.delete(did);
						}

						return current && (stale || !untrack(() => presence.presence[did]))
							? [[did, current] as const]
							: [];
					}),
				);

				presence.reconcileVoice(community.did, all, startedAt);

				return all;
			},
			"member.list",
			cached?.members,
			{ replay: true },
		);

		core.memberLoads.set(community.did, members);
		core.memberStarts.set(community.did, members.start);

		const unreadLoaded = whenSeeded(
			cached?.reads,
			() =>
				unread.unreadLoads.get(community.did) ??
				unread.loadUnread(community.did),
		)();

		const [extrasReady, setExtrasReady] = createSignal(!!cached?.channels);

		void Promise.all([summariesLoaded, unreadLoaded]).then(() =>
			setExtrasReady(true),
		);

		const settled = (load: Load<unknown>) => {
			return load.value() !== undefined || !!load.error();
		};

		core.coreReady.set(
			community.did,
			() =>
				extrasReady() &&
				settled(categories) &&
				settled(channelList) &&
				settled(roles),
		);

		let memberIndex: Map<string, MemberView> | undefined;
		let memberIndexSource: MemberView[] | undefined;

		const memberByDid = (did: Did) => {
			const list = members.value();

			if (!list) return undefined;

			if (memberIndexSource !== list) {
				memberIndex = new Map(list.map((member) => [member.actor.did, member]));
				memberIndexSource = list;
			}

			return memberIndex?.get(did);
		};

		const replaceMembers = (change: (list: MemberView[]) => MemberView[]) => {
			return members.update(change);
		};

		const setMemberRoles = async (did: Did, next: string[]) => {
			const previous = memberByDid(did)?.roles ?? [];

			const apply = (roles: string[]) => {
				return replaceMembers((list) =>
					list.map((member) =>
						member.actor.did === did ? { ...member, roles } : member,
					),
				);
			};

			const recount = (from: string[], to: string[]) => {
				roles.update((list) => countChange(list, from, to));

				if (did === viewer.did) syncViewer(community.did, to);
			};

			apply(next);
			recount(previous, next);

			try {
				await source.setMemberRoles({
					community: community.did,
					subject: did,
					roles: next,
				});
			} catch (error) {
				apply(previous);
				recount(next, previous);

				throw error;
			}
		};

		const removeWith = (call: DataSource["kickMember"]) => {
			return async (did: Did) => {
				await call({ community: community.did, subject: did });

				replaceMembers((list) =>
					list.filter((member) => member.actor.did !== did),
				);
			};
		};

		const roleActions = createRoleActions({
			source,
			community: community.did,
			roles,
			members,
			syncViewer: () => syncViewer(community.did),
		});

		const guestView = () => {
			const guest = voice.guestChannel();

			return guest?.community === community.did ? guest : undefined;
		};

		let layoutInput:
			| [
					CategoryView[] | undefined,
					ChannelView[] | undefined,
					GuestChannel | undefined,
			  ]
			| undefined;

		let layoutOutput: ReturnType<typeof normalizeChannelLayout> | undefined;

		const layout = () => {
			const nextCategories = categories.value();
			const nextChannels = channelList.value();
			const nextGuest = guestView();

			if (
				!layoutOutput ||
				layoutInput?.[0] !== nextCategories ||
				layoutInput?.[1] !== nextChannels ||
				layoutInput?.[2] !== nextGuest
			) {
				layoutInput = [nextCategories, nextChannels, nextGuest];

				const merged = withGuestChannel(
					nextCategories,
					nextChannels,
					nextGuest,
				);

				layoutOutput = normalizeChannelLayout(
					merged.categories,
					merged.channels,
				);
			}

			return layoutOutput;
		};

		const isGuestChannel = (space: string) => {
			const guest = guestView();
			const listed = channelList.value();

			return (
				!!guest &&
				!!listed &&
				sameChannel(guest.view.space, space) &&
				!listed.some((channel) => sameChannel(channel.space, space))
			);
		};

		const hasThreadPing = () => {
			return deps.notifications
				.items()
				.some(
					(view) =>
						view.community === community.did &&
						!!view.thread &&
						isUnreadPing(view) &&
						!source.preferences.isMuted(muteSubjectOf(view.thread as SpaceRef)),
				);
		};

		const totals = () => {
			if (deps.spaceNotifications.isMuted(community.did)) {
				return { hasUnread: false, mentions: 0 };
			}

			const channels = layout().channels ?? [];

			const voiceSlugs = new Set(
				channels.filter(isVoiceChannel).map(channelSlug),
			);

			const mutedSlugs = new Set([
				...channels
					.filter((channel) =>
						source.preferences.isMuted(muteSubjectOf(channel.space)),
					)
					.map(channelSlug),
				...source.preferences
					.preferences()
					.mutes.flatMap(({ subject }) =>
						subject.kind === "thread" ? [skeyOf(subject.thread)] : [],
					),
			]);

			const entries = Object.entries(unread.unread[community.did] ?? {});

			return {
				hasUnread:
					entries.some(
						([slug, entry]) =>
							!mutedSlugs.has(slug) &&
							(entry.mentions > 0 ||
								(entry.hasUnread && !voiceSlugs.has(slug))),
					) || hasThreadPing(),
				mentions: entries.reduce((sum, [, entry]) => sum + entry.mentions, 0),
			};
		};

		const data: SpaceData = {
			...roleActions,
			community,
			categories: { ...categories, value: () => layout().categories },
			channels: { ...channelList, value: () => layout().channels },
			roles,
			members,
			memberByDid,
			roleByKey: (rkey) => roles.value()?.find((role) => role.rkey === rkey),
			setMemberRoles,
			kick: removeWith(source.kickMember),
			ban: (did, hideMessages) =>
				removeWith((input) =>
					source.banMember(hideMessages ? { ...input, hideMessages } : input),
				)(did),
			channelBySlug: (slug) =>
				layout().channels?.find((channel) => channelSlug(channel) === slug),
			isGuestChannel,
			unread: (slug) =>
				withPings(
					unread.unread[community.did]?.[slug] ?? {
						hasUnread: false,
						mentions: 0,
					},
				),
			totals,
		};

		spaces.set(community.did, data);

		let layoutSeen = !!cached?.channels?.length;

		persist(() => {
			const channels = channelList.value();

			if (channels?.length) layoutSeen = true;

			const shownLayout = layoutSeen
				? { categories: categories.value(), channels }
				: {};

			const patch = {
				...shownLayout,
				roles: roles.value(),
				unread: Object.fromEntries(
					Object.entries(unread.unread[community.did] ?? {}).map(
						([slug, state]) => [
							slug,
							{ hasUnread: state.hasUnread, mentions: state.mentions },
						],
					),
				),
				reads: unread.readsOf(community.did),
			};

			spaceCache?.offerSpace(community.did, patch);
		});

		persist(() => {
			const list = members.peek?.();

			if (list) spaceCache?.offerSpace(community.did, { members: list });
		});

		persist(() => {
			const list = channelList.value();

			if (!list) return;

			const cachedSummaries = list.flatMap((channel) => {
				const summary = summaries.lastMessages[channel.space];

				return summary ? [summary] : [];
			});

			spaceCache?.offerSpace(community.did, { summaries: cachedSummaries });
		});

		return data;
	};
};
