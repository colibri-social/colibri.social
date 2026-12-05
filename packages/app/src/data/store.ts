import {
	type ColibriError,
	classifyThrown,
	createLogger,
	createLru,
	isFutureDated,
	isThreadSpace,
	MEMORY_WINDOW_COUNT,
	nextTid,
	refreshMessageWindow,
	spaceAuthority,
} from "@colibri-social/lib";
import {
	type Accessor,
	batch,
	createContext,
	createEffect,
	createMemo,
	createRoot,
	createSignal,
	getOwner,
	on,
	onCleanup,
	runWithOwner,
	untrack,
	useContext,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { markStartup } from "../startup-timing";
import { createAccessStore } from "./access-store";
import { mentionedDids } from "./adapters/facets";
import { createArrivalOrder, withArrivalOrder } from "./arrival-order";
import {
	type GuestChannel,
	normalizeChannelLayout,
	sameChannel,
	withGuestChannel,
} from "./channel-layout";
import {
	type ChannelSummary,
	newerSummary,
	summarizeMessage,
	summarizePending,
} from "./channel-summary";
import { watchCommunityMediaExpiry } from "./community-media-expiry";
import { DEVICE_KEYS, deviceString } from "./device-prefs";
import { createEmojiStore } from "./emoji-store";
import { channelSlug, isVoiceChannel, skeyOf, spaceKey } from "./ids";
import { createJumpRequests } from "./jump";
import { createLegacyCommunities } from "./legacy-communities";
import { createLiveTails, reactIn, TAIL_PER_CHANNEL } from "./live-tail";
import { keepUnchanged } from "./merge";
import type { MessageCache } from "./message-cache";
import { isPingNotification } from "./notification-alerts";
import {
	createNotificationStore,
	createSpaceNotificationPrefs,
} from "./notifications";
import { createOutbox } from "./outbox/outbox";
import { withQueuedWrites } from "./outbox/overlay";
import type { OutboxEvent, OutboxOp, OutboxQueue } from "./outbox/types";
import { createPendingChannels } from "./pending-channels";
import { readStored, writeStored } from "./persist";
import { orderCommunities } from "./preferences/order";
import type { MuteSubject } from "./preferences/types";
import { createRecordStore } from "./record-store";
import { type CatchUpTask, createCatchUpQueue } from "./resume";
import {
	countChange,
	createRoleActions,
	type RoleActions,
	stripRole,
	upsertRole,
	viewerFrom,
	withoutRole,
} from "./role-store";
import {
	type CategoryOverrides,
	type CommunityImageKind,
	type CreateChannelInput,
	type DataSource,
	type ForwardInput,
	type LiveEvent,
	MESSAGE_COLLECTION,
	type ProfileTheme,
	type Simulation,
	type StatusInput,
	type ThreadAnchor,
	type UpdateChannelInput,
	type UpdateCommunityInput,
} from "./source";
import type { SpaceCache, SpaceSnapshot } from "./space-cache";
import { createSpaceDirectory } from "./space-directory";
import { withoutFutureActivity } from "./thread-summary";
import type {
	AttachmentView,
	CategoryView,
	ChannelView,
	CommunityView,
	Datetime,
	Did,
	Facet,
	MemberView,
	MessageView,
	NotificationView,
	Presence,
	ProfileView,
	ReactionEmojiRef,
	RoleView,
	SpaceRef,
	ThreadView,
	VoiceState,
} from "./types";
import { appVisible, trackActivity } from "./visibility";
import { connectVoice, voice } from "./voice";

const PAGE_SIZE = 60;
const STALE_OPEN_MS = 15_000;
const CATCH_UP_PAGES = 4;
const NOTIFIED_REFETCH_DELAY_MS = 1_000;
const NOTIFIED_REFETCH_LIMIT = 5;
const CATCH_UP_SPACING_MS = 1_000;
const TYPING_MS = 6000;
const OWN_REACTION_ECHO_MS = 15_000;
const INVALIDATION_DELAY_MS = 50;
const SPACE_SETUP_WAIT_MS = 20_000;
const SPACE_SETUP_POLL_MS = 2_000;
const SPACE_SETUP_GIVE_UP_MS = 120_000;
export const BOOT_CAP_MS = 4_000;
const CACHED_REFRESH_DELAY_MS = 2_000;

const LEAVE_LOCALLY_CODES = new Set<string>([
	"UpstreamFailure",
	"Timeout",
	"NetworkFailed",
	"CommunityNotFound",
	"NotAMember",
]);

type Invalidation = { layout: boolean; roles: boolean; community: boolean };

const sameRoleSet = (
	left: readonly string[] | undefined,
	right: readonly string[] | undefined,
) => {
	const before = new Set(left ?? []);
	const after = new Set(right ?? []);

	return (
		before.size === after.size && [...before].every((rkey) => after.has(rkey))
	);
};

const log = createLogger("store");

const inOrder = <T>(
	items: readonly T[],
	order: readonly string[],
	keyOf: (item: T) => string,
) => {
	const rank = new Map(order.map((key, index) => [key, index]));

	return items
		.map((item, index) => ({
			item,
			rank: rank.get(keyOf(item)) ?? order.length + index,
		}))
		.sort((a, b) => a.rank - b.rank)
		.map((entry) => entry.item);
};

export type ProfileDraft = {
	displayName: string;
	description: string;
	pronouns?: string;
	avatar?: File | null;
	banner?: File | null;
	syncBluesky: boolean;
	theme?: ProfileTheme;
	preferredBadge?: string | null;
};

export type ProfileSaveProgress = { avatar?: number; banner?: number };

export type Load<T> = {
	value: Accessor<T | undefined>;
	loading: Accessor<boolean>;
	error: Accessor<ColibriError | undefined>;
	retry: () => Promise<void> | void;
};

type MutableLoad<T> = Load<T> & {
	update: (change: (current: T) => T) => void;
	refresh: () => Promise<void>;
	peek?: () => T | undefined;
};

export type UnreadState = { hasUnread: boolean; mentions: number };

export type RememberedThread = {
	chat: string;
	channel: string;
	thread: string;
	channelType?: string;
	presentation?: "full";
};

export type PendingMessage = {
	nonce: string;
	rkey: string;
	channel: SpaceRef;
	text: string;
	facets?: Facet[];
	parent?: string;
	attachments?: AttachmentView[];
	uploads?: PendingUpload[];
	suppressedEmbeds?: string[];
	createdAt: string;
	state: "pending" | "failed";
};

export type PendingUpload = {
	id: string;
	file: File;
	previewSrc?: string;
	spoiler?: boolean;
	alt?: string;
	progress: number;
	attachment?: AttachmentView;
	failed?: boolean;
};

export type SpaceData = {
	community: CommunityView;
	categories: Load<CategoryView[]>;
	channels: Load<ChannelView[]>;
	roles: Load<RoleView[]>;
	members: Load<MemberView[]>;
	memberByDid: (did: Did) => MemberView | undefined;
	roleByKey: (rkey: string) => RoleView | undefined;
	setMemberRoles: (did: Did, roles: string[]) => Promise<void>;
	kick: (did: Did) => Promise<void>;
	ban: (did: Did) => Promise<void>;
	channelBySlug: (slug: string) => ChannelView | undefined;
	isGuestChannel: (space: string) => boolean;
	unread: (slug: string) => UnreadState;
	totals: Accessor<UnreadState>;
} & RoleActions;

export type ChannelData = {
	channel: SpaceRef;
	messages: Accessor<readonly MessageView[]>;
	pending: Accessor<readonly PendingMessage[]>;
	ready: Accessor<boolean>;
	confirmed: Accessor<boolean>;
	loadError: Accessor<ColibriError | undefined>;
	reload: () => Promise<void>;
	hasOlder: Accessor<boolean>;
	loadingOlder: Accessor<boolean>;
	loadOlder: () => void;
	hasNewer: Accessor<boolean>;
	loadingNewer: Accessor<boolean>;
	loadNewer: () => void;
	jumpToLatest: () => void;
	loadAround: (rkey: string) => Promise<boolean>;
	unreadAfter: Accessor<string | undefined>;
	enter: (fresh: boolean) => string | undefined;
	threads: Load<ThreadView[]>;
	typing: Accessor<readonly Did[]>;
	send: (input: {
		text: string;
		facets?: Facet[];
		parent?: string;
		attachments?: AttachmentView[];
		files?: {
			file: File;
			previewSrc?: string;
			spoiler?: boolean;
			alt?: string;
		}[];
		suppressedEmbeds?: string[];
	}) => Promise<void>;
	retry: (nonce: string) => Promise<void>;
	discard: (nonce: string) => void;
	edit: (
		rkey: string,
		text: string,
		facets?: Facet[],
		suppressedEmbeds?: string[],
	) => Promise<void>;
	remove: (rkey: string) => Promise<void>;
	react: (
		rkey: string,
		emoji: string,
		add: boolean,
		customEmoji?: ReactionEmojiRef,
	) => Promise<void>;
	setHidden: (rkey: string, hidden: boolean) => Promise<void>;
	setSuppressedEmbeds: (
		rkey: string,
		uris: string[],
		as: "author" | "moderator",
	) => Promise<void>;
	markRead: () => void;
	clearUnreadMarker: () => void;
	createThread: (input: CreateThreadDraft) => Promise<ThreadView>;
	detach: (rkeys: readonly string[]) => MessageView[];
	attach: (messages: readonly MessageView[]) => void;
};

type CreateThreadDraft = {
	name: string;
	anchor?: ThreadAnchor;
};

type FeedGap = {
	after: string;
	latest: readonly MessageView[];
	cursor?: string;
};

const newerCursor = (...cursors: (string | undefined)[]) => {
	let newest: string | undefined;

	for (const cursor of cursors) {
		if (cursor !== undefined && (newest === undefined || cursor > newest)) {
			newest = cursor;
		}
	}

	return newest;
};

const byRkey = (left: MessageView, right: MessageView) => {
	return left.rkey < right.rkey ? -1 : left.rkey > right.rkey ? 1 : 0;
};

const mergeByRkey = (...lists: (readonly MessageView[])[]) => {
	return [
		...new Map(lists.flat().map((message) => [message.rkey, message])).values(),
	].sort(byRkey);
};

const oldestRkey = (items: readonly MessageView[]) => {
	return items.reduce<string | undefined>(
		(min, message) => (!min || message.rkey < min ? message.rkey : min),
		undefined,
	);
};

const isBehind = (
	newest: string,
	page: { items: readonly MessageView[]; cursor?: string },
) => {
	const oldest = oldestRkey(page.items);

	return !!page.cursor && !!oldest && oldest > newest;
};

const insertSorted = (
	list: readonly MessageView[],
	incoming: readonly MessageView[],
): MessageView[] => {
	const next = list.slice();

	for (const message of [...incoming].sort((a, b) =>
		a.rkey < b.rkey ? -1 : 1,
	)) {
		const at = next.findIndex((entry) => entry.rkey > message.rkey);

		if (at < 0) next.push(message);
		else next.splice(at, 0, message);
	}

	return next;
};

type LoadOptions = { replay?: boolean };

const createLoad = <T>(
	fetch: () => Promise<T>,
	method: string,
	seed?: T,
	options: LoadOptions = {},
): MutableLoad<T> => {
	const [value, setValue] = createSignal<T | undefined>(seed);
	const [loading, setLoading] = createSignal(seed === undefined);
	const [error, setError] = createSignal<ColibriError>();
	let attempt = 0;
	let running: Promise<void> | undefined;
	let inFlight = false;
	let stale = false;
	let journal: ((current: T) => T)[] = [];

	const replayed = (result: T) => {
		const changes = journal;

		journal = [];

		return changes.reduce((current, change) => change(current), result);
	};

	const run = (quiet = false): Promise<void> => {
		const current = ++attempt;

		inFlight = true;
		stale = false;
		journal = [];

		if (!quiet) {
			batch(() => {
				setLoading(true);
				setError(undefined);
			});
		}

		let request: Promise<T>;

		try {
			request = fetch();
		} catch (thrown) {
			request = Promise.reject(thrown);
		}

		const settled = request.then(
			(result) => {
				if (current !== attempt) return;

				inFlight = false;

				const next = replayed(result);

				batch(() => {
					setValue((previous) =>
						quiet && previous !== undefined
							? keepUnchanged(previous, next)
							: next,
					);

					setLoading(false);
				});

				if (stale) void run(true);
			},
			(thrown: unknown) => {
				if (current !== attempt) return;

				inFlight = false;
				journal = [];

				const failure = classifyThrown(thrown, { method });

				log.warn("load failed", { method, code: failure.code });

				if (quiet && untrack(value) !== undefined) return;

				batch(() => {
					setError(failure);
					setLoading(false);
				});
			},
		);

		running = settled;

		return settled;
	};

	void run(seed !== undefined);

	const update = (change: (current: T) => T) => {
		if (options.replay && inFlight) journal.push(change);

		setValue((current) => (current === undefined ? current : change(current)));
	};

	const retry = (): Promise<void> => {
		return untrack(loading) ? (running ?? Promise.resolve()) : run();
	};

	const refresh = () => {
		if (inFlight) {
			stale = true;

			return running ?? Promise.resolve();
		}

		return untrack(value) === undefined ? Promise.resolve() : run(true);
	};

	return { value, loading, error, retry, update, refresh };
};

const createLazyLoad = <T>(
	fetch: () => Promise<T>,
	method: string,
	seed?: T,
	options: LoadOptions = {},
): MutableLoad<T> & { start: () => void } => {
	let inner: MutableLoad<T> | undefined;
	let pendingSeed = seed;
	const [started, setStarted] = createSignal(false);

	const ensure = () => {
		if (!inner) {
			inner = createRoot(() => createLoad(fetch, method, pendingSeed, options));
			setStarted(true);
		}

		return inner;
	};

	return {
		value: () => ensure().value(),
		loading: () => ensure().loading(),
		error: () => ensure().error(),
		retry: () => ensure().retry() ?? Promise.resolve(),
		update: (change) => {
			if (inner) inner.update(change);
			else if (pendingSeed !== undefined) pendingSeed = change(pendingSeed);
		},
		refresh: () => inner?.refresh() ?? Promise.resolve(),
		peek: () => (started() ? inner?.value() : undefined),
		start: () => {
			ensure();
		},
	};
};

type ChannelWatcher = {
	watchChannel: (channel: SpaceRef) => () => void;
	viewChannel: (channel?: SpaceRef) => void;
};

const watchesChannels = (
	source: DataSource,
): source is DataSource & ChannelWatcher => {
	return (
		typeof (source as Partial<ChannelWatcher>).watchChannel === "function" &&
		typeof (source as Partial<ChannelWatcher>).viewChannel === "function"
	);
};

const reportsActivity = (
	source: DataSource,
): source is DataSource & { markActive: () => void } => {
	return typeof (source as { markActive?: unknown }).markActive === "function";
};

const UNAVAILABLE_RETRY_MS = [60_000, 120_000, 300_000, 600_000];

export const unavailableRetryDelay = (attempt: number): number => {
	const last = UNAVAILABLE_RETRY_MS.length - 1;

	return UNAVAILABLE_RETRY_MS[Math.min(attempt, last)] ?? 60_000;
};

export type UnavailableSpace = {
	did: Did;
	managingApp: string;
	host: string;
	name?: string;
	picture?: string;
};

export const appViewHost = (managingApp: string): string => {
	if (!managingApp.startsWith("did:web:")) return managingApp;

	return decodeURIComponent(managingApp.slice("did:web:".length));
};

export type DataStoreOptions = {
	cache?: MessageCache;
	spaces?: SpaceCache;
	outbox?: { queue?: OutboxQueue; held?: () => boolean };
	live?: { epoch: Accessor<number | undefined> };
	now?: () => number;
	spaceSetup?: { waitMs?: number; pollMs?: number };
};

type ReadState = { cursor?: string; hasUnread: boolean };

export type WriteFailure = {
	kind: "send" | "edit" | "delete" | "react";
	code: string;
};

const OUTBOX_NONCE = "outbox:";

const outboxNonce = (seq: number) => {
	return `${OUTBOX_NONCE}${seq}`;
};

const outboxSeq = (nonce: string) => {
	return nonce.startsWith(OUTBOX_NONCE)
		? Number(nonce.slice(OUTBOX_NONCE.length))
		: undefined;
};

const channelOfOp = (op: OutboxOp): SpaceRef | undefined => {
	if (op.t === "forward") return op.to;
	if (op.t === "deleteThread") return undefined;

	return op.channel;
};

const seededUnread = (snapshot: SpaceSnapshot | undefined) => {
	const seeded: Record<string, Record<string, UnreadState>> = {};

	for (const [community, entry] of Object.entries(snapshot?.spaces ?? {})) {
		if (entry.unread) seeded[community] = { ...entry.unread };
	}

	return seeded;
};

export const createDataStore = (
	source: DataSource,
	options: DataStoreOptions = {},
) => {
	return createRoot((dispose) => {
		const owner = getOwner();
		const spaceCache = options.spaces;
		const snapshot = spaceCache?.snapshot();

		const persist = (track: () => void) => {
			if (!spaceCache) return;

			runWithOwner(owner, () => createEffect(track));
		};

		const [viewer, setViewer] = createStore<ProfileView>(source.viewer());
		const memberLoads = new Map<Did, MutableLoad<MemberView[]>>();
		const memberStarts = new Map<Did, () => void>();
		const coreReady = new Map<Did, Accessor<boolean>>();
		const roleLoads = new Map<Did, MutableLoad<RoleView[]>>();
		const [simulation, setSimulationSignal] = createSignal(source.simulation());

		const loadedCommunities = createLoad(
			() => source.listCommunities(),
			"community.list",
			snapshot?.communities,
		);

		const orderedCommunities = createMemo(() =>
			orderCommunities(
				loadedCommunities.value(),
				source.preferences.communityOrder(),
			),
		);

		const communities: MutableLoad<CommunityView[]> = {
			...loadedCommunities,
			value: orderedCommunities,
			update: (change) =>
				loadedCommunities.update((current) =>
					keepUnchanged(current, change(current)),
				),
		};

		const knownCommunities = new Map<string, CommunityView>(
			(snapshot?.communities ?? []).map((view) => [view.did, view]),
		);

		const unavailableSpaces = createMemo<UnavailableSpace[]>(() => {
			for (const view of loadedCommunities.value() ?? []) {
				knownCommunities.set(view.did, view);
			}

			return source.unavailableCommunities().map((entry) => {
				const known = knownCommunities.get(entry.did);

				return {
					did: entry.did,
					managingApp: entry.managingApp,
					host: appViewHost(entry.managingApp),
					name: known?.name,
					picture: known?.picture,
				};
			});
		});

		const [retryAttempt, setRetryAttempt] = createSignal(0);

		runWithOwner(owner, () => {
			const waiting = createMemo(() => unavailableSpaces().length > 0);

			createEffect(() => {
				if (!waiting()) {
					setRetryAttempt(0);

					return;
				}

				const attempt = retryAttempt();

				const timer = setTimeout(() => {
					setRetryAttempt(attempt + 1);
					void communities.refresh();
				}, unavailableRetryDelay(attempt));

				const restart = () => {
					return setRetryAttempt(0);
				};

				if (typeof window !== "undefined") {
					window.addEventListener("focus", restart);
				}

				onCleanup(() => {
					clearTimeout(timer);

					if (typeof window !== "undefined") {
						window.removeEventListener("focus", restart);
					}
				});
			});
		});

		persist(() => {
			const list = loadedCommunities.value();

			if (!list) return;

			const kept = unavailableSpaces().flatMap((entry) => {
				const known = knownCommunities.get(entry.did);

				return known ? [known] : [];
			});

			spaceCache?.offerCommunities([...list, ...kept]);
		});

		runWithOwner(owner, () => {
			const mediaExpiry = watchCommunityMediaExpiry({
				refresh: () => void communities.refresh(),
				window: typeof window === "undefined" ? undefined : window,
				document: typeof document === "undefined" ? undefined : document,
			});

			createEffect(() => mediaExpiry.track(loadedCommunities.value()));
			onCleanup(() => mediaExpiry.dispose());
		});

		persist(() => {
			const profile: Record<string, unknown> = {};

			for (const key of Object.keys(viewer)) {
				if (key !== "presence") profile[key] = viewer[key as keyof ProfileView];
			}

			if (viewer.did) spaceCache?.offerViewer(profile as ProfileView);
		});

		const spaces = new Map<Did, SpaceData>();
		let resumes = 0;

		const currentEpoch = () => {
			const live = untrack(() => options.live?.epoch());

			return live === undefined ? undefined : `${live}:${resumes}`;
		};

		const summaryAnchors = new Map<SpaceRef, { rkey: string; epoch: string }>();

		const tails = createLiveTails({
			onEvict: (ref) => summaryAnchors.delete(ref),
		});

		const readStates = new Map<string, ReadState>();
		const cachedReads = new Map<string, ReadState>();

		const readKey = (community: string, slug: string) => {
			return `${community} ${slug}`;
		};

		const messageKey = (ref: SpaceRef, rkey: string) => {
			return `${ref} ${rkey}`;
		};

		const summaries = createRecordStore<ChannelSummary>();
		const lastMessages = summaries.state;
		const deletedMessages = new Set<string>();

		const isDeletedSummary = (summary: ChannelSummary) => {
			return deletedMessages.has(messageKey(summary.channel, summary.rkey));
		};

		const putSummary = (summary: ChannelSummary, own = false) => {
			if (!own && isFutureDated(summary)) return;
			if (isDeletedSummary(summary)) return;

			if (newerSummary(lastMessages[summary.channel], summary)) {
				summaries.put(summary.channel, summary);
			}
		};

		const summariesIn = (community: Did) => {
			return Object.entries(lastMessages).flatMap(([channel, summary]) =>
				summary && communityOfRef(channel as SpaceRef) === community
					? [[channel, summary.rkey] as const]
					: [],
			);
		};

		const anchorSummary = (summary: ChannelSummary, epoch?: string) => {
			const ref = summary.channel;

			if (epoch === undefined || isThreadSpace(ref) || tails.has(ref)) return;
			if (untrack(() => channels.get(ref)?.ready())) return;

			summaryAnchors.set(ref, { rkey: summary.rkey, epoch });
		};

		const loadSummaries = (community: Did, only?: SpaceRef): Promise<void> => {
			const epoch = currentEpoch();
			const before = only ? [] : untrack(() => summariesIn(community));

			return source.listChannelSummaries(community).then(
				(list) => {
					const seen = new Set<string>();

					for (const summary of list) {
						seen.add(summary.channel);

						if (only && summary.channel !== only) continue;
						if (isFutureDated(summary)) continue;
						if (isDeletedSummary(summary)) continue;

						anchorSummary(summary, epoch);

						if (only) summaries.put(summary.channel, summary);
						else putSummary(summary);
					}

					if (only && !seen.has(only)) summaries.remove(only);

					for (const [channel, rkey] of before) {
						if (seen.has(channel)) continue;

						if (untrack(() => lastMessages[channel]?.rkey) === rkey) {
							summaries.remove(channel);
						}
					}
				},
				(thrown: unknown) =>
					log.warn("channel summaries failed", {
						code: classifyThrown(thrown, { method: "channel.listSummaries" })
							.code,
					}),
			);
		};

		const syncViewer = (community: Did, viewerRoles?: readonly string[]) => {
			const list = roleLoads.get(community)?.value();

			if (!list) return;

			communities.update((views) =>
				views.map((view) =>
					view.did === community ? viewerFrom(view, list, viewerRoles) : view,
				),
			);
		};

		const viewerRolesIn = (community: Did) => {
			return untrack(() => communities.value())?.find(
				(view) => view.did === community,
			)?.viewer.roles;
		};

		const refetchCommunity = (community: Did) => {
			return source.getCommunity(community).then(
				(view) =>
					communities.update((list) =>
						list.map((entry) => (entry.did === community ? view : entry)),
					),
				(thrown: unknown) =>
					log.warn("community refetch failed", {
						code: classifyThrown(thrown, { method: "community.get" }).code,
					}),
			);
		};

		const invalidated = new Map<Did, Invalidation>();
		let invalidationTimer: ReturnType<typeof setTimeout> | undefined;

		const flushInvalidations = () => {
			invalidationTimer = undefined;

			const pending = [...invalidated];

			invalidated.clear();

			for (const [community, scope] of pending) {
				if (scope.community) void refetchCommunity(community);

				if (scope.roles) {
					void roleLoads
						.get(community)
						?.refresh()
						.then(() => syncViewer(community));
				}

				if (!scope.layout) continue;

				void categoryLoads.get(community)?.refresh();
				void channelLoads.get(community)?.refresh();

				if (!spaces.has(community)) continue;

				void loadSummaries(community);
				void loadUnread(community);
			}
		};

		const invalidate = (community: Did, scope: keyof Invalidation) => {
			const entry = invalidated.get(community) ?? {
				layout: false,
				roles: false,
				community: false,
			};

			entry[scope] = true;
			invalidated.set(community, entry);

			invalidationTimer ??= setTimeout(
				flushInvalidations,
				INVALIDATION_DELAY_MS,
			);
		};

		onCleanup(() => clearTimeout(invalidationTimer));

		source.subscribe((event) => {
			if (event.$type === "layoutInvalidatedEvent") {
				invalidate(event.community, "layout");

				return;
			}

			if (event.$type === "rolesInvalidatedEvent") {
				invalidate(event.community, "roles");

				return;
			}

			if (event.$type === "communityInvalidatedEvent") {
				invalidate(event.community, "community");

				return;
			}

			if (event.$type === "roleRemovedEvent") {
				const roles = roleLoads.get(event.community);

				if (!roles) return;

				roles.update((list) => withoutRole(list, event.rkey));

				memberLoads
					.get(event.community)
					?.update((list) => stripRole(list, event.rkey));

				syncViewer(event.community);

				return;
			}

			if (event.$type === "roleEvent") {
				const roles = roleLoads.get(event.community);

				if (!roles) return;

				if (event.event === "delete") {
					roles.update((list) => withoutRole(list, event.role.rkey));

					memberLoads
						.get(event.community)
						?.update((list) => stripRole(list, event.role.rkey));
				} else {
					roles.update((list) => upsertRole(list, event.role));
				}

				syncViewer(event.community);

				return;
			}

			if (event.$type === "memberRolesEvent") {
				memberLoads
					.get(event.community)
					?.update((list) =>
						list.map((member) =>
							member.actor.did === event.subject
								? { ...member, roles: event.roles }
								: member,
						),
					);

				if (event.subject === viewer.did) {
					const changed = !sameRoleSet(
						viewerRolesIn(event.community),
						event.roles,
					);

					syncViewer(event.community, event.roles);

					if (changed) invalidate(event.community, "layout");
				}

				return;
			}

			if (event.$type === "memberUpdateEvent") {
				const subject = event.member.actor.did;

				memberLoads
					.get(event.community)
					?.update((list) =>
						list.some((member) => member.actor.did === subject)
							? list.map((member) =>
									member.actor.did === subject ? event.member : member,
								)
							: [...list, event.member],
					);

				if (subject === viewer.did) {
					const changed = !sameRoleSet(
						viewerRolesIn(event.community),
						event.member.roles,
					);

					syncViewer(event.community, event.member.roles);
					applyViewer(event.member.actor);

					if (changed) invalidate(event.community, "layout");
				}
			}
		});

		const channels = new Map<SpaceRef, ChannelData>();

		const feedControls = new Map<
			SpaceRef,
			{
				ensureOpen: () => void;
				refresh: () => Promise<void>;
				refreshIfStale: () => Promise<void>;
				catchUp: () => Promise<void>;
				evict: () => void;
				adoptReadCursor: (cursor: string) => void;
			}
		>();

		const cache = options.cache;
		const recentFeeds = createLru<true>(MEMORY_WINDOW_COUNT);

		const presences = createRecordStore<Presence>(
			snapshot?.presence ? { ...snapshot.presence } : {},
		);

		const presence = presences.state;
		const seededPresence = new Set(Object.keys(snapshot?.presence ?? {}));
		const voiceTouchedAt = new Map<string, number>();

		const withVoice = (
			current: Presence,
			voice: VoiceState | undefined,
		): Presence => {
			const { voice: _previous, ...rest } = current;

			return voice ? { ...rest, voice } : rest;
		};

		persist(() => {
			const known: Record<string, Presence> = {};

			for (const did of Object.keys(presence)) {
				const entry = presence[did];

				if (entry) known[did] = entry;
			}

			spaceCache?.offerPresence(known);
		});

		const [speaking, setSpeaking] = createStore<Record<string, boolean>>({});

		const voiceRoster = createMemo(() => {
			const roster = new Map<string, Did[]>();

			for (const did of Object.keys(presence)) {
				const channel = presence[did]?.voice?.channel;

				if (!channel) continue;

				const entry = roster.get(channel);

				if (entry) entry.push(did as Did);
				else roster.set(channel, [did as Did]);
			}

			return roster;
		});

		const unreadStates = createRecordStore<Record<string, UnreadState>>(
			seededUnread(snapshot),
		);

		const unread = unreadStates.state;

		const setUnread = (community: Did, slug: string, state: UnreadState) => {
			return unreadStates.update(community, (entries) => ({
				...entries,
				[slug]: state,
			}));
		};

		const [viewing, setViewing] = createSignal<SpaceRef>();
		const clock = options.now ?? Date.now;
		const pendingChannels = createPendingChannels(clock);
		const threadOpenedAt = createRecordStore<number>();
		const holds = new Map<SpaceRef, { count: number; release: () => void }>();

		const holdChannel = (ref: SpaceRef): (() => void) => {
			const held = holds.get(ref);

			if (held) held.count += 1;
			else {
				const watching = watchesChannels(source);

				holds.set(ref, {
					count: 1,
					release: watching ? source.watchChannel(ref) : () => {},
				});

				if (watching) void feedControls.get(ref)?.refreshIfStale();
			}

			let holding = true;

			return () => {
				if (!holding) return;

				holding = false;

				const entry = holds.get(ref);

				if (!entry) return;

				entry.count -= 1;

				if (entry.count > 0) return;

				holds.delete(ref);
				entry.release();
			};
		};

		if (watchesChannels(source)) {
			createEffect(
				on(viewing, (ref) => {
					if (!ref) return;

					onCleanup(holdChannel(ref));
				}),
			);

			createEffect(
				on(
					() => (appVisible() ? viewing() : undefined),
					(ref) => {
						if (!ref) return;

						source.viewChannel(ref);
						onCleanup(() => source.viewChannel(undefined));
					},
				),
			);
		}

		if (reportsActivity(source)) trackActivity(() => source.markActive());

		const lastChannels = createRecordStore<string>();
		const [lastSpace, setLastSpace] = deviceString(DEVICE_KEYS.lastSpace);

		const lastChannel = (space: string) => {
			return (
				lastChannels.state[space] ?? readStored(DEVICE_KEYS.lastChannel(space))
			);
		};

		const setLastChannel = (space: string, channel: string) => {
			lastChannels.put(space, channel);
			setLastSpace(space);
			writeStored(DEVICE_KEYS.lastChannel(space), channel);
		};

		const rememberedThreads = new Map<string, RememberedThread>();

		const rememberedThread = (space: string) => {
			return rememberedThreads.get(space);
		};

		const rememberThread = (space: string, thread?: RememberedThread) => {
			if (thread) rememberedThreads.set(space, thread);
			else rememberedThreads.delete(space);
		};

		const typingListeners = new Map<SpaceRef, (did: Did) => void>();
		const typingStops = new Map<SpaceRef, (did: Did) => void>();
		const sentNonces = new Map<string, string>();
		const arrivals = createArrivalOrder();

		const outbox = createOutbox({
			source,
			queue: options.outbox?.queue,
			held: options.outbox?.held,
		});

		const outboxListeners = new Map<SpaceRef, (event: OutboxEvent) => void>();

		outbox.subscribe((event) => {
			const ref = channelOfOp(event.entry.op);

			if (ref) outboxListeners.get(ref)?.(event);
		});

		const writeFailureListeners = new Set<(failure: WriteFailure) => void>();

		const notifyWriteFailure = (failure: WriteFailure) => {
			for (const listener of [...writeFailureListeners]) listener(failure);
		};

		const reportWriteFailure = (
			kind: WriteFailure["kind"],
			thrown: unknown,
		) => {
			const code = classifyThrown(thrown, { method: `outbox.${kind}` }).code;

			notifyWriteFailure({ kind, code });
		};

		const reactionKeys = new Map<string, string>();

		const reactionKeyOf = (ref: SpaceRef, rkey: string, emoji: string) => {
			return `${ref}\n${rkey}\n${emoji}`;
		};

		const ownReactionOps = new Map<
			string,
			{ ops: number; timer?: ReturnType<typeof setTimeout> }
		>();

		const beginOwnReaction = (key: string) => {
			const current = ownReactionOps.get(key) ?? { ops: 0 };

			if (current.timer) clearTimeout(current.timer);

			ownReactionOps.set(key, { ops: current.ops + 1 });
		};

		const endOwnReaction = (key: string) => {
			const current = ownReactionOps.get(key);

			if (!current) return;

			const ops = current.ops - 1;

			if (ops > 0) {
				ownReactionOps.set(key, { ops });

				return;
			}

			const timer = setTimeout(() => {
				if (ownReactionOps.get(key)?.timer === timer) {
					ownReactionOps.delete(key);
				}
			}, OWN_REACTION_ECHO_MS);

			ownReactionOps.set(key, { ops: 0, timer });
		};

		const keepOwnReactions = (
			ref: SpaceRef,
			existing: MessageView,
			incoming: MessageView,
		): MessageView => {
			if (ownReactionOps.size === 0) return incoming;

			const prefix = reactionKeyOf(ref, incoming.rkey, "");
			const held = new Set<string>();

			for (const key of ownReactionOps.keys()) {
				if (key.startsWith(prefix)) held.add(key.slice(prefix.length));
			}

			if (held.size === 0) return incoming;

			const kept = new Map(
				existing.reactions
					.filter((reaction) => held.has(reaction.emoji))
					.map((reaction) => [reaction.emoji, reaction]),
			);

			const reactions = incoming.reactions.flatMap((reaction) => {
				if (!held.has(reaction.emoji)) return [reaction];

				const own = kept.get(reaction.emoji);

				kept.delete(reaction.emoji);

				return own ? [own] : [];
			});

			return { ...incoming, reactions: [...reactions, ...kept.values()] };
		};

		const messageListeners = new Map<SpaceRef, (event: LiveEvent) => boolean>();

		const notifications = createNotificationStore(source, (views, seen) => {
			const counts = new Map<SpaceRef, number>();

			for (const view of views) {
				if (view.thread || !isPingNotification(view)) continue;

				counts.set(view.channel, (counts.get(view.channel) ?? 0) + 1);
			}

			batch(() => {
				for (const [ref, count] of counts) {
					const community = communityOfRef(ref);
					const slug = skeyOf(ref);
					const current = unread[community]?.[slug];

					if (!current) continue;

					setUnread(community, slug, {
						...current,
						mentions: Math.max(0, current.mentions + (seen ? -count : count)),
					});
				}
			});
		});

		const jumps = createJumpRequests();
		const spaceNotifications = createSpaceNotificationPrefs(source.preferences);

		const communityOfRef = (ref: SpaceRef) => {
			return (spaceAuthority(ref) ?? "") as Did;
		};

		const onScreen = (ref: SpaceRef) => {
			return untrack(viewing) === ref && untrack(appVisible);
		};

		const unreadLoads = new Map<Did, Promise<void>>();

		const loadUnread = (community: Did): Promise<void> => {
			const load = source.listUnreadStatus(community).then(
				(statuses) => {
					const entries: Record<string, UnreadState> = {};

					for (const status of statuses) {
						const slug = skeyOf(status.channel);
						const key = readKey(community, slug);
						const local = readStates.get(key);
						const cursor = newerCursor(status.cursor, local?.cursor);
						const newest = lastMessages[status.channel]?.rkey;

						const readLocally =
							!!local &&
							!local.hasUnread &&
							cursor !== undefined &&
							cursor === local.cursor &&
							cursor !== status.cursor &&
							(newest === undefined || newest <= cursor);

						if (cursor) {
							feedControls.get(status.channel)?.adoptReadCursor(cursor);
						}

						readStates.set(key, {
							...(cursor ? { cursor } : {}),
							hasUnread: readLocally ? false : status.hasUnread,
						});

						entries[slug] = onScreen(status.channel)
							? {
									hasUnread: false,
									mentions: unread[community]?.[slug]?.mentions ?? 0,
								}
							: readLocally
								? { hasUnread: false, mentions: 0 }
								: {
										hasUnread: status.hasUnread,
										mentions: status.unreadMentions,
									};
					}

					unreadStates.put(community, entries);
				},
				(thrown: unknown) =>
					log.warn("unread status failed", {
						code: classifyThrown(thrown, { method: "unread.list" }).code,
					}),
			);

			unreadLoads.set(community, load);

			return load;
		};

		const knownReadState = (ref: SpaceRef) => {
			return readStates.get(readKey(communityOfRef(ref), skeyOf(ref)));
		};

		const readStateOf = (ref: SpaceRef): Promise<ReadState | undefined> => {
			const known = knownReadState(ref);

			if (known) return Promise.resolve(known);

			const community = communityOfRef(ref);

			return (unreadLoads.get(community) ?? loadUnread(community)).then(
				() =>
					knownReadState(ref) ??
					cachedReads.get(readKey(community, skeyOf(ref))),
			);
		};

		const noteRead = (ref: SpaceRef, cursor?: string) => {
			const key = readKey(communityOfRef(ref), skeyOf(ref));
			const current = readStates.get(key);

			const next =
				cursor && (!current?.cursor || cursor > current.cursor)
					? cursor
					: current?.cursor;

			readStates.set(key, {
				...(next ? { cursor: next } : {}),
				hasUnread: false,
			});
		};

		const readsOf = (community: Did) => {
			const prefix = `${community} `;
			const reads: Record<string, ReadState> = {};

			for (const known of [cachedReads, readStates]) {
				for (const [key, state] of known) {
					if (key.startsWith(prefix)) reads[key.slice(prefix.length)] = state;
				}
			}

			return Object.keys(reads).length > 0 ? reads : undefined;
		};

		let firstFeedShown: Promise<void> | undefined;
		let releaseFirstFeed: (() => void) | undefined;

		onCleanup(() => releaseFirstFeed?.());

		const afterFirstFeed = () => {
			if (firstFeedShown) return firstFeedShown;

			firstFeedShown = new Promise<void>((resolve) => {
				const timer = setTimeout(
					() => releaseFirstFeed?.(),
					CACHED_REFRESH_DELAY_MS,
				);

				createRoot((dispose) => {
					releaseFirstFeed = () => {
						releaseFirstFeed = undefined;
						clearTimeout(timer);
						dispose();
						resolve();
					};

					createEffect(() => {
						const ref = viewing();
						const feed = ref ? channels.get(ref) : undefined;

						if (feed?.ready()) releaseFirstFeed?.();
					});
				});
			});

			return firstFeedShown;
		};

		const foregroundWaits = new Map<Did, () => void>();

		createEffect(() => {
			const ref = viewing();

			if (!ref) return;

			const community = communityOfRef(ref);
			const wake = foregroundWaits.get(community);

			foregroundWaits.delete(community);
			wake?.();
		});

		const viewingCommunity = () => {
			const ref = untrack(viewing);

			return ref ? communityOfRef(ref) : undefined;
		};

		const backgroundGate = (community: Did) => {
			const foreground = new Promise<void>((resolve) => {
				foregroundWaits.set(community, resolve);
			});

			return Promise.race([foreground, afterFirstFeed()]);
		};

		const space = (community: CommunityView): SpaceData => {
			const existing = spaces.get(community.did);

			if (existing) return existing;

			const cached = snapshot?.spaces[community.did];
			const background = viewingCommunity() !== community.did;
			let gate: Promise<void> | undefined;

			const whenSeeded = <T>(seed: unknown, fetch: () => Promise<T>) => {
				if (!background || seed === undefined) return fetch;

				return () => {
					gate ??= backgroundGate(community.did);

					return gate.then(fetch);
				};
			};

			const categories = createLoad(
				whenSeeded(cached?.categories, () =>
					source
						.listCategories(community.did)
						.then((list) =>
							pendingChannels.overCategories(community.did, list),
						),
				),
				"category.list",
				cached?.categories,
			);

			const channelList = createLoad(
				whenSeeded(cached?.channels, () =>
					source
						.listChannels(community.did)
						.then((list) => pendingChannels.overChannels(community.did, list)),
				),
				"channel.list",
				cached?.channels,
			);

			for (const summary of cached?.summaries ?? []) putSummary(summary);

			for (const [slug, read] of Object.entries(cached?.reads ?? {})) {
				cachedReads.set(readKey(community.did, slug), read);
			}

			const summariesLoaded = whenSeeded(cached?.summaries, () =>
				loadSummaries(community.did),
			)();

			categoryLoads.set(community.did, categories);
			channelLoads.set(community.did, channelList);

			const roles = createLoad(
				whenSeeded(cached?.roles, () => source.listRoles(community.did)),
				"role.list",
				cached?.roles,
				{ replay: true },
			);

			roleLoads.set(community.did, roles);

			const members = createLazyLoad(
				async () => {
					const all: MemberView[] = [];
					const startedAt = clock();
					let cursor: string | undefined;

					do {
						const page = await source.listMembers(community.did, {
							limit: 100,
							cursor,
						});

						all.push(...page.items);
						cursor = page.cursor;
					} while (cursor);

					presences.putAll(
						all.flatMap((member) => {
							const did = member.actor.did;
							const current = member.actor.presence;
							const stale = seededPresence.delete(did);

							if (stale && !current) {
								presences.remove(did);
								voiceTouchedAt.delete(did);
							}

							return current && (stale || !untrack(() => presence[did]))
								? [[did, current] as const]
								: [];
						}),
					);

					reconcileVoice(community.did, all, startedAt);

					return all;
				},
				"member.list",
				cached?.members,
				{ replay: true },
			);

			memberLoads.set(community.did, members);
			memberStarts.set(community.did, members.start);

			const unreadLoaded = whenSeeded(
				cached?.reads,
				() => unreadLoads.get(community.did) ?? loadUnread(community.did),
			)();

			const [extrasReady, setExtrasReady] = createSignal(!!cached?.channels);

			void Promise.all([summariesLoaded, unreadLoaded]).then(() =>
				setExtrasReady(true),
			);

			const settled = (load: Load<unknown>) => {
				return load.value() !== undefined || !!load.error();
			};

			coreReady.set(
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
					memberIndex = new Map(
						list.map((member) => [member.actor.did, member]),
					);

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
				ban: removeWith(source.banMember),
				channelBySlug: (slug) =>
					layout().channels?.find((channel) => channelSlug(channel) === slug),
				isGuestChannel,
				unread: (slug) =>
					unread[community.did]?.[slug] ?? { hasUnread: false, mentions: 0 },
				totals: () => {
					if (spaceNotifications.isMuted(community.did)) {
						return { hasUnread: false, mentions: 0 };
					}

					const quietSlugs = new Set(
						(layout().channels ?? [])
							.filter(
								(channel) =>
									isVoiceChannel(channel) ||
									source.preferences.isMuted(muteSubjectOf(channel.space)),
							)
							.map(channelSlug),
					);

					const entries = Object.entries(unread[community.did] ?? {});

					return {
						hasUnread: entries.some(
							([slug, entry]) => entry.hasUnread && !quietSlugs.has(slug),
						),
						mentions: entries.reduce(
							(sum, [, entry]) => sum + entry.mentions,
							0,
						),
					};
				},
			};

			spaces.set(community.did, data);

			let layoutSeen = !!cached?.channels?.length;

			persist(() => {
				const channels = channelList.value();

				if (channels?.length) layoutSeen = true;

				const layout = layoutSeen
					? { categories: categories.value(), channels }
					: {};

				const patch = {
					...layout,
					roles: roles.value(),
					members: members.peek?.(),
					unread: Object.fromEntries(
						Object.entries(unread[community.did] ?? {}).map(([slug, state]) => [
							slug,
							{ hasUnread: state.hasUnread, mentions: state.mentions },
						]),
					),
					reads: readsOf(community.did),
				};

				spaceCache?.offerSpace(community.did, patch);
			});

			persist(() => {
				const list = channelList.value();

				if (!list) return;

				const summaries = list.flatMap((channel) => {
					const summary = lastMessages[channel.space];

					return summary ? [summary] : [];
				});

				spaceCache?.offerSpace(community.did, { summaries });
			});

			return data;
		};

		const markChannelUnread = (ref: SpaceRef, mentions = 0) => {
			const community = communityOfRef(ref);
			const slug = skeyOf(ref);

			const current = unread[community]?.[slug] ?? {
				hasUnread: false,
				mentions: 0,
			};

			setUnread(community, slug, {
				hasUnread: true,
				mentions: current.mentions + mentions,
			});

			const key = readKey(community, slug);
			const known = readStates.get(key);

			if (known) readStates.set(key, { ...known, hasUnread: true });
		};

		const markUnread = (message: MessageView) => {
			const ref = message.channel;

			if (viewing() === ref) return;
			if (message.author.did === viewer.did) return;

			markChannelUnread(ref);
		};

		const countedNotifications = new Set<string>();

		source.subscribe((event) => {
			if (event.$type !== "notificationEvent") return;

			const view = event.notification;

			if (view.seenAt || view.author?.did === viewer.did) return;
			if (view.author && source.preferences.isBlocked(view.author.did)) return;
			if (countedNotifications.has(view.id)) return;

			countedNotifications.add(view.id);

			const ref = view.channel as SpaceRef;
			const mentions = !view.thread && isPingNotification(view) ? 1 : 0;
			const target = (view.thread as SpaceRef | undefined) ?? ref;

			if (viewing() !== target) {
				markChannelUnread(target, mentions);

				return;
			}

			const community = communityOfRef(ref);
			const slug = skeyOf(ref);
			const state = unread[community]?.[slug];

			if (mentions) {
				setUnread(community, slug, {
					hasUnread: !!state?.hasUnread,
					mentions: (state?.mentions ?? 0) + mentions,
				});
			}

			if (untrack(appVisible)) {
				void notifications.markRead([view.id]).catch(() => {});
			}
		});

		const threadLoads = new Map<SpaceRef, MutableLoad<ThreadView[]>>();

		const threadsOf = (ref: SpaceRef): Load<ThreadView[]> => {
			const existing = threadLoads.get(ref);

			if (existing) return existing;

			const community = communityOfRef(ref);

			const created = createLazyLoad(
				() =>
					source.listThreads(ref).then((list) =>
						list
							.map((entry) => withoutFutureActivity(entry))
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
			);

			threadLoads.set(ref, created);

			persist(() => {
				const list = created.peek?.();

				if (list) spaceCache?.offerThreads(community, ref, list);
			});

			return created;
		};

		const markThreadSeen = (space: SpaceRef) => {
			const community = communityOfRef(space);
			const slug = skeyOf(space);
			const live = unread[community]?.[slug];

			if (live?.hasUnread) {
				setUnread(community, slug, { ...live, hasUnread: false });
			}

			for (const load of threadLoads.values()) {
				load.update((list) =>
					list.some((entry) => entry.space === space && entry.viewer.hasUnread)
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

		const channelLoads = new Map<Did, MutableLoad<ChannelView[]>>();
		const categoryLoads = new Map<Did, MutableLoad<CategoryView[]>>();

		const upsertThread = (thread: ThreadView) => {
			for (const [parent, load] of threadLoads) {
				if (parent === thread.channel) continue;

				load.update((list) =>
					list.some((entry) => entry.space === thread.space)
						? list.filter((entry) => entry.space !== thread.space)
						: list,
				);
			}

			threadLoads.get(thread.channel)?.update((list) => {
				const index = list.findIndex((entry) => entry.space === thread.space);

				if (index < 0) return [...list, withoutFutureActivity(thread)];

				const next = [...list];

				next[index] = withoutFutureActivity(thread, list[index]);

				return next;
			});
		};

		const removeThread = (thread: ThreadView) => {
			return threadLoads
				.get(thread.channel)
				?.update((list) =>
					list.filter((entry) => entry.space !== thread.space),
				);
		};

		source.subscribe((event) => {
			if (event.$type === "threadRemovedEvent") {
				const drop = (list: ThreadView[]) => {
					return list.some((entry) => entry.space === event.space)
						? list.filter((entry) => entry.space !== event.space)
						: list;
				};

				const known = event.channel && threadLoads.get(event.channel);

				if (known) known.update(drop);
				else for (const load of threadLoads.values()) load.update(drop);

				return;
			}

			if (event.$type !== "threadEvent") return;

			if (event.event === "delete") removeThread(event.thread);
			else upsertThread(event.thread);
		});

		const applyReadCursors = (
			community: Did,
			cursors: readonly { channel: string; cursor: string }[],
		) => {
			const refs = new Map<string, SpaceRef>();

			for (const channel of untrack(
				() => channelLoads.get(community)?.value() ?? [],
			)) {
				refs.set(channelSlug(channel), channel.space);
			}

			const staleThreads = new Set<MutableLoad<ThreadView[]>>();
			let staleChannels = false;

			batch(() => {
				for (const { channel: slug, cursor } of cursors) {
					const key = readKey(community, slug);
					const known = readStates.get(key);
					const latest = refs.get(slug);
					const newest = latest ? lastMessages[latest]?.rkey : undefined;

					if (known && (!known.cursor || cursor > known.cursor)) {
						readStates.set(key, {
							cursor,
							hasUnread: known.hasUnread && (!newest || newest > cursor),
						});
					}

					const state = unread[community]?.[slug];

					if (state?.hasUnread) {
						const ref = refs.get(slug);
						const last = ref ? lastMessages[ref]?.rkey : undefined;

						if (last === undefined) staleChannels = true;
						else if (cursor >= last) {
							setUnread(community, slug, {
								...state,
								hasUnread: false,
								mentions: 0,
							});
						}
					}

					if (latest) {
						notifications.adoptRead(latest, cursor);
						feedControls.get(latest)?.adoptReadCursor(cursor);
					}

					for (const load of threadLoads.values()) {
						const unreadThread = load
							.peek?.()
							?.some(
								(entry) =>
									entry.viewer.hasUnread &&
									communityOfRef(entry.space) === community &&
									skeyOf(entry.space) === slug,
							);

						if (unreadThread) staleThreads.add(load);
					}
				}
			});

			for (const load of staleThreads) void load.refresh();

			if (staleChannels) void loadUnread(community);
		};

		source.subscribe((event) => {
			if (event.$type === "readCursorEvent") {
				applyReadCursors(event.community, event.cursors);
			}
		});

		const findThread = (ref: SpaceRef) => {
			for (const load of threadLoads.values()) {
				const hit = load.value()?.find((entry) => entry.space === ref);

				if (hit) return hit;
			}

			return undefined;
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

		const anchorLoads = new Map<
			SpaceRef,
			Promise<ThreadView["anchorMessage"]>
		>();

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

		const threadMemberLoads = new Map<SpaceRef, MutableLoad<Did[]>>();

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

		const threadActions = {
			find: findThread,
			openedAt: (ref: SpaceRef) => threadOpenedAt.get(ref),
			anchorMessage: anchorMessageOf,
			rename: (thread: ThreadView, name: string) =>
				patchThread(thread, { ...thread, name: name.trim() }, () =>
					source.updateThread({ thread: thread.space, name: name.trim() }),
				),
			setClosed: (thread: ThreadView, closed: boolean) =>
				patchThread(
					thread,
					{
						...thread,
						closedAt: closed
							? (new Date().toISOString() as ThreadView["closedAt"])
							: undefined,
					},
					() => source.updateThread({ thread: thread.space, closed }),
				),
			setLocked: (thread: ThreadView, locked: boolean) =>
				patchThread(thread, { ...thread, locked: locked || undefined }, () =>
					source.updateThread({ thread: thread.space, locked }),
				),
			follow: async (thread: ThreadView, follow: boolean) => {
				if (follow) addThreadMember(thread.space, viewer.did);

				const wasLeft = source.preferences.leftAt(thread.space) !== undefined;

				void source.preferences.setLeft(thread.space, !follow);

				if (!follow && !thread.viewer.following) return;

				try {
					await patchThread(
						thread,
						{ ...thread, viewer: { ...thread.viewer, following: follow } },
						() => source.followThread({ thread: thread.space, follow }),
					);
				} catch (error) {
					void source.preferences.setLeft(thread.space, wasLeft);

					throw error;
				}

				void threadMemberLoads.get(thread.space)?.refresh();
			},
			leftAt: (ref: SpaceRef) => source.preferences.leftAt(ref),
			markRead: (thread: ThreadView) => {
				const ids = notifications
					.items()
					.filter((entry) => entry.thread === thread.space && !entry.seenAt)
					.map((entry) => entry.id);

				if (ids.length) void notifications.markRead(ids).catch(() => {});

				channels.get(thread.space)?.clearUnreadMarker();

				return patchThread(
					thread,
					{
						...thread,
						viewer: { ...thread.viewer, hasUnread: false, unreadMentions: 0 },
					},
					() => source.markRead(thread.space),
				);
			},
			remove: async (thread: ThreadView) => {
				removeThread(thread);

				try {
					await outbox.enqueue({ t: "deleteThread", thread: thread.space })
						.settled;
				} catch (error) {
					upsertThread(thread);

					throw error;
				}
			},
			repoint: async (thread: ThreadView, target: SpaceRef) => {
				const moved = { ...thread, channel: target };

				removeThread(thread);
				upsertThread(moved);

				try {
					upsertThread(
						await source.repoint({ thread: thread.space, channel: target }),
					);
				} catch (error) {
					removeThread(moved);
					upsertThread(thread);

					throw error;
				}
			},
		};

		const autoFollowing = new Set<SpaceRef>();

		const autoFollow = (ref: SpaceRef, lookup: boolean) => {
			if (autoFollowing.has(ref)) return;

			const known = untrack(() => findThread(ref));

			if (known?.viewer.following) return;
			if (!known && !lookup) return;

			autoFollowing.add(ref);

			const resolved = known ? Promise.resolve(known) : source.getThread(ref);

			void resolved
				.then((thread) =>
					thread.viewer.following
						? undefined
						: threadActions.follow(thread, true),
				)
				.catch((thrown: unknown) => {
					const failure = classifyThrown(thrown, {
						method: "thread.autoFollow",
					});

					log.warn("thread auto-follow failed", { code: failure.code });
				})
				.finally(() => autoFollowing.delete(ref));
		};

		outbox.subscribe((event) => {
			if (event.type !== "sent" || event.entry.op.t !== "send") return;

			void source.preferences.setLeft(event.entry.op.channel, false);
			autoFollow(event.entry.op.channel, false);
		});

		source.subscribe((event) => {
			if (event.$type !== "notificationEvent") return;

			const view = event.notification;

			if (!view.thread || !isPingNotification(view)) return;
			if (view.author?.did === viewer.did) return;
			if (view.author && source.preferences.isBlocked(view.author.did)) return;

			void source.preferences.setLeft(view.thread, false);
			autoFollow(view.thread, true);
		});

		const forgetLive = (match: (ref: SpaceRef) => boolean) => {
			tails.dropWhere(match);

			for (const ref of [...summaryAnchors.keys()]) {
				if (match(ref)) summaryAnchors.delete(ref);
			}
		};

		const dropChannel = (community: Did, space: SpaceRef) => {
			cache?.forget(space);
			forgetLive((ref) => sameChannel(ref, space));
			readStates.delete(readKey(community, skeyOf(space)));

			channelLoads
				.get(community)
				?.update((list) =>
					list.filter((entry) => !sameChannel(entry.space, space)),
				);

			categoryLoads.get(community)?.update((list) =>
				list.map((category) =>
					category.channels.some((entry) => sameChannel(entry.space, space))
						? {
								...category,
								channels: category.channels.filter(
									(entry) => !sameChannel(entry.space, space),
								),
							}
						: category,
				),
			);
		};

		const withChannel = (community: Did, view: ChannelView, add: boolean) => {
			channelLoads.get(community)?.update((list) => {
				const rest = list.filter(
					(entry) => !sameChannel(entry.space, view.space),
				);

				return add ? [...rest, view] : rest;
			});

			categoryLoads.get(community)?.update((list) =>
				list.map((category) => {
					const rest = category.channels.filter(
						(entry) => !sameChannel(entry.space, view.space),
					);

					const channels =
						add && view.category === category.rkey ? [...rest, view] : rest;

					return channels.length === category.channels.length &&
						channels.every((entry, index) => entry === category.channels[index])
						? category
						: { ...category, channels };
				}),
			);
		};

		const reorderLooseChannels = async (community: Did, channels: string[]) => {
			const load = channelLoads.get(community);

			const previous = (load?.value() ?? [])
				.filter((entry) => !entry.category)
				.map((entry) => skeyOf(entry.space));

			const sortLoose = (order: readonly string[]) => {
				const keys = new Set(order);

				load?.update((list) => {
					const sorted = inOrder(
						list.filter((entry) => keys.has(skeyOf(entry.space))),
						order,
						(entry) => skeyOf(entry.space),
					);

					let next = 0;

					return list.map((entry) =>
						keys.has(skeyOf(entry.space)) ? (sorted[next++] ?? entry) : entry,
					);
				});
			};

			sortLoose(channels);

			try {
				await source.reorderChannels({ community, channels });
			} catch (error) {
				sortLoose(previous);

				throw error;
			}
		};

		const patchChannel = (community: Did, view: ChannelView) => {
			channelLoads
				.get(community)
				?.update((list) =>
					list.some((entry) => sameChannel(entry.space, view.space))
						? list.map((entry) =>
								sameChannel(entry.space, view.space) ? view : entry,
							)
						: [...list, view],
				);

			categoryLoads.get(community)?.update((list) =>
				list.map((category) => {
					const index = category.channels.findIndex((entry) =>
						sameChannel(entry.space, view.space),
					);

					const belongs = view.category === category.rkey;

					if (index === -1) {
						return belongs
							? { ...category, channels: [...category.channels, view] }
							: category;
					}

					const channels = belongs
						? category.channels.map((entry, at) =>
								at === index ? view : entry,
							)
						: category.channels.filter((_, at) => at !== index);

					return { ...category, channels };
				}),
			);
		};

		const withCategory = (
			community: Did,
			view: CategoryView,
			event: "create" | "update" | "delete",
		) => {
			return categoryLoads.get(community)?.update((list) => {
				if (event === "delete") {
					return list.filter((entry) => entry.rkey !== view.rkey);
				}

				if (!list.some((entry) => entry.rkey === view.rkey)) {
					return [...list, { ...view, channels: [...view.channels] }];
				}

				return list.map((entry) =>
					entry.rkey === view.rkey
						? { ...entry, ...view, channels: [...view.channels] }
						: entry,
				);
			});
		};

		source.subscribe((event) => {
			if (event.$type === "categoryRemovedEvent") {
				categoryLoads
					.get(event.community)
					?.update((list) => list.filter((entry) => entry.rkey !== event.rkey));

				return;
			}

			if (event.$type === "channelRemovedEvent") {
				pendingChannels.forget(event.community, event.channel);
				dropChannel(event.community, event.channel);

				return;
			}

			if (event.$type === "categoryEvent") {
				withCategory(event.community, event.category, event.event);

				return;
			}

			if (event.$type !== "channelEvent") return;

			if (event.event === "update") {
				patchChannel(event.community, event.channel);

				return;
			}

			if (event.event !== "create") {
				pendingChannels.forget(event.community, event.channel.space);
			}

			withChannel(event.community, event.channel, event.event === "create");
		});

		const channelActions = {
			duplicate: async (view: ChannelView) => {
				const community = communityOfRef(view.space);
				const base = view.name.slice(0, 27);

				const created = await source.createChannel({
					community,
					type: view.type,
					name: `${base}-copy`,
					category: view.category,
					description: view.description,
					...(view.permissionOverrides?.length
						? { permissionOverrides: view.permissionOverrides }
						: {}),
				});

				pendingChannels.remember(community, created.space, created);
				withChannel(community, created, true);

				return created;
			},
			remove: async (view: ChannelView) => {
				const community = communityOfRef(view.space);

				pendingChannels.remember(community, view.space, undefined);
				withChannel(community, view, false);

				try {
					await source.deleteChannel({ channel: view.space });
				} catch (error) {
					pendingChannels.forget(community, view.space);
					withChannel(community, view, true);

					throw error;
				}
			},
			create: async (input: CreateChannelInput) => {
				const view = await source.createChannel(input);

				pendingChannels.remember(input.community, view.space, view);
				withChannel(input.community, view, true);

				return view;
			},
			update: async (input: UpdateChannelInput) => {
				const view = await source.updateChannel(input);
				const community = communityOfRef(view.space);

				pendingChannels.remember(community, view.space, view);
				patchChannel(community, view);

				return view;
			},
			reorder: async (
				community: Did,
				category: string | undefined,
				channels: string[],
			) => {
				if (category === undefined) {
					await reorderLooseChannels(community, channels);

					return;
				}

				const load = categoryLoads.get(community);

				const previous = (load?.value() ?? [])
					.find((entry) => entry.rkey === category)
					?.channels.map((entry) => skeyOf(entry.space));

				const sortChannels = (order: readonly string[]) => {
					return load?.update((list) =>
						list.map((entry) =>
							entry.rkey === category
								? {
										...entry,
										channels: inOrder(entry.channels, order, (channel) =>
											skeyOf(channel.space),
										),
									}
								: entry,
						),
					);
				};

				sortChannels(channels);

				try {
					await source.reorderChannels({ community, category, channels });
				} catch (error) {
					if (previous) sortChannels(previous);

					throw error;
				}
			},
		};

		const categoryActions = {
			create: async (
				community: Did,
				name: string,
				permissions: CategoryOverrides = {},
			) => {
				const view = await source.createCategory({
					community,
					name,
					...permissions,
				});

				withCategory(community, view, "create");

				return view;
			},
			update: async (
				community: Did,
				category: string,
				changes: { name?: string } & CategoryOverrides,
			) => {
				const view = await source.updateCategory({
					community,
					category,
					...changes,
				});

				withCategory(community, view, "update");

				return view;
			},
			rename: async (community: Did, category: string, name: string) => {
				const view = await source.updateCategory({ community, category, name });

				withCategory(community, view, "update");

				return view;
			},
			remove: async (community: Did, category: CategoryView) => {
				await source.deleteCategory({ community, category: category.rkey });
				withCategory(community, category, "delete");
			},
			reorder: async (community: Did, categories: string[]) => {
				const load = categoryLoads.get(community);
				const previous = (load?.value() ?? []).map((entry) => entry.rkey);

				const sortCategories = (order: readonly string[]) => {
					return load?.update((list) =>
						inOrder(list, order, (entry) => entry.rkey),
					);
				};

				sortCategories(categories);

				try {
					await source.reorderCategories({ community, categories });
				} catch (error) {
					sortCategories(previous);

					throw error;
				}
			},
		};

		const unseenInCommunity = (community: Did) => {
			return notifications
				.items()
				.filter(
					(entry) =>
						!entry.seenAt && communityOfRef(entry.channel) === community,
				)
				.map((entry) => entry.id);
		};

		const dropCommunity = (community: Did) => {
			batch(() => {
				communities.update((list) =>
					list.filter((entry) => entry.did !== community),
				);

				cache?.forgetCommunity(community);
				forgetLive((ref) => communityOfRef(ref) === community);

				for (const key of [...readStates.keys()]) {
					if (key.startsWith(`${community} `)) readStates.delete(key);
				}

				unreadLoads.delete(community);
				spaceCache?.forgetCommunity(community);
			});

			const ids = unseenInCommunity(community);

			if (ids.length) void notifications.markRead(ids).catch(() => {});
		};

		const forgetRemoved = (community: Did) => {
			dropCommunity(community);
			void source.forgetCommunity({ community }).catch(() => {});
		};

		const refreshedForNotification = new Set<string>();

		source.subscribe((event) => {
			if (event.$type !== "notificationEvent") return;

			const community = event.notification.community;
			const listed = untrack(loadedCommunities.value);

			if (!listed || refreshedForNotification.has(community)) return;
			if (listed.some((entry) => entry.did === community)) return;

			refreshedForNotification.add(community);
			void communities.refresh();
		});

		source.subscribe((event) => {
			if (event.$type === "memberJoinEvent") {
				if (event.member.actor.did === viewer.did) {
					void communities.refresh();

					return;
				}

				const joined = event.member.actor;

				invalidate(event.community, "community");

				if (joined.presence && !untrack(() => presence[joined.did])) {
					seededPresence.delete(joined.did);
					presences.put(joined.did, joined.presence);
				}

				memberLoads
					.get(event.community)
					?.update((list) =>
						list.some((entry) => entry.actor.did === joined.did)
							? list
							: [...list, event.member],
					);

				return;
			}

			if (event.$type === "memberLeaveEvent") {
				if (event.subject === viewer.did) {
					forgetRemoved(event.community);

					return;
				}

				invalidate(event.community, "community");

				memberLoads
					.get(event.community)
					?.update((list) =>
						list.filter((entry) => entry.actor.did !== event.subject),
					);

				return;
			}

			if (event.$type === "communityRemovedEvent") {
				forgetRemoved(event.community);

				return;
			}

			if (event.$type !== "communityEvent") return;

			const view = event.community;

			if (event.event === "delete") {
				forgetRemoved(view.did);

				return;
			}

			communities.update((list) =>
				list.some((entry) => entry.did === view.did)
					? list.map((entry) => (entry.did === view.did ? view : entry))
					: event.event === "create"
						? [...list, view]
						: list,
			);
		});

		const communityActions = {
			update: (input: UpdateCommunityInput) => source.updateCommunity(input),
			setImage: async (
				community: Did,
				kind: CommunityImageKind,
				file: File | null,
				onProgress?: (fraction: number) => void,
			) => {
				const view = file
					? await source.putCommunityImage({
							community,
							kind,
							file,
							onProgress,
						})
					: await source.deleteCommunityImage({ community, kind });

				communities.update((list) =>
					list.map((entry) => (entry.did === community ? view : entry)),
				);

				return view;
			},
			remove: async (community: Did) => {
				await source.deleteCommunity({ community });
				dropCommunity(community);
			},
			leave: async (community: Did) => {
				await source.leaveCommunity({ community });
				dropCommunity(community);
			},
			leaveUnreachable: async (community: Did) => {
				try {
					await source.leaveCommunity({ community });
				} catch (error) {
					const { code } = classifyThrown(error);

					if (!LEAVE_LOCALLY_CODES.has(code)) throw error;

					log.info("leaving an unreachable Space locally", { code });
					await source.forgetCommunity({ community });
				}

				dropCommunity(community);
			},
			transferOwnership: async (community: Did, subject: Did) => {
				const result = await source.transferOwnership({ community, subject });

				try {
					const view = await source.getCommunity(community);

					communities.update((list) =>
						list.map((entry) => (entry.did === community ? view : entry)),
					);
				} catch (error) {
					log.warn("community refresh after transfer failed", {
						code: classifyThrown(error).code,
					});
				}

				return result;
			},
			markRead: async (community: Did) => {
				const views =
					channelLoads.get(community)?.value() ??
					(await source.listChannels(community));

				for (const view of views) {
					if (isVoiceChannel(view)) continue;

					const feed = channels.get(view.space);

					feed?.markRead();
					feed?.clearUnreadMarker();

					const slug = skeyOf(view.space);

					noteRead(view.space);

					if (unread[community]?.[slug]?.hasUnread) {
						setUnread(community, slug, {
							...unread[community][slug],
							hasUnread: false,
						});
					}

					void source.markRead(view.space).catch(() => {});
				}

				const ids = unseenInCommunity(community);

				if (ids.length) await notifications.markRead(ids);
			},
		};

		const touchFeed = (ref: SpaceRef) => {
			for (const key of recentFeeds.remember(ref, true)) {
				const evicted = key as SpaceRef;

				if (holds.has(evicted) || viewing() === evicted) {
					recentFeeds.remember(evicted, true);

					continue;
				}

				feedControls.get(evicted)?.evict();
			}
		};

		const newestSince = async (ref: SpaceRef, newestKnown?: string) => {
			const items: MessageView[] = [];
			let next: string | undefined;
			let pages = 0;

			do {
				const page = await source.listMessages({
					channel: ref,
					limit: PAGE_SIZE,
					cursor: next,
				});

				items.push(...page.items);
				next = page.cursor;
				pages += 1;

				const oldest = oldestRkey(page.items);

				if (!newestKnown || !oldest || oldest <= newestKnown) break;
			} while (next && pages < CATCH_UP_PAGES);

			return next ? { items, cursor: next } : { items };
		};

		const channel = (ref: SpaceRef): ChannelData => {
			const existing = channels.get(ref);

			if (existing) {
				feedControls.get(ref)?.ensureOpen();

				return existing;
			}

			const [storedMessages, setMessageList] = createSignal<
				readonly MessageView[]
			>([]);

			const messages = withQueuedWrites(
				storedMessages,
				outbox.entries,
				ref,
				viewer.did,
			);

			const shownMessages = withArrivalOrder(messages, arrivals, ref);
			const [pending, setPending] = createSignal<readonly PendingMessage[]>([]);
			const [ready, setReady] = createSignal(false);
			const [confirmed, setConfirmed] = createSignal(false);
			const [openError, setOpenError] = createSignal<ColibriError>();
			let opening = false;
			let attempt: { started: number; promise: Promise<void> } | undefined;

			const track = (
				run: (isCurrent: () => boolean) => Promise<void>,
			): Promise<void> => {
				const entry = {
					started: Date.now(),
					promise: Promise.resolve(),
				};

				const isCurrent = () => {
					return attempt === entry;
				};

				attempt = entry;
				opening = true;

				entry.promise = run(isCurrent).finally(() => {
					if (!isCurrent()) return;

					attempt = undefined;
					opening = false;
				});

				return entry.promise;
			};

			const [cursor, setCursor] = createSignal<string>();
			const [loadingOlder, setLoadingOlder] = createSignal(false);
			const [unreadAfter, setUnreadAfter] = createSignal<string>();
			const [gap, setGap] = createSignal<FeedGap>();
			const [loadingNewer, setLoadingNewer] = createSignal(false);
			const [typingSet, setTypingSet] = createSignal<readonly Did[]>([]);
			const typingTimers = new Map<Did, ReturnType<typeof setTimeout>>();
			const community = communityOfRef(ref);
			let readThrough: string | undefined;
			let confirmedEpoch: string | undefined;
			let provisionalFrom: string | undefined;
			let predecessor: string | undefined;
			const threads = threadsOf(ref);

			const remember = () => {
				if (!cache || !ready()) return;

				const held = gap();
				const next = held ? held.cursor : cursor();

				cache.offer(ref, held ? held.latest : messages(), {
					cursor: next,
					hasMore: !!next,
					readCursor: readThrough,
				});
			};

			const editLatest = (
				change: (latest: readonly MessageView[]) => readonly MessageView[],
			) => {
				const held = untrack(gap);

				if (!held) return;

				setGap({ ...held, latest: change(held.latest) });
				remember();
			};

			const discardedSends = new Map<string, "waiting" | "retracting">();

			const withoutDiscarded = (list: readonly MessageView[]) => {
				return discardedSends.size > 0 &&
					list.some((message) => discardedSends.has(message.rkey))
					? list.filter((message) => !discardedSends.has(message.rkey))
					: list;
			};

			const setMessages = (
				next:
					| readonly MessageView[]
					| ((current: readonly MessageView[]) => readonly MessageView[]),
			) => {
				setMessageList((current) =>
					withoutDiscarded(typeof next === "function" ? next(current) : next),
				);

				remember();
			};

			const paint = (window: {
				messages: MessageView[];
				cursor?: string;
				readCursor?: string;
			}) => {
				return batch(() => {
					predecessor = undefined;
					setMessageList(window.messages);
					setCursor(window.cursor);

					readThrough = newerCursor(
						window.readCursor,
						knownReadState(ref)?.cursor,
						readThrough,
					);

					setReady(true);
				});
			};

			const covers = (list: readonly MessageView[], after?: string) => {
				const target = jumps.peek(ref);

				if (target && !list.some((message) => message.rkey === target)) {
					return false;
				}

				if (!untrack(() => unread[community]?.[skeyOf(ref)]?.hasUnread)) {
					return true;
				}

				const through = knownReadState(ref)?.cursor;
				const floor = after ?? list[0]?.rkey;

				return !!through && !!floor && through >= floor;
			};

			const paintFromTail = (window?: {
				messages: readonly MessageView[];
				cursor?: string;
				readCursor?: string;
			}): "continuous" | "provisional" | undefined => {
				const tail = tails.peek(ref);
				const latest = tail?.messages ?? [];
				const first = latest[0];

				if (!tail || !first) return undefined;

				const epoch = currentEpoch();

				const continuous =
					!isThreadSpace(ref) && epoch !== undefined && tail.epoch === epoch;

				const stored = window?.messages ?? [];
				const storedNewest = stored.at(-1)?.rkey;
				const overlaps = !!storedNewest && storedNewest >= first.rkey;
				const target = jumps.peek(ref);

				const targetInTail =
					!!target && latest.some((message) => message.rkey === target);

				const held: FeedGap | undefined =
					storedNewest && !overlaps && !continuous && !targetInTail
						? { after: storedNewest, latest, cursor: tail.cursor }
						: undefined;

				const list = overlaps
					? mergeByRkey(stored, latest)
					: held
						? stored.slice()
						: latest.slice();

				const after = overlaps || held ? undefined : tail.after;

				if (!targetInTail && !covers(list, after)) return undefined;

				tails.take(ref);
				summaryAnchors.delete(ref);

				batch(() => {
					setGap(held);
					setMessageList(list);
					setCursor(overlaps || held ? window?.cursor : tail.cursor);
					setUnreadAfter(undefined);

					readThrough = newerCursor(
						knownReadState(ref)?.cursor,
						window?.readCursor,
						readThrough,
					);

					setReady(true);
				});

				confirmedEpoch = continuous ? epoch : undefined;
				provisionalFrom = continuous ? undefined : first.rkey;
				predecessor = after;

				if (continuous) setConfirmed(true);

				remember();

				return continuous ? "continuous" : "provisional";
			};

			const paintFromMemory = () => {
				const remembered = cache?.recall(ref);
				const outcome = paintFromTail(remembered);

				if (!outcome && remembered) paint(remembered);

				return outcome;
			};

			const painted = paintFromMemory();

			const refreshFromNetwork = async (keepPlace = false) => {
				const held = untrack(gap);
				const patchy = provisionalFrom;

				const newestKnown = patchy
					? undefined
					: (held ? held.latest : untrack(messages)).at(-1)?.rkey;

				const knownBefore = new Set(
					[...untrack(messages), ...(held?.latest ?? [])].map(
						(message) => message.rkey,
					),
				);

				const keepArrived = (
					list: readonly MessageView[],
					merged: MessageView[],
				) => {
					const kept = new Set(merged.map((message) => message.rkey));

					const arrived = list.filter(
						(message) =>
							!knownBefore.has(message.rkey) && !kept.has(message.rkey),
					);

					for (const message of arrived) arrivals.arrive(ref, message.rkey);

					return arrived.length > 0 ? insertSorted(merged, arrived) : merged;
				};

				const fetched = await newestSince(ref, newestKnown);

				const page = {
					...fetched,
					items: withoutDiscarded(fetched.items) as MessageView[],
				};

				readThrough = newerCursor(knownReadState(ref)?.cursor, readThrough);
				provisionalFrom = undefined;

				const replaces =
					!!patchy && !!page.cursor && (oldestRkey(page.items) ?? "") > patchy;

				if (replaces) predecessor = undefined;

				const refreshed = (
					list: readonly MessageView[],
					cachedCursor: string | undefined,
				) => {
					return replaces
						? { messages: [...page.items].sort(byRkey), cursor: page.cursor }
						: refreshMessageWindow(list, page, {
								pageSize: PAGE_SIZE,
								cachedCursor,
							});
				};

				const current = untrack(gap);

				if (current) {
					const merged = refreshed(current.latest, current.cursor);

					setGap({
						after: current.after,
						latest: keepArrived(current.latest, merged.messages),
						cursor: merged.cursor,
					});

					remember();

					return;
				}

				const newest = untrack(messages).at(-1)?.rkey;

				if (keepPlace && newest && isBehind(newest, page)) {
					setGap({
						after: newest,
						latest: [...page.items].sort(byRkey),
						cursor: page.cursor,
					});

					remember();

					return;
				}

				const live = untrack(messages);
				const merged = refreshed(live, untrack(cursor));

				batch(() => {
					setCursor(merged.cursor);
					setMessages(keepArrived(live, merged.messages));
				});
			};

			const open = async (): Promise<boolean> => {
				if (!untrack(ready) && cache) {
					const stored = await cache.read(ref);

					if (stored && !untrack(ready)) {
						const outcome = paintFromTail(stored);

						if (outcome === "continuous") return true;
						if (!outcome) paint(stored);
					}
				}

				if (untrack(ready) && untrack(messages).length > 0) {
					await refreshFromNetwork();

					return false;
				}

				const target = jumps.peek(ref);
				const position = readStateOf(ref);

				const aroundPageOf = (rkey: string | undefined) => {
					return rkey
						? source.listMessages({
								channel: ref,
								limit: PAGE_SIZE,
								around: rkey,
							})
						: undefined;
				};

				const [latestPage, aroundPage, status] = await Promise.all([
					source.listMessages({ channel: ref, limit: PAGE_SIZE }),
					target
						? aroundPageOf(target)
						: position.then((state) =>
								aroundPageOf(state?.hasUnread ? state.cursor : undefined),
							),
					position,
				]);

				const readCursor = status?.hasUnread ? status.cursor : undefined;
				const latest = latestPage.items.slice().sort(byRkey);
				const around = aroundPage?.items.slice().sort(byRkey) ?? [];
				const aroundNewest = around.at(-1)?.rkey;
				const joinAt = latest[0]?.rkey;

				const detached =
					!!aroundPage?.forwardCursor &&
					!!aroundNewest &&
					!!joinAt &&
					aroundNewest < joinAt;

				const collected = detached ? around : mergeByRkey(around, latest);

				const oldest = collected[0]?.rkey;

				const next =
					aroundPage && (detached || (oldest && joinAt && oldest < joinAt))
						? aroundPage.cursor
						: latestPage.cursor;

				const firstUnread = readCursor
					? collected.find((message) => message.rkey > readCursor)
					: undefined;

				readThrough = status?.cursor ?? latest.at(-1)?.rkey;

				const late = tails.take(ref);

				summaryAnchors.delete(ref);
				predecessor = undefined;

				batch(() => {
					setGap(
						detached && aroundNewest
							? { after: aroundNewest, latest, cursor: latestPage.cursor }
							: undefined,
					);

					setMessages(collected);
					setCursor(next);

					setUnreadAfter(
						firstUnread
							? collected[collected.indexOf(firstUnread) - 1]?.rkey
							: undefined,
					);

					setReady(true);

					for (const message of late?.messages ?? []) upsert(message);
				});

				remember();

				return false;
			};

			const confirm = (epoch: string | undefined) => {
				confirmedEpoch = epoch;
				setConfirmed(true);
			};

			const openFeed = (keepError = false): Promise<void> => {
				if (attempt) return attempt.promise;
				if (!keepError) setOpenError(undefined);

				const epoch = currentEpoch();

				return track((isCurrent) =>
					open().then(
						(continuous) => {
							if (!isCurrent()) return;

							setOpenError(undefined);

							if (!continuous) confirm(epoch);
						},
						(thrown: unknown) => {
							const failure = classifyThrown(thrown, {
								method: "channel.listMessages",
							});

							log.warn("channel open failed", { code: failure.code });

							if (isCurrent()) setOpenError(failure);
						},
					),
				);
			};

			const reload = (): Promise<void> => {
				const running = attempt;

				if (running && Date.now() - running.started < STALE_OPEN_MS) {
					return running.promise;
				}

				if (running) {
					attempt = undefined;
					opening = false;
				}

				if (untrack(ready) && !untrack(openError)) return Promise.resolve();

				return openFeed(true);
			};

			const loadOlder = () => {
				const before = cursor();

				if (!before || loadingOlder()) return;

				setLoadingOlder(true);

				void source
					.listMessages({ channel: ref, limit: PAGE_SIZE, cursor: before })
					.then(
						(page) =>
							batch(() => {
								if (untrack(cursor) === before) {
									setMessages((list) => mergeByRkey(page.items, list));
									setCursor(page.cursor);
								}

								setLoadingOlder(false);
							}),
						(thrown: unknown) => {
							log.warn("older messages failed", {
								code: classifyThrown(thrown, {
									method: "channel.listMessages",
								}).code,
							});

							setLoadingOlder(false);
						},
					);
			};

			const loadNewer = () => {
				const held = gap();

				if (!held || loadingNewer()) return;

				setLoadingNewer(true);

				void source
					.listMessages({
						channel: ref,
						limit: PAGE_SIZE,
						cursor: held.after,
						reverse: true,
					})
					.then(
						(page) => {
							const current = untrack(gap);

							if (current?.after !== held.after) {
								setLoadingNewer(false);

								return;
							}

							const items = page.items
								.filter((message) => message.rkey > current.after)
								.sort(byRkey);

							const joinAt = current.latest[0]?.rkey;
							const newest = items.at(-1)?.rkey;

							const joined =
								!page.cursor || !newest || (!!joinAt && newest >= joinAt);

							batch(() => {
								if (joined) {
									setGap(undefined);

									setMessages((list) =>
										mergeByRkey(items, list, current.latest),
									);
								} else {
									setGap({ ...current, after: newest });
									setMessages((list) => mergeByRkey(items, list));
								}

								setLoadingNewer(false);
							});
						},
						(thrown: unknown) => {
							log.warn("loading newer messages failed", {
								code: classifyThrown(thrown, {
									method: "channel.listMessages",
								}).code,
							});

							setLoadingNewer(false);
						},
					);
			};

			const loadAround = async (rkey: string) => {
				if (untrack(storedMessages).some((message) => message.rkey === rkey)) {
					return true;
				}

				const page = await source.listMessages({
					channel: ref,
					limit: PAGE_SIZE,
					around: rkey,
				});

				const items = page.items.slice().sort(byRkey);
				const oldest = items[0]?.rkey;
				const newest = items.at(-1)?.rkey;

				if (!oldest || !newest) return false;

				const held = untrack(gap);
				const latest = held ? held.latest : untrack(storedMessages);
				const latestCursor = held ? held.cursor : untrack(cursor);
				const joinAt = latest[0]?.rkey;
				const joined = !page.forwardCursor || (!!joinAt && newest >= joinAt);

				batch(() => {
					if (joined) {
						setGap(undefined);

						setMessages(mergeByRkey(items, latest));

						setCursor(!joinAt || oldest < joinAt ? page.cursor : latestCursor);
					} else {
						setGap({ after: newest, latest, cursor: latestCursor });
						setMessages(items);
						setCursor(page.cursor);
					}
				});

				return items.some((message) => message.rkey === rkey);
			};

			const jumpToLatest = () => {
				const held = untrack(gap);

				if (!held) return;

				batch(() => {
					setGap(undefined);
					setCursor(held.cursor);
					setMessages(held.latest);
				});
			};

			const retract = (rkey: string) => {
				if (discardedSends.get(rkey) !== "waiting") return;

				discardedSends.set(rkey, "retracting");
				void data.remove(rkey);
			};

			const upsert = (message: MessageView) => {
				if (discardedSends.has(message.rkey)) return;

				const place = (list: readonly MessageView[]) => {
					const index = list.findIndex((entry) => entry.rkey === message.rkey);

					if (index === -1) {
						arrivals.arrive(ref, message.rkey);

						return insertSorted(list, [message]);
					}

					const next = list.slice();

					next[index] = keepOwnReactions(ref, list[index] ?? message, message);

					return next;
				};

				const after = untrack(gap)?.after;

				if (after && message.rkey > after) editLatest(place);
				else setMessages(place);
			};

			const beforeWindow = (message: MessageView) => {
				const list = untrack(messages);
				const oldest = list[0]?.rkey;

				return (
					!!untrack(cursor) &&
					!!oldest &&
					message.rkey < oldest &&
					!list.some((entry) => entry.rkey === message.rkey)
				);
			};

			const replaceSummary = (rkey: string, summary: ChannelSummary) => {
				if (lastMessages[ref]?.rkey === rkey) summaries.put(ref, summary);
			};

			const settlePending = (nonce: string, message: MessageView) => {
				const settled = pending().find((entry) => entry.nonce === nonce);

				arrivals.confirm(ref, message.rkey);

				batch(() => {
					if (settled) {
						setPending((list) => list.filter((entry) => entry.nonce !== nonce));
					}

					upsert(message);
					replaceSummary(message.rkey, summarizeMessage(message));
				});

				if (settled) revokePreviews(settled);
			};

			const settleEcho = (message: MessageView) => {
				if (discardedSends.has(message.rkey)) {
					retract(message.rkey);

					return true;
				}

				const nonce = sentNonces.get(message.rkey);

				if (!nonce) return false;

				settlePending(nonce, message);

				return true;
			};

			const rekeyPending = (nonce: string, from: string, to: string) => {
				const moved = untrack(pending).find((entry) => entry.nonce === nonce);

				if (sentNonces.get(from) === nonce) sentNonces.delete(from);

				sentNonces.set(to, nonce);

				batch(() => {
					setPending((list) =>
						list.map((entry) => {
							if (entry.nonce === nonce) return { ...entry, rkey: to };
							if (entry.parent === from) return { ...entry, parent: to };

							return entry;
						}),
					);

					if (moved) {
						replaceSummary(
							from,
							summarizePending({ ...moved, rkey: to }, viewer.did),
						);
					}
				});
			};

			const patchPending = (
				nonce: string,
				change: (entry: PendingMessage) => PendingMessage,
			) => {
				return setPending((list) =>
					list.map((item) => (item.nonce === nonce ? change(item) : item)),
				);
			};

			const patchUpload = (
				nonce: string,
				id: string,
				change: Partial<PendingUpload>,
			) => {
				return patchPending(nonce, (entry) => ({
					...entry,
					uploads: entry.uploads?.map((upload) =>
						upload.id === id ? { ...upload, ...change } : upload,
					),
				}));
			};

			const revokePreviews = (entry: PendingMessage) => {
				for (const upload of entry.uploads ?? []) {
					if (upload.previewSrc?.startsWith("blob:")) {
						URL.revokeObjectURL(upload.previewSrc);
					}
				}
			};

			const dropPending = (nonce: string) => {
				const dropped = untrack(pending).find((entry) => entry.nonce === nonce);

				if (!dropped) return;

				setPending((list) => list.filter((entry) => entry.nonce !== nonce));
				revokePreviews(dropped);
			};

			const adoptQueued = () => {
				const known = new Set(untrack(pending).map((entry) => entry.rkey));
				const adopted: PendingMessage[] = [];

				for (const entry of untrack(outbox.entries)) {
					const op = entry.op;

					if (op.t !== "send" || op.channel !== ref || known.has(op.rkey)) {
						continue;
					}

					const nonce = outboxNonce(entry.seq);

					sentNonces.set(op.rkey, nonce);

					adopted.push({
						nonce,
						rkey: op.rkey,
						channel: ref,
						text: op.text,
						facets: op.facets,
						parent: op.parent,
						attachments: op.attachments,
						...(op.suppressedEmbeds?.length
							? { suppressedEmbeds: op.suppressedEmbeds }
							: {}),
						uploads: op.files.length
							? op.files.map((file, index) => ({
									id: `${index}`,
									file: file.file,
									previewSrc: file.file.type.startsWith("image/")
										? URL.createObjectURL(file.file)
										: undefined,
									...(file.spoiler ? { spoiler: true } : {}),
									...(file.alt ? { alt: file.alt } : {}),
									progress: file.attachment ? 1 : 0,
									...(file.attachment ? { attachment: file.attachment } : {}),
								}))
							: undefined,
						createdAt: new Date(entry.createdAt).toISOString(),
						state: entry.failed ? "failed" : "pending",
					});
				}

				const newest = adopted.at(-1);

				if (newest) {
					setPending((list) => [...list, ...adopted]);
					putSummary(summarizePending(newest, viewer.did), true);
				}
			};

			const applyReaction = (
				target: { did?: Did; rkey: string },
				emoji: string,
				actor: Did,
				add: boolean,
				customEmoji?: ReactionEmojiRef,
			) => {
				const react = (list: readonly MessageView[]) => {
					return reactIn(list, {
						rkey: target.rkey,
						...(target.did ? { author: target.did } : {}),
						emoji,
						customEmoji,
						actor,
						add,
						viewer: viewer.did,
					});
				};

				setMessages(react);
				editLatest(react);
			};

			outboxListeners.set(ref, (event) => {
				if (
					event.entry.op.t === "forward" &&
					event.type === "sent" &&
					event.message &&
					untrack(ready)
				) {
					upsert(event.message);

					return;
				}

				if (event.entry.op.t !== "send") return;

				const nonce = outboxNonce(event.entry.seq);

				if (event.type === "rekeyed") {
					rekeyPending(nonce, event.from, event.entry.op.rkey);

					return;
				}

				if (event.type === "landedAfterDiscard") {
					const landed = event.message?.rkey ?? event.entry.op.rkey;

					if (!discardedSends.has(landed)) {
						discardedSends.set(landed, "waiting");
					}

					retract(landed);

					return;
				}

				if (event.type === "progress") {
					patchUpload(
						nonce,
						`${event.file}`,
						event.failed
							? { failed: true }
							: { progress: event.fraction, failed: false },
					);

					return;
				}

				if (event.type === "sent") {
					if (event.message) {
						settlePending(nonce, event.message);

						return;
					}

					const drop = () => {
						return dropPending(nonce);
					};

					const refreshing = feedControls.get(ref)?.refresh();

					if (refreshing) void refreshing.then(drop, drop);
					else drop();

					return;
				}

				if (event.type === "failed") {
					patchPending(nonce, (item) => ({ ...item, state: "failed" }));

					if (event.code === "ServerFileTooLarge") {
						notifyWriteFailure({ kind: "send", code: event.code });
					}

					return;
				}

				dropPending(nonce);
			});

			void outbox.ready().then(adoptQueued);

			messageListeners.set(ref, (event) => {
				if (
					event.$type === "messageEvent" &&
					event.event !== "delete" &&
					event.message &&
					settleEcho(event.message)
				) {
					return true;
				}

				if (!untrack(ready)) return false;

				if (event.$type === "messageEvent") {
					if (event.event === "delete" && event.rkey) {
						const rkey = event.rkey;

						const drop = (list: readonly MessageView[]) => {
							return list.filter((entry) => entry.rkey !== rkey);
						};

						setMessages(drop);
						editLatest(drop);

						return true;
					}

					if (event.message && beforeWindow(event.message)) return true;
					if (event.message) upsert(event.message);

					return true;
				}

				if (event.$type === "messageLabelEvent") {
					const current = untrack(messages).find(
						(entry) =>
							entry.rkey === event.subject.rkey &&
							entry.author.did === event.subject.did,
					);

					if (!current) return true;

					const others = current.labels.filter(
						(label) => label.val !== event.val,
					);

					upsert({
						...current,
						labels:
							event.event === "create"
								? [
										...others,
										{
											src: event.src,
											val: event.val,
											createdAt: new Date().toISOString() as Datetime,
										},
									]
								: others,
					});

					return true;
				}

				if (event.$type === "reactionEvent") {
					applyReaction(
						event.target,
						event.emoji,
						event.actor,
						event.event === "create",
						event.customEmoji,
					);
				}

				return true;
			});

			typingListeners.set(ref, (did) => {
				if (did === viewer.did) return;

				const timer = typingTimers.get(did);

				if (timer) clearTimeout(timer);

				setTypingSet((list) => (list.includes(did) ? list : [...list, did]));

				typingTimers.set(
					did,
					setTimeout(() => {
						typingTimers.delete(did);
						setTypingSet((list) => list.filter((entry) => entry !== did));
					}, TYPING_MS),
				);
			});

			const stopTyping = (did: Did) => {
				const timer = typingTimers.get(did);

				if (timer) clearTimeout(timer);

				typingTimers.delete(did);
				setTypingSet((list) => list.filter((entry) => entry !== did));
			};

			const unreadFrom = (through: string) => {
				const list = messages();

				const first = list.findIndex(
					(message) =>
						message.rkey > through && message.author.did !== viewer.did,
				);

				if (first < 0) return undefined;

				const before =
					list[first - 1]?.rkey ??
					(predecessor && through >= predecessor && untrack(cursor)
						? through
						: undefined);

				return { before, first: list[first]?.rkey };
			};

			const data: ChannelData = {
				channel: ref,
				messages: shownMessages,
				pending,
				ready,
				confirmed,
				loadError: openError,
				reload,
				hasOlder: () => !!cursor(),
				hasNewer: () => !!gap(),
				loadingNewer,
				loadNewer,
				jumpToLatest,
				loadAround,
				loadingOlder,
				loadOlder,
				unreadAfter,
				enter: (fresh) => {
					touchFeed(ref);

					if (!ready()) return undefined;

					const state = unread[community]?.[skeyOf(ref)];
					const through = newerCursor(readThrough, knownReadState(ref)?.cursor);

					if (!state?.hasUnread || !through) {
						if (fresh) setUnreadAfter(undefined);

						return undefined;
					}

					const found = unreadFrom(through);

					if (!found) {
						if (fresh) setUnreadAfter(undefined);

						return undefined;
					}

					setUnreadAfter(found.before);

					return found.first;
				},
				threads,
				detach: (rkeys) => {
					const keys = new Set(rkeys);

					const keep = (list: readonly MessageView[]) => {
						return list.filter((entry) => !keys.has(entry.rkey));
					};

					const removed = [
						...messages(),
						...(untrack(gap)?.latest ?? []),
					].filter((entry) => keys.has(entry.rkey));

					if (removed.length > 0) {
						setMessages(keep);
						editLatest(keep);
					}

					return removed;
				},
				attach: (incoming) => {
					if (!ready() || incoming.length === 0) return;

					const keys = new Set(incoming.map((entry) => entry.rkey));
					const after = untrack(gap)?.after;

					const newer = after
						? incoming.filter((entry) => entry.rkey > after)
						: [];

					const older = after
						? incoming.filter((entry) => entry.rkey <= after)
						: incoming;

					const merge = (add: readonly MessageView[]) => {
						return (list: readonly MessageView[]) =>
							insertSorted(
								list.filter((entry) => !keys.has(entry.rkey)),
								add,
							);
					};

					setMessages(merge(older));

					if (newer.length > 0) editLatest(merge(newer));
				},
				createThread: async (input) => {
					const created = await source.createThread({
						community: communityOfRef(ref),
						channel: ref,
						name: input.name,
						anchor: input.anchor,
					});

					upsertThread(created);

					return created;
				},
				typing: typingSet,
				send: async (input) => {
					const rkey = nextTid();

					const parentAuthor = input.parent
						? untrack(messages).find((message) => message.rkey === input.parent)
								?.author.did
						: undefined;

					const files = input.files ?? [];

					const issued = outbox.enqueue({
						t: "send",
						channel: ref,
						rkey,
						text: input.text,
						...(input.facets ? { facets: input.facets } : {}),
						...(input.parent ? { parent: input.parent } : {}),
						...(parentAuthor ? { parentAuthor } : {}),
						...(input.attachments?.length
							? { attachments: input.attachments }
							: {}),
						...(input.suppressedEmbeds?.length
							? { suppressedEmbeds: input.suppressedEmbeds }
							: {}),
						files: files.map((file) => ({
							file: file.file,
							...(file.spoiler ? { spoiler: true } : {}),
							...(file.alt ? { alt: file.alt } : {}),
						})),
					});

					const entry: PendingMessage = {
						nonce: outboxNonce(issued.seq),
						rkey,
						channel: ref,
						text: input.text,
						facets: input.facets,
						parent: input.parent,
						attachments: input.attachments,
						...(input.suppressedEmbeds?.length
							? { suppressedEmbeds: input.suppressedEmbeds }
							: {}),
						uploads: files.length
							? files.map((file, index) => ({
									id: `${index}`,
									file: file.file,
									previewSrc: file.previewSrc,
									...(file.spoiler ? { spoiler: true } : {}),
									...(file.alt ? { alt: file.alt } : {}),
									progress: 0,
								}))
							: undefined,
						createdAt: new Date().toISOString(),
						state: "pending",
					};

					sentNonces.set(rkey, entry.nonce);
					setPending((list) => [...list, entry]);
					putSummary(summarizePending(entry, viewer.did), true);
					await issued.settled.catch(() => undefined);
				},
				retry: async (nonce) => {
					const seq = outboxSeq(nonce);

					if (seq === undefined) return;

					patchPending(nonce, (item) => ({
						...item,
						state: "pending",
						uploads: item.uploads?.map((upload) => ({
							...upload,
							failed: false,
						})),
					}));

					outbox.retry(seq);
				},
				discard: (nonce) => {
					const discarded = untrack(pending).find(
						(entry) => entry.nonce === nonce,
					);

					const seq = outboxSeq(nonce);

					if (discarded) discardedSends.set(discarded.rkey, "waiting");
					if (seq !== undefined) outbox.discard(seq);

					dropPending(nonce);

					if (discarded && lastMessages[ref]?.rkey === discarded.rkey) {
						void loadSummaries(community, ref);
					}
				},
				edit: async (rkey, text, facets, suppressedEmbeds) => {
					const previous = untrack(messages).find(
						(message) => message.rkey === rkey,
					);

					const queued = untrack(pending).find((entry) => entry.rkey === rkey);
					const suppression = suppressedEmbeds ? { suppressedEmbeds } : {};

					if (queued) {
						patchPending(queued.nonce, (entry) => ({
							...entry,
							text,
							facets,
							...suppression,
						}));

						replaceSummary(
							rkey,
							summarizePending({ ...queued, text, facets }, viewer.did),
						);
					}

					if (previous) {
						const next: MessageView = {
							...previous,
							text,
							updatedAt: new Date().toISOString() as MessageView["updatedAt"],
						};

						if (facets?.length) next.facets = facets;
						else delete next.facets;

						if (suppressedEmbeds?.length) {
							next.suppressedEmbeds =
								suppressedEmbeds as MessageView["suppressedEmbeds"];
						} else if (suppressedEmbeds) {
							delete next.suppressedEmbeds;
						}

						upsert(next);
						replaceSummary(rkey, summarizeMessage(next));
					}

					const issued = outbox.enqueue({
						t: "edit",
						channel: ref,
						rkey,
						text,
						...(facets?.length ? { facets } : {}),
						...suppression,
					});

					void issued.settled.then(
						(result) => {
							if (result.message && !queued) {
								upsert(result.message);
								replaceSummary(rkey, summarizeMessage(result.message));
							}
						},
						(thrown: unknown) => {
							if (previous) {
								upsert(previous);
								replaceSummary(rkey, summarizeMessage(previous));
							}

							reportWriteFailure("edit", thrown);
						},
					);
				},
				remove: async (rkey) => {
					const previous = untrack(messages).find(
						(message) => message.rkey === rkey,
					);

					const drop = (list: readonly MessageView[]) => {
						return list.filter((entry) => entry.rkey !== rkey);
					};

					setMessages(drop);
					editLatest(drop);

					const wasLatest = lastMessages[ref]?.rkey === rkey;

					if (wasLatest) {
						const fallback = (
							untrack(gap)?.latest ?? untrack(messages)
						).findLast((message) => !isFutureDated(message));

						if (fallback) summaries.put(ref, summarizeMessage(fallback));
						else summaries.remove(ref);
					}

					deletedMessages.add(messageKey(ref, rkey));

					const issued = outbox.enqueue({ t: "delete", channel: ref, rkey });

					void issued.settled.then(
						() => {
							if (wasLatest) void loadSummaries(community, ref);
						},
						(thrown: unknown) => {
							deletedMessages.delete(messageKey(ref, rkey));

							if (previous) upsert(previous);

							if (wasLatest && previous) putSummary(summarizeMessage(previous));
							else if (wasLatest) void loadSummaries(community, ref);

							reportWriteFailure("delete", thrown);
						},
					);
				},
				setHidden: async (rkey, hidden) => {
					const message = await source.setHidden({
						channel: ref,
						rkey,
						hidden,
					});

					upsert(message);
				},
				setSuppressedEmbeds: async (rkey, uris, as) => {
					const input = { channel: ref, rkey, uris };

					const message =
						as === "author"
							? await source.setSuppressedEmbeds(input)
							: await source.setModeratedEmbeds(input);

					upsert(message);
				},
				react: async (rkey, emoji, add, customEmoji) => {
					const author = untrack(messages).find(
						(message) => message.rkey === rkey,
					)?.author.did;

					if (!author) return;

					applyReaction(
						{ did: author, rkey },
						emoji,
						viewer.did,
						add,
						customEmoji,
					);

					const key = reactionKeyOf(ref, rkey, emoji);
					const previous = reactionKeys.get(key);
					const reaction = add ? nextTid() : previous;

					if (add && reaction) reactionKeys.set(key, reaction);
					else reactionKeys.delete(key);

					beginOwnReaction(key);

					const issued = outbox.enqueue({
						t: "react",
						channel: ref,
						rkey,
						emoji,
						...(add && customEmoji ? { customEmoji } : {}),
						add,
						author,
						...(reaction ? { reaction } : {}),
					});

					issued.settled.then(
						() => endOwnReaction(key),
						(thrown: unknown) => {
							endOwnReaction(key);

							applyReaction(
								{ did: author, rkey },
								emoji,
								viewer.did,
								!add,
								customEmoji,
							);

							if (reactionKeys.get(key) === (add ? reaction : undefined)) {
								if (previous) reactionKeys.set(key, previous);
								else reactionKeys.delete(key);
							}

							reportWriteFailure("react", thrown);
						},
					);
				},
				markRead: () => {
					const thread = untrack(() => findThread(ref));

					if (thread) {
						markThreadSeen(ref);

						const ids = untrack(notifications.items)
							.filter((entry) => entry.thread === ref && !entry.seenAt)
							.map((entry) => entry.id);

						if (ids.length) void notifications.markRead(ids).catch(() => {});
					}

					if (!ready()) return;

					const behind = !!untrack(gap);

					if (provisionalFrom === undefined) {
						readThrough = messages().at(-1)?.rkey ?? readThrough;
					}

					const through = readThrough;

					if (!through) return;

					const current = unread[community]?.[skeyOf(ref)];
					const caughtUp = !behind && untrack(confirmed);

					if (caughtUp && (current?.hasUnread || current?.mentions)) {
						setUnread(community, skeyOf(ref), {
							...current,
							hasUnread: false,
							mentions: 0,
						});
					}

					if (!thread && !behind) {
						const ids = untrack(notifications.items)
							.filter(
								(entry) =>
									entry.channel === ref &&
									!entry.thread &&
									!entry.seenAt &&
									!!entry.message &&
									entry.message.rkey <= through,
							)
							.map((entry) => entry.id);

						if (ids.length) void notifications.markRead(ids).catch(() => {});
					}

					if (caughtUp) noteRead(ref, through);

					void source.markRead(ref, through).catch((error: unknown) => {
						log.warn("mark read failed", {
							code: classifyThrown(error, { method: "channel.markRead" }).code,
						});
					});
				},
				clearUnreadMarker: () => setUnreadAfter(undefined),
			};

			typingStops.set(ref, stopTyping);
			channels.set(ref, data);

			const refresh = (): Promise<void> => {
				if (!untrack(ready) || opening) return Promise.resolve();

				const epoch = currentEpoch();

				return track((isCurrent) =>
					refreshFromNetwork(untrack(viewing) === ref || holds.has(ref)).then(
						() => {
							if (!isCurrent()) return;

							setOpenError(undefined);
							confirm(epoch);
						},
						(thrown: unknown) => {
							log.warn("channel refresh failed", {
								code: classifyThrown(thrown, {
									method: "channel.listMessages",
								}).code,
							});
						},
					),
				);
			};

			const catchUpStored = async () => {
				if (!cache || opening || untrack(ready)) return;

				const stored = await cache.read(ref);

				if (!stored || opening || untrack(ready)) return;

				const page = await newestSince(ref, stored.messages.at(-1)?.rkey);

				if (opening || untrack(ready)) return;

				const refreshed = refreshMessageWindow(stored.messages, page, {
					pageSize: PAGE_SIZE,
					cachedCursor: stored.cursor,
				});

				cache.offer(ref, refreshed.messages, {
					cursor: refreshed.cursor,
					hasMore: !!refreshed.cursor,
					readCursor: stored.readCursor,
				});
			};

			const start = () => {
				if (untrack(ready) || opening) return;
				if (paintFromMemory() !== "continuous") openFeed();
			};

			feedControls.set(ref, {
				adoptReadCursor: (next) => {
					if (readThrough !== undefined && readThrough >= next) return;

					readThrough = next;

					if (untrack(viewing) === ref) return;

					const marker = untrack(unreadAfter);

					if (marker === undefined || marker >= next) return;

					setUnreadAfter(untrack(() => unreadFrom(next))?.before);
				},
				ensureOpen: start,
				refresh,
				refreshIfStale: () => {
					const epoch = currentEpoch();

					const fresh =
						!isThreadSpace(ref) &&
						epoch !== undefined &&
						confirmedEpoch === epoch &&
						untrack(confirmed);

					return fresh ? Promise.resolve() : refresh();
				},
				catchUp: () =>
					untrack(ready)
						? refresh()
						: catchUpStored().catch((thrown: unknown) =>
								log.warn("cached channel catch-up failed", {
									code: classifyThrown(thrown, {
										method: "channel.listMessages",
									}).code,
								}),
							),
				evict: () => {
					if (untrack(pending).length > 0) return;

					const held = untrack(gap);
					const window = held ? held.latest : untrack(storedMessages);
					const epoch = currentEpoch();

					if (untrack(ready) && window.length > 0) {
						const kept = window.slice(-TAIL_PER_CHANNEL);

						const continuous =
							!isThreadSpace(ref) &&
							epoch !== undefined &&
							confirmedEpoch === epoch &&
							provisionalFrom === undefined &&
							untrack(confirmed);

						tails.put(ref, {
							messages: kept,
							cursor:
								kept.length < window.length
									? kept[0]?.rkey
									: held
										? held.cursor
										: untrack(cursor),
							...(kept.length < window.length
								? { after: window[window.length - kept.length - 1]?.rkey }
								: {}),
							...(continuous ? { epoch } : {}),
						});
					}

					confirmedEpoch = undefined;
					provisionalFrom = undefined;
					predecessor = undefined;

					batch(() => {
						setGap(undefined);
						setMessageList([]);
						setCursor(undefined);
						setUnreadAfter(undefined);
						setReady(false);
						setConfirmed(false);
					});
				},
			});

			if (painted !== "continuous") openFeed();

			return data;
		};

		const tailStart = (ref: SpaceRef, message: MessageView) => {
			const anchor = summaryAnchors.get(ref);

			summaryAnchors.delete(ref);

			const epoch = currentEpoch();

			if (!anchor || epoch === undefined || anchor.epoch !== epoch) {
				return undefined;
			}

			return message.rkey > anchor.rkey
				? { epoch, after: anchor.rkey }
				: undefined;
		};

		const feedTail = (event: Extract<LiveEvent, { $type: "messageEvent" }>) => {
			const ref = event.channel;

			if (event.event === "delete") {
				const rkey = event.rkey ?? event.message?.rkey;

				if (rkey) tails.remove(ref, rkey);

				return;
			}

			const message = event.message;

			if (!message) return;

			if (event.event === "update") {
				tails.update(ref, message);

				return;
			}

			tails.append(
				ref,
				message,
				tails.has(ref) ? undefined : tailStart(ref, message),
			);
		};

		const feedNotifiedMessage = (view: NotificationView) => {
			const message = view.message;

			if (!message) return;

			const ref = (view.thread ?? view.channel) as SpaceRef;

			const known = (list: readonly MessageView[] | undefined) => {
				return !!list?.some((entry) => entry.rkey === message.rkey);
			};

			if (known(untrack(() => channels.get(ref)?.messages()))) return;
			if (known(tails.peek(ref)?.messages)) return;

			const event = {
				$type: "messageEvent",
				event: "create",
				channel: ref,
				message,
			} as const;

			if (!messageListeners.get(ref)?.(event)) feedTail(event);

			refetchNotified(ref, message.rkey);
		};

		const notifiedCopies = new Map<string, ReturnType<typeof setTimeout>>();

		onCleanup(() => {
			for (const timer of notifiedCopies.values()) clearTimeout(timer);

			notifiedCopies.clear();
		});

		const refetchNotified = (ref: SpaceRef, rkey: string) => {
			const key = messageKey(ref, rkey);

			clearTimeout(notifiedCopies.get(key));

			const timer = setTimeout(() => {
				if (notifiedCopies.get(key) !== timer) return;

				void source
					.listMessages({
						channel: ref,
						around: rkey,
						limit: NOTIFIED_REFETCH_LIMIT,
					})
					.then(
						(page) => {
							const message = page.items.find((entry) => entry.rkey === rkey);

							if (!message || notifiedCopies.get(key) !== timer) return;

							const event = {
								$type: "messageEvent",
								event: "update",
								channel: ref,
								message,
							} as const;

							if (!messageListeners.get(ref)?.(event)) feedTail(event);
						},
						(thrown: unknown) => {
							log.warn("notified message refetch failed", {
								code: classifyThrown(thrown, {
									method: "channel.listMessages",
								}).code,
							});
						},
					)
					.finally(() => {
						if (notifiedCopies.get(key) === timer) notifiedCopies.delete(key);
					});
			}, NOTIFIED_REFETCH_DELAY_MS);

			notifiedCopies.set(key, timer);
		};

		const forgetNotified = (ref: SpaceRef, rkey: string | undefined) => {
			if (!rkey) return;

			const key = messageKey(ref, rkey);

			clearTimeout(notifiedCopies.get(key));
			notifiedCopies.delete(key);
		};

		source.subscribe((event) => {
			switch (event.$type) {
				case "messageEvent": {
					forgetNotified(event.channel, event.message?.rkey ?? event.rkey);

					if (event.event === "create" && event.message) {
						markUnread(event.message);
						typingStops.get(event.channel)?.(event.message.author.did);
						putSummary(summarizeMessage(event.message));
					}

					if (event.event === "update" && event.message) {
						const current = lastMessages[event.channel];

						if (
							current?.rkey === event.message.rkey &&
							!isFutureDated(event.message)
						) {
							summaries.put(event.channel, summarizeMessage(event.message));
						}
					}

					if (event.event === "delete") {
						const rkey = event.rkey ?? event.message?.rkey;
						const current = lastMessages[event.channel];

						if (current && current.rkey === rkey) {
							void loadSummaries(communityOfRef(event.channel), event.channel);
						}

						if (rkey) notifications.dropMessage(event.channel, rkey);
					}

					if (!messageListeners.get(event.channel)?.(event)) feedTail(event);

					return;
				}
				case "messagesMovedEvent": {
					const current = lastMessages[event.space];

					if (current && event.rkeys.includes(current.rkey)) {
						void loadSummaries(communityOfRef(event.space), event.space);
					}

					for (const rkey of event.rkeys) {
						forgetNotified(event.space, rkey);

						const detached = {
							$type: "messageEvent",
							event: "delete",
							channel: event.space,
							rkey,
						} as const;

						if (!messageListeners.get(event.space)?.(detached)) {
							feedTail(detached);
						}
					}

					return;
				}
				case "messageLabelEvent":
					messageListeners.get(event.space)?.(event);

					return;
				case "reactionEvent":
					if (
						event.actor === viewer.did &&
						ownReactionOps.has(
							reactionKeyOf(event.channel, event.target.rkey, event.emoji),
						)
					) {
						return;
					}

					if (!messageListeners.get(event.channel)?.(event)) {
						tails.react(event.channel, {
							rkey: event.target.rkey,
							author: event.target.did,
							emoji: event.emoji,
							customEmoji: event.customEmoji,
							actor: event.actor,
							add: event.event === "create",
							viewer: viewer.did,
						});
					}

					return;
				case "typingEvent":
					typingListeners.get(event.channel)?.(event.did);

					return;
				case "presenceEvent": {
					seededPresence.delete(event.did);

					const current = untrack(() => presence[event.did]);
					const next = withVoice(event.presence, current?.voice);

					presences.put(event.did, next);

					if (!next.voice) setSpeaking(event.did, false);

					return;
				}
				case "voiceActivityEvent":
					setSpeaking(event.did, event.speaking);

					return;
				case "voiceStateEvent":
					applyVoiceState(event.did, event.channel, event.voice);

					return;
				case "viewerEvent":
					applyViewer(event.profile);

					return;
				case "seenEvent":
					if (event.channel) markThreadSeen(event.channel);

					return;
				case "notificationEvent":
					feedNotifiedMessage(event.notification);

					return;
			}
		});

		const applyVoiceState = (
			did: Did,
			channel: SpaceRef,
			voice: VoiceState | undefined,
		) => {
			voiceTouchedAt.set(did, clock());

			presences.update(did, (current) => {
				if (voice) return { onlineState: "online", ...current, voice };
				if (current?.voice?.channel !== channel) return current;

				const { voice: _left, ...rest } = current;

				return rest;
			});
		};

		const reconcileVoice = (
			community: Did,
			members: readonly MemberView[],
			startedAt: number,
		) => {
			const inCommunity = (voice: VoiceState | undefined) => {
				return !!voice && communityOfRef(voice.channel) === community;
			};

			batch(() => {
				for (const member of members) {
					const did = member.actor.did;
					const current = untrack(() => presence[did]);
					const fetched = member.actor.presence?.voice;
					const touched = voiceTouchedAt.get(did);

					if (!current || did === viewer.did) continue;
					if (touched !== undefined && touched >= startedAt) continue;
					if (!inCommunity(fetched) && !inCommunity(current.voice)) continue;
					if (current.voice?.channel === fetched?.channel) continue;

					presences.put(did, withVoice(current, fetched));

					if (!fetched) setSpeaking(did, false);
				}
			});
		};

		const applyViewer = (next: ProfileView) => {
			const { presence: nextPresence, ...profile } = next;

			setViewer(reconcile({ ...profile, presence: viewer.presence }));

			const known = untrack(() => presence[next.did]);

			if (nextPresence && (!known || seededPresence.has(next.did))) {
				seededPresence.delete(next.did);
				presences.put(next.did, nextPresence);
			}

			for (const load of memberLoads.values()) {
				load.update((list) =>
					list.map((member) =>
						member.actor.did === next.did
							? {
									...member,
									actor: {
										...member.actor,
										preferredBadge: undefined,
										...profile,
									},
								}
							: member,
					),
				);
			}
		};

		const uploadImage = async (
			file: File | null | undefined,
			onProgress: (fraction: number) => void,
		) => {
			if (!file) return file;

			return source.uploadBlob(file, { onProgress, destination: "repo" });
		};

		const saveProfile = async (
			draft: ProfileDraft,
			options: { onProgress?: (progress: ProfileSaveProgress) => void } = {},
		) => {
			const progress: ProfileSaveProgress = {};

			const report = (part: keyof ProfileSaveProgress) => {
				return (fraction: number) => {
					progress[part] = fraction;
					options.onProgress?.({ ...progress });
				};
			};

			const synced = draft.syncBluesky;
			const pronouns = draft.pronouns?.trim();

			const [avatar, banner] = await Promise.all([
				synced ? undefined : uploadImage(draft.avatar, report("avatar")),
				synced ? undefined : uploadImage(draft.banner, report("banner")),
			]);

			const next = await source.putProfile({
				syncBluesky: synced,
				displayName: synced ? undefined : draft.displayName.trim(),
				description: synced ? undefined : draft.description.trim(),
				pronouns: synced && pronouns === "" ? null : pronouns,
				avatar,
				banner,
				theme: draft.theme,
				...(draft.preferredBadge !== undefined
					? { preferredBadge: draft.preferredBadge }
					: {}),
			});

			applyViewer(next);
		};

		const setStatus = async (input: StatusInput) => {
			const next = await source.setStatus(input);

			presences.put(viewer.did, withVoice(next, presence[viewer.did]?.voice));
		};

		const setVoice = async (voice: VoiceState | undefined) => {
			const current = presence[viewer.did];
			const previous = current ? { ...current } : undefined;

			const optimistic: Presence = {
				...(previous ?? { onlineState: "online" }),
			};

			if (voice) optimistic.voice = voice;
			else delete optimistic.voice;

			presences.put(viewer.did, optimistic);

			try {
				const next = await source.setVoice(voice);

				presences.put(viewer.did, next);
			} catch (error) {
				presences.put(viewer.did, previous ?? { onlineState: "online" });

				throw error;
			}
		};

		const setOnlineState = async (onlineState: Presence["onlineState"]) => {
			const current = presence[viewer.did];
			const previous = current ? { ...current } : undefined;

			presences.put(viewer.did, { ...(current ?? {}), onlineState });

			try {
				const next = await source.setStatus({ onlineState });

				presences.put(viewer.did, next);
			} catch (error) {
				if (previous) presences.put(viewer.did, previous);

				throw error;
			}
		};

		const moveMessages = async (input: {
			source: SpaceRef;
			destination: SpaceRef;
			messages: readonly MessageView[];
		}) => {
			const rkeys = input.messages.map((message) => message.rkey);
			const from = channels.get(input.source);
			const to = channels.get(input.destination);
			const removed = from?.detach(rkeys) ?? [];
			const moving = removed.length > 0 ? removed : input.messages;

			to?.attach(moving);

			try {
				return await source.moveMessages({
					source: input.source,
					destination: input.destination,
					subjects: input.messages.map((message) => ({
						did: message.author.did,
						collection: MESSAGE_COLLECTION,
						rkey: message.rkey,
					})),
				});
			} catch (error) {
				to?.detach(rkeys);
				from?.attach(moving);

				throw error;
			}
		};

		const emojiStore = createEmojiStore(
			source,
			() => viewer.did,
			() => communities.value() ?? [],
			{
				seed: snapshot?.emoji,
				offer: (emoji) => spaceCache?.offerEmoji(emoji),
			},
		);

		const backfill = createCatchUpQueue();

		onCleanup(backfill.cancel);

		let lastCatchUp = Number.NEGATIVE_INFINITY;

		const catchUp = () => {
			resumes += 1;

			const now = Date.now();

			if (now - lastCatchUp < CATCH_UP_SPACING_MS) return;

			lastCatchUp = now;
			backfill.cancel();

			const shown = new Set<SpaceRef>(holds.keys());
			const current = untrack(viewing);

			if (current) shown.add(current);

			for (const ref of shown) {
				void feedControls.get(ref)?.refresh();
				void threadLoads.get(ref)?.refresh();
			}

			void communities.refresh();
			void source.preferences.refresh();
			emojiStore.resume();

			for (const community of spaces.keys()) {
				void loadUnread(community);
				void loadSummaries(community);
				void categoryLoads.get(community)?.refresh();
				void channelLoads.get(community)?.refresh();
			}

			void notifications.refresh();

			const queued: CatchUpTask[] = [];

			for (const [ref, control] of [...feedControls].reverse()) {
				if (!shown.has(ref)) queued.push(control.catchUp);
			}

			for (const [ref, load] of threadLoads) {
				if (!shown.has(ref)) queued.push(load.refresh);
			}

			for (const [community, roles] of roleLoads) {
				queued.push(() => roles.refresh().then(() => syncViewer(community)));
			}

			for (const members of memberLoads.values()) queued.push(members.refresh);

			queued.push(accessStore.resume);

			void backfill.run(queued);
		};

		createEffect(() => {
			const list = communities.value();

			if (!list) return;

			untrack(() => {
				for (const entry of list) runWithOwner(owner, () => space(entry));
			});
		});

		const bootReady = createMemo(() => {
			const list = communities.value();

			if (!list) return false;

			for (const entry of list) {
				runWithOwner(owner, () => space(entry));

				if (!coreReady.get(entry.did)?.()) return false;
			}

			const ref = viewing();
			const feed = ref ? channels.get(ref) : undefined;

			return !feed || feed.ready();
		});

		createEffect(() => {
			if (bootReady()) markStartup("store-ready");
		});

		const [bootCapped, setBootCapped] = createSignal(false);
		const bootCap = setTimeout(() => setBootCapped(true), BOOT_CAP_MS);

		onCleanup(() => clearTimeout(bootCap));

		const bootSettled = () => {
			return bootReady() || bootCapped();
		};

		createEffect(() => {
			if (!bootSettled()) return;

			const list = communities.value();

			if (!list) return;

			untrack(() => {
				for (const entry of list) memberStarts.get(entry.did)?.();
			});
		});

		const setupWatches = new Set<() => void>();

		onCleanup(() => {
			for (const stop of [...setupWatches]) stop();
		});

		const refreshLayout = (community: Did) => {
			for (const load of [
				channelLoads.get(community),
				categoryLoads.get(community),
			]) {
				if (!load) continue;

				void (untrack(load.error) ? load.retry() : load.refresh());
			}
		};

		const refreshSetup = (community: Did) => {
			refreshLayout(community);
			void refetchCommunity(community);

			void roleLoads
				.get(community)
				?.refresh()
				.then(() => syncViewer(community));
		};

		const hasTextChannel = (community: Did) => {
			return (channelLoads.get(community)?.value() ?? []).some(
				(channel) => !isVoiceChannel(channel),
			);
		};

		const viewerIsMember = (community: Did) => {
			return !!communities.value()?.find((view) => view.did === community)
				?.viewer.isMember;
		};

		const reloadFailedFeeds = (community: Did) => {
			for (const [ref, feed] of channels) {
				if (communityOfRef(ref) !== community) continue;

				if (untrack(feed.loadError)) void feed.reload();
			}
		};

		const whenSpaceReady = (community: CommunityView) => {
			return new Promise<boolean>((resolve) => {
				const did = community.did;

				runWithOwner(owner, () => space(community));

				createRoot((disposeWatch) => {
					let settled = false;

					const settle = (ready: boolean) => {
						if (settled) return;

						settled = true;
						resolve(ready);
					};

					const poll = setInterval(
						() => refreshSetup(did),
						options.spaceSetup?.pollMs ?? SPACE_SETUP_POLL_MS,
					);

					const waited = setTimeout(() => {
						log.warn("space setup is slow", { code: "Timeout" });
						settle(false);
					}, options.spaceSetup?.waitMs ?? SPACE_SETUP_WAIT_MS);

					const abandoned = setTimeout(() => {
						log.warn("space setup gave up", { code: "Timeout" });
						stop();
					}, SPACE_SETUP_GIVE_UP_MS);

					const unsubscribe = source.subscribe((event) => {
						if (event.$type !== "communityProgressEvent") return;

						if (event.community === did && event.step === "done") {
							refreshSetup(did);
						}
					});

					const stop = () => {
						clearInterval(poll);
						clearTimeout(waited);
						clearTimeout(abandoned);
						unsubscribe();
						setupWatches.delete(stop);
						settle(false);
						disposeWatch();
					};

					setupWatches.add(stop);

					createEffect(() => {
						if (!coreReady.get(did)?.() || !hasTextChannel(did)) return;
						if (!viewerIsMember(did)) return;

						settle(true);
						reloadFailedFeeds(did);
						queueMicrotask(stop);
					});
				});
			});
		};

		const accessStore = createAccessStore({ source, memberLoads });

		const legacy = createLegacyCommunities({
			source,
			onMigrated: () => communities.refresh(),
		});

		onCleanup(legacy.dispose);

		const store = {
			legacy,
			access: {
				...accessStore,
				join: async (community: Did, invitation?: string) => {
					const result = await accessStore.join(community, invitation);

					if (result.status === "joined") await communities.refresh();

					return result;
				},
			},
			emoji: emojiStore,
			moveMessages,
			viewer,
			saveProfile,
			setStatus,
			setOnlineState,
			notifications,
			spaceNotifications,
			jumps,
			threads: threadActions,
			threadsOf,
			cachedThreads: (ref: SpaceRef): readonly ThreadView[] | undefined =>
				threadLoads.get(ref)?.peek?.(),
			threadMembersOf,
			channels: channelActions,
			categories: categoryActions,
			community: communityActions,
			communities,
			directory: createSpaceDirectory(source, communities),
			whenSpaceReady,
			space,
			channel,
			unavailableSpaces,
			retryUnavailable: () => {
				setRetryAttempt(0);

				return communities.refresh();
			},
			spaceByKey: (slug: string) =>
				communities.value()?.find((entry) => spaceKey(entry) === slug),
			presenceOf: (did: Did) => presence[did],
			inVoice: (channel: string): readonly Did[] =>
				voiceRoster().get(channel) ?? [],
			isSpeaking: (did: Did) => !!speaking[did],
			setVoice,
			nonceFor: (rkey: string) => sentNonces.get(rkey),
			peekMessage: (ref: SpaceRef, rkey: string): MessageView | undefined =>
				channels
					.get(ref)
					?.messages()
					.find((entry) => entry.rkey === rkey),
			forward: (input: ForwardInput): Promise<unknown> => {
				const message = untrack(() =>
					channels.get(input.from)?.messages(),
				)?.find((entry) => entry.rkey === input.rkey);

				const issued = outbox.enqueue({
					t: "forward",
					from: input.from,
					rkey: input.rkey,
					to: input.to,
					...(input.text !== undefined ? { text: input.text } : {}),
					...(input.facets?.length ? { facets: input.facets } : {}),
					forwardRkey: nextTid(),
					...(message ? { message } : {}),
				});

				return issued.settled;
			},
			outbox: {
				pendingCount: outbox.pendingCount,
				flush: outbox.flush,
				drain: outbox.drain,
			},
			onWriteFailed: (listener: (failure: WriteFailure) => void) => {
				writeFailureListeners.add(listener);

				return () => writeFailureListeners.delete(listener);
			},
			viewing,
			setViewing: (ref?: SpaceRef) => {
				if (ref) threadOpenedAt.put(ref, clock());

				setViewing(ref);
			},
			holdChannel,
			lastChannel,
			lastSpace: () => lastSpace(),
			bootReady,
			lastMessage: (ref: SpaceRef) => lastMessages[ref],
			setLastChannel,
			rememberedThread,
			rememberThread,
			isMuted: (ref: SpaceRef) =>
				source.preferences.isMuted(muteSubjectOf(ref)),
			setMuted: (ref: SpaceRef, muted: boolean) => {
				void source.preferences.setMuted(muteSubjectOf(ref), muted);
			},
			preferences: source.preferences,
			controls: source.preferences.controls,
			source,
			uploadLimit: () => source.uploadLimit(),
			simulation: () => simulation(),
			setSimulation: (next: Partial<Simulation>) => {
				source.setSimulation(next);
				setSimulationSignal(source.simulation());
				outbox.flush();
			},
			setControls: source.preferences.setControls,
			typing: (ref: SpaceRef) => source.typing(ref),
			catchUp,
			pauseCatchUp: backfill.cancel,
			dispose: () => {
				for (const { timer } of ownReactionOps.values()) {
					if (timer) clearTimeout(timer);
				}

				ownReactionOps.clear();
				tails.clear();
				summaryAnchors.clear();
				outbox.dispose();
				dispose();
			},
		};

		connectVoice(store);

		return store;
	});
};

export type DataStore = ReturnType<typeof createDataStore>;

export const DataContext = createContext<DataStore>();

const muteSubjectOf = (ref: SpaceRef): MuteSubject => {
	return isThreadSpace(ref)
		? { kind: "thread", thread: ref }
		: { kind: "channel", channel: ref };
};

export const useData = () => {
	const store = useContext(DataContext);

	if (!store) throw new Error("useData needs a DataContext provider");

	return store;
};
