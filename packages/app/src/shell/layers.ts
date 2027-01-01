import { SIGN_IN_PATH } from "../auth/callback";
import { DISCOVERY_ENABLED } from "./features";

export type Tab = "spaces" | "inbox" | "profile" | "settings";

export type Root = {
	tab: Tab;
	space?: string;
};

const TEXT_CHANNEL_TYPE = "social.colibri.beta.channel.text";

type ChannelTarget = { space: string; channel: string; channelType?: string };

export type ChatLayer = ChannelTarget & { kind: "chat"; message?: string };

export type MembersLayer = ChannelTarget & {
	kind: "members";
	thread?: string;
};

export type ThreadLayer = ChannelTarget & {
	kind: "thread";
	thread: string;
	via?: "threads";
	presentation?: "full";
	message?: string;
};

export const FULL_THREAD_SEGMENT = "full";
const MESSAGE_SEGMENT = "m";

export type ThreadsLayer = ChannelTarget & { kind: "threads" };

export type ThreadDraftLayer = ChannelTarget & {
	kind: "threadDraft";
	anchor?: string;
};

const THREAD_DRAFT_SEGMENT = "new";

type EditProfileLayer = { kind: "editProfile" };

export type SettingsLayer = { kind: "settings"; page?: string };

type InboxLayer = { kind: "inbox" };

const ADMIN_PAGES = [
	"overview",
	"profile",
	"messages",
	"transfer",
	"members",
	"emoji",
	"emoji-pack",
	"roles",
	"role",
	"invites",
	"invite",
	"channel",
	"channel-permissions",
	"channel-audience",
	"category",
	"category-permissions",
	"category-audience",
	"role-permissions",
	"role-members",
	"bridges",
	"bridge",
	"bridge-new",
	"bridge-connect",
	"bridge-code",
	"bridge-link",
	"hosting",
	"hosting-move",
] as const;

export type AdminPage = (typeof ADMIN_PAGES)[number];

export const NEW_ENTRY = "new";

export type AdminLayer = {
	kind: "admin";
	space: string;
	page: AdminPage;
	id?: string;
};

type CreateSpaceLayer = { kind: "createSpace" };
type LegacySpaceLayer = { kind: "legacySpace"; did: string };
type DiscoverLayer = { kind: "discover" };
export type JoinLayer = { kind: "join"; code: string; community?: string };
type PackLayer = { kind: "pack"; did: string; rkey: string };

export type NotFoundLayer = { kind: "notFound"; path: string };

type AppLayer =
	| CreateSpaceLayer
	| LegacySpaceLayer
	| DiscoverLayer
	| JoinLayer
	| PackLayer
	| NotFoundLayer;

const ADMIN_PARENT: Partial<Record<AdminPage, AdminPage>> = {
	role: "roles",
	invite: "invites",
	bridge: "bridges",
	"emoji-pack": "emoji",
	"bridge-new": "bridges",
	"bridge-connect": "bridge-new",
	"bridge-code": "bridge-new",
	"bridge-link": "bridges",
	"hosting-move": "hosting",
};

const STANDALONE_ADMIN: readonly AdminPage[] = ["channel", "category"];

export type ChannelLayer =
	| ChatLayer
	| MembersLayer
	| ThreadLayer
	| ThreadsLayer
	| ThreadDraftLayer;

export type Layer =
	| ChannelLayer
	| EditProfileLayer
	| SettingsLayer
	| InboxLayer
	| AdminLayer
	| AppLayer;

const CHANNEL_KINDS: readonly string[] = [
	"chat",
	"members",
	"thread",
	"threads",
	"threadDraft",
];

export const isChannelLayer = (
	layer: Layer | undefined,
): layer is ChannelLayer => {
	return !!layer && CHANNEL_KINDS.includes(layer.kind);
};

export const conversationStart = (layers: readonly Layer[]) => {
	return layers.findLastIndex((layer) => !isChannelLayer(layer)) + 1;
};

const OVERLAY_KINDS: readonly Layer["kind"][] = [
	"createSpace",
	"legacySpace",
	"discover",
	"join",
	"pack",
	"notFound",
];

const isOverlayLayer = (layer: Layer | undefined) => {
	return !!layer && OVERLAY_KINDS.includes(layer.kind);
};

export const isSheetLayer = (layer: Layer | undefined) => {
	return layer?.kind === "admin" && layer.page === "overview";
};

const PROFILE_EDIT_PATH = "/app/profile/edit";
const CREATE_SPACE_PATH = "/app/new";
const LEGACY_SPACE_PATH = "/app/legacy";
const DISCOVER_PATH = "/app/discover";
export const SETTINGS_PATH = "/app/settings";
const INBOX_PATH = "/app/inbox";

const adminPath = (layer: Omit<AdminLayer, "kind">) => {
	const base = `/app/c/${layer.space}/manage/${layer.page}`;

	return layer.id ? `${base}/${segment(layer.id)}` : base;
};

const adminLayers = (
	space: string,
	page: AdminPage,
	id?: string,
): AdminLayer[] => {
	const layer: AdminLayer = { kind: "admin", space, page };

	if (id) layer.id = id;
	if (page === "overview") return [layer];
	if (STANDALONE_ADMIN.includes(page)) return [layer];

	const overview: AdminLayer = { kind: "admin", space, page: "overview" };
	const parents: AdminLayer[] = [];

	for (
		let parent = ADMIN_PARENT[page];
		parent && parent !== "overview";
		parent = ADMIN_PARENT[parent]
	) {
		parents.unshift({ kind: "admin", space, page: parent });
	}

	return [overview, ...parents, layer];
};

export type Route = {
	root: Root;
	layers: Layer[];
};

const segment = (value: string) => {
	return encodeURIComponent(value);
};

export const rootPath = (root: Root) => {
	if (root.tab !== "spaces") return `/app/${root.tab}`;

	return root.space ? `/app/c/${root.space}` : "/app";
};

export const channelPath = (target: ChannelTarget) => {
	return `/app/c/${target.space}/${target.channelType ?? TEXT_CHANNEL_TYPE}/${segment(target.channel)}`;
};

export const layerPath = (layer: Layer) => {
	if (layer.kind === "editProfile") return PROFILE_EDIT_PATH;

	if (layer.kind === "settings") {
		return layer.page
			? `${SETTINGS_PATH}/${segment(layer.page)}`
			: SETTINGS_PATH;
	}

	if (layer.kind === "inbox") return INBOX_PATH;
	if (layer.kind === "createSpace") return CREATE_SPACE_PATH;

	if (layer.kind === "legacySpace") {
		return `${LEGACY_SPACE_PATH}/${segment(layer.did)}`;
	}

	if (layer.kind === "discover") return DISCOVER_PATH;

	if (layer.kind === "join") {
		return layer.community
			? `/app/invite/${layer.community}/${segment(layer.code)}`
			: `/app/invite/${segment(layer.code)}`;
	}

	if (layer.kind === "pack") return packPath(layer);
	if (layer.kind === "notFound") return layer.path;
	if (layer.kind === "admin") return adminPath(layer);

	const chat = channelPath(layer);

	if (layer.kind === "members") {
		return layer.thread
			? `${chat}/t/${segment(layer.thread)}/members`
			: `${chat}/members`;
	}

	if (layer.kind === "threads") return `${chat}/threads`;

	if (layer.kind === "thread") {
		const prefix = layer.via === "threads" ? `${chat}/threads` : chat;
		const path = `${prefix}/t/${segment(layer.thread)}`;

		return layer.presentation === "full"
			? `${path}/${FULL_THREAD_SEGMENT}`
			: path;
	}

	if (layer.kind === "threadDraft") {
		const draft = `${chat}/t/${THREAD_DRAFT_SEGMENT}`;

		return layer.anchor ? `${draft}/${segment(layer.anchor)}` : draft;
	}

	return chat;
};

export type MessageTarget = ChannelTarget & { thread?: string; rkey: string };

export const messagePath = (target: MessageTarget) => {
	const base = channelPath(target);
	const scope = target.thread ? `${base}/t/${segment(target.thread)}` : base;

	return `${scope}/${MESSAGE_SEGMENT}/${segment(target.rkey)}`;
};

export const messageTargetOf = (route: Route): MessageTarget | undefined => {
	const layer = route.layers.findLast(
		(entry) =>
			(entry.kind === "chat" || entry.kind === "thread") && !!entry.message,
	);

	if (layer?.kind !== "chat" && layer?.kind !== "thread") return undefined;
	if (!layer.message) return undefined;

	const target: MessageTarget = {
		space: layer.space,
		channel: layer.channel,
		rkey: layer.message,
	};

	if (layer.channelType) target.channelType = layer.channelType;
	if (layer.kind === "thread") target.thread = layer.thread;

	return target;
};

export const withoutMessages = (route: Route): Route => {
	return {
		root: route.root,
		layers: route.layers.map((layer) => {
			if (
				(layer.kind !== "chat" && layer.kind !== "thread") ||
				!layer.message
			) {
				return layer;
			}

			const { message: _message, ...rest } = layer;

			return rest;
		}),
	};
};

export const packPath = (target: { did: string; rkey: string }) => {
	return `/app/emoji/${target.did}/${segment(target.rkey)}`;
};

const packRoute = (did: string | undefined, rkey: string | undefined) => {
	return did?.startsWith("did:") && rkey
		? {
				root: { tab: "spaces" as const },
				layers: [{ kind: "pack" as const, did, rkey }],
			}
		: undefined;
};

export const routeRoot = (route: Route): Root | undefined => {
	return route.layers.length > 0 && route.layers.every(isOverlayLayer)
		? undefined
		: route.root;
};

export const pathAt = (route: Route, depth: number) => {
	const layer = route.layers[depth - 1];

	return layer ? layerPath(layer) : rootPath(route.root);
};

const TABS: readonly Tab[] = ["inbox", "profile", "settings"];

const decodeSegment = (part: string) => {
	try {
		return decodeURIComponent(part);
	} catch {
		return undefined;
	}
};

const notFoundRoute = (pathname: string): Route => {
	return {
		root: { tab: "spaces" },
		layers: [{ kind: "notFound", path: pathname }],
	};
};

export const joinArgs = (layer: JoinLayer): Record<string, string> => {
	const { code, community } = layer;

	return community ? { code, community } : { code };
};

const joinRoute = (rest: readonly string[]): Route | undefined => {
	const [first, second] = rest;

	if (!first || rest.length > 2) return undefined;

	if (rest.length === 1) {
		return { root: { tab: "spaces" }, layers: [{ kind: "join", code: first }] };
	}

	if (!first.startsWith("did:") || !second) return undefined;

	return {
		root: { tab: "spaces" },
		layers: [{ kind: "join", code: second, community: first }],
	};
};

const parseKnownPath = (parts: readonly string[]): Route | undefined => {
	const [app, head, space, channelType, channel, tail, thread, anchor, rest] =
		parts;

	const length = parts.length;

	if (length === 0) return { root: { tab: "spaces" }, layers: [] };
	if (app === "invite") return joinRoute(parts.slice(1));

	if (app === "emoji") {
		return length === 3 ? packRoute(head, space) : undefined;
	}

	if (app !== "app") return undefined;
	if (!head) return { root: { tab: "spaces" }, layers: [] };

	if (head === "emoji") {
		return length === 4 ? packRoute(space, channelType) : undefined;
	}

	if (`/${app}/${head}` === SIGN_IN_PATH && length === 2) {
		return { root: { tab: "spaces" }, layers: [] };
	}

	if (head === "profile" && space === "edit" && length === 3) {
		return { root: { tab: "profile" }, layers: [{ kind: "editProfile" }] };
	}

	if (head === "new" && length === 2) {
		return { root: { tab: "spaces" }, layers: [{ kind: "createSpace" }] };
	}

	if (head === "legacy" && space && length === 3) {
		return {
			root: { tab: "spaces" },
			layers: [{ kind: "legacySpace", did: space }],
		};
	}

	if (DISCOVERY_ENABLED && head === "discover" && length === 2) {
		return { root: { tab: "spaces" }, layers: [{ kind: "discover" }] };
	}

	if (head === "invite") return joinRoute(parts.slice(2));

	if (head === "settings" && length <= 3) {
		return {
			root: { tab: "settings" },
			layers: space ? [{ kind: "settings", page: space }] : [],
		};
	}

	if (TABS.includes(head as Tab)) {
		return length === 2
			? { root: { tab: head as Tab }, layers: [] }
			: undefined;
	}

	if (head !== "c" || !space?.startsWith("did:")) return undefined;

	const root: Root = { tab: "spaces", space };

	if (!channelType) return { root, layers: [] };

	if (channelType === "manage") {
		const page = (channel ?? "overview") as AdminPage;

		if (!ADMIN_PAGES.includes(page) || length > 6) return undefined;

		return { root, layers: adminLayers(space, page, tail) };
	}

	if (!channel) return undefined;

	const target = { space, channel, channelType };
	const chat: ChatLayer = { kind: "chat", ...target };

	if (!tail) return { root, layers: [chat] };

	if (tail === MESSAGE_SEGMENT) {
		if (!thread || length !== 7) return undefined;

		return { root, layers: [{ ...chat, message: thread }] };
	}

	if (tail === "members") {
		if (length > 6) return undefined;

		return { root, layers: [chat, { kind: "members", ...target }] };
	}

	if (tail === "t" && thread === THREAD_DRAFT_SEGMENT) {
		if (length > 8) return undefined;

		const draft: ThreadDraftLayer = { kind: "threadDraft", ...target };

		if (anchor) draft.anchor = anchor;

		return { root, layers: [chat, draft] };
	}

	if (tail === "t" && thread && anchor === "members") {
		if (length !== 8) return undefined;

		return {
			root,
			layers: [
				chat,
				{ kind: "thread", ...target, thread },
				{ kind: "members", ...target, thread },
			],
		};
	}

	if (tail === "t" && thread && anchor === MESSAGE_SEGMENT) {
		if (!rest || length !== 9) return undefined;

		return {
			root,
			layers: [chat, { kind: "thread", ...target, thread, message: rest }],
		};
	}

	if (tail === "t" && thread) {
		if (length > 8 || (anchor && anchor !== FULL_THREAD_SEGMENT)) {
			return undefined;
		}

		const layer: ThreadLayer = { kind: "thread", ...target, thread };

		if (anchor === FULL_THREAD_SEGMENT) layer.presentation = "full";

		return { root, layers: [chat, layer] };
	}

	if (tail === "threads") {
		const list: ThreadsLayer = { kind: "threads", ...target };

		if (!thread) return { root, layers: [chat, list] };
		if (thread !== "t" || !anchor || length > 8) return undefined;

		return {
			root,
			layers: [
				chat,
				list,
				{ kind: "thread", ...target, thread: anchor, via: "threads" },
			],
		};
	}

	return undefined;
};

export const parsePath = (pathname: string): Route => {
	const raw = pathname.split("/").filter(Boolean);
	const parts = raw.map(decodeSegment);

	const known = parts.every((part) => part !== undefined)
		? parseKnownPath(parts as string[])
		: undefined;

	return known ?? notFoundRoute(pathname);
};

export const sameLayer = (a: Layer | undefined, b: Layer | undefined) => {
	return !!a && !!b && layerPath(a) === layerPath(b);
};
