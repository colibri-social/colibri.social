import type { PreferenceStore } from "./preferences/store";

export type BlueskyClientID =
	| "anisota"
	| "blacksky"
	| "bluesky"
	| "custom"
	| "mu"
	| "northsky"
	| "parfait"
	| "witchsky";

export type BlueskyAlternative = {
	name: string;
	base: string;
	color: string | Array<string>;
	id: BlueskyClientID;
};

export const BSKY_ALTERNATIVES: Array<BlueskyAlternative> = [
	{ name: "Anisota", base: "anisota.net", color: "#ef8f06", id: "anisota" },
	{
		name: "Blacksky",
		base: "blacksky.community",
		color: "#6868b6",
		id: "blacksky",
	},
	{ name: "Bluesky", base: "bsky.app", color: "#0f73ff", id: "bluesky" },
	{ name: "Mu Social", base: "mu.social", color: "#db4aa6", id: "mu" },
	{
		name: "Northsky",
		base: "northsky.app",
		color: [
			"#2affba",
			"#31f4bd",
			"#53bccc",
			"#718ada",
			"#8a5fe5",
			"#9f3def",
			"#af22f6",
			"#bb0ffb",
			"#c204fe",
			"#c400ff",
		],
		id: "northsky",
	},
	{ name: "Parfait", base: "parfait.social", color: "#dfb956", id: "parfait" },
	{ name: "Witchsky", base: "witchsky.app", color: "#ed5345", id: "witchsky" },
];

const CUSTOM_BLUESKY_CLIENT: BlueskyAlternative = {
	name: "Custom",
	base: "",
	color: "var(--primary)",
	id: "custom",
};

const BSKY_CLIENT_OPTIONS: Array<BlueskyAlternative> = [
	...BSKY_ALTERNATIVES,
	CUSTOM_BLUESKY_CLIENT,
];

export type BlueskyClientPreference = {
	preferredBlueskyClient: BlueskyClientID | undefined;
	customBlueskyClientBase: string;
};

export type ResolvedBlueskyClient = {
	id: BlueskyClientID;
	name: string;
	base: string;
	accentColor: string;
	rewritesLinks: boolean;
};

export const normalizeBskyClientBase = (input: string): string | null => {
	const trimmed = input.trim().toLowerCase();

	if (trimmed.length === 0) return null;

	try {
		const { hostname } = new URL(
			/^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`,
		);

		return hostname.includes(".") ? hostname : null;
	} catch {
		return null;
	}
};

export const isKnownBlueskyClientID = (id: unknown): id is BlueskyClientID => {
	return typeof id === "string" && BSKY_CLIENT_OPTIONS.some((x) => x.id === id);
};

const accentColorOf = (color: string | Array<string>): string => {
	return typeof color === "string"
		? color
		: color[Math.floor(color.length / 2)];
};

const resolveAlternative = (
	alternative: BlueskyAlternative,
): ResolvedBlueskyClient => {
	return {
		id: alternative.id,
		name: alternative.name,
		base: alternative.base,
		accentColor: accentColorOf(alternative.color),
		rewritesLinks: true,
	};
};

const blueskyAlternative = BSKY_ALTERNATIVES.find((x) => x.id === "bluesky");

export const DEFAULT_BLUESKY_CLIENT: ResolvedBlueskyClient = {
	id: "bluesky",
	name: "Bluesky",
	base: "bsky.app",
	accentColor: blueskyAlternative
		? accentColorOf(blueskyAlternative.color)
		: "",
	rewritesLinks: false,
};

export const resolveBlueskyClient = (
	preference: BlueskyClientPreference,
): ResolvedBlueskyClient => {
	if (preference.preferredBlueskyClient === "custom") {
		const base = normalizeBskyClientBase(preference.customBlueskyClientBase);

		if (!base) return DEFAULT_BLUESKY_CLIENT;

		return {
			id: "custom",
			name: base,
			base,
			accentColor: accentColorOf(CUSTOM_BLUESKY_CLIENT.color),
			rewritesLinks: true,
		};
	}

	const alternative = BSKY_ALTERNATIVES.find(
		(x) => x.id === preference.preferredBlueskyClient,
	);

	return alternative ? resolveAlternative(alternative) : DEFAULT_BLUESKY_CLIENT;
};

export const buildBskyProfileUrl = (
	client: ResolvedBlueskyClient,
	identifier: string,
): string => {
	return `https://${client.base}/profile/${identifier}`;
};

export const blueskyClientOf = (
	preferences: Pick<PreferenceStore, "client">,
): ResolvedBlueskyClient => {
	const client = preferences.client();

	return resolveBlueskyClient({
		preferredBlueskyClient: isKnownBlueskyClientID(client.blueskyClient)
			? client.blueskyClient
			: undefined,
		customBlueskyClientBase: client.customBlueskyClientBase,
	});
};

export const setBlueskyClient = (
	preferences: Pick<PreferenceStore, "setClient">,
	client: BlueskyClientID | undefined,
	customBase?: string,
) => {
	return preferences.setClient({
		blueskyClient: client,
		...(customBase === undefined
			? {}
			: { customBlueskyClientBase: normalizeBskyClientBase(customBase) ?? "" }),
	});
};

const BLUESKY_HOSTS = new Set(BSKY_ALTERNATIVES.map((entry) => entry.base));

const PROFILE_PATH = /^\/profile\/[^/]+(?:\/.*)?$/;

export const rewriteBskyUrl = (
	uri: string,
	client: Pick<ResolvedBlueskyClient, "base" | "rewritesLinks">,
): string => {
	if (!client.rewritesLinks) return uri;

	let url: URL;

	try {
		url = new URL(uri);
	} catch {
		return uri;
	}

	if (url.protocol !== "https:" && url.protocol !== "http:") return uri;

	if (!BLUESKY_HOSTS.has(url.hostname) || url.hostname === client.base) {
		return uri;
	}

	if (!PROFILE_PATH.test(url.pathname)) return uri;

	url.hostname = client.base;

	return url.toString();
};

export const blueskyUrlRewriter = (
	preferences: Pick<PreferenceStore, "client">,
) => {
	return (uri: string): string =>
		rewriteBskyUrl(uri, blueskyClientOf(preferences));
};
