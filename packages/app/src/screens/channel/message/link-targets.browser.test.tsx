import { clientOrigin } from "@colibri-social/lib";
import { describe, expect, it } from "vitest";
import {
	type LinkTargetContext,
	linkTargetFor,
	packLinkTarget,
	webtileLinkOf,
} from "./link-targets";

const SPACE = "did:plc:space";
const OTHER = "did:plc:other";
const TEXT = "social.colibri.beta.channel.text";
const THREAD = "social.colibri.beta.channel.thread";
const CHANNEL_REF = `at:space/${SPACE}/${TEXT}/general`;
const THREAD_REF = `at:space/${SPACE}/${THREAD}/3kthread`;

const context: LinkTargetContext = {
	space: SPACE,
	threadChannel: (thread) => (thread === THREAD_REF ? CHANNEL_REF : undefined),
	pack: ({ rkey }) => (rkey === "3kowls" ? { name: "Owls" } : undefined),
};

const TILE = "at://did:plc:abc/ing.dasl.masl/game";
const TILE_PAGE = "https://appmosphe.re/@did:plc:abc/game";
const withTiles: LinkTargetContext = { ...context, webtiles: true };

describe("message links", () => {
	it("maps a channel message link to a message chip", () => {
		const href = `https://colibri.social/app/c/${SPACE}/${TEXT}/general/m/3kmsg`;

		expect(linkTargetFor(href, context)).toEqual({
			kind: "message",
			space: SPACE,
			channel: "general",
			rkey: "3kmsg",
			href,
		});
	});

	it("leaves the uri off a message link without an author", () => {
		const href = `https://colibri.social/app/c/${SPACE}/${TEXT}/general/m/3kmsg`;

		expect(linkTargetFor(href, context)).not.toHaveProperty("uri");
	});

	it("maps a thread message link to a message chip", () => {
		const href = `https://colibri.social/app/c/${SPACE}/${TEXT}/general/t/3kthread/m/3kmsg`;

		expect(linkTargetFor(href, context)).toEqual({
			kind: "message",
			space: SPACE,
			channel: "general",
			thread: "3kthread",
			rkey: "3kmsg",
			href,
		});
	});

	it("maps a message in another space to a foreign message chip", () => {
		const href = `https://colibri.social/app/c/${OTHER}/${TEXT}/general/m/3kmsg`;

		expect(linkTargetFor(href, context)).toEqual({
			kind: "message",
			space: OTHER,
			foreign: true,
			channel: "general",
			rkey: "3kmsg",
			href,
		});
	});

	it("maps a channel in another space to a foreign channel chip", () => {
		const href = `https://colibri.social/app/c/${OTHER}/${TEXT}/general`;

		expect(linkTargetFor(href, context)).toEqual({
			kind: "channel",
			channel: "general",
			space: OTHER,
			href,
			uri: `at:space/${OTHER}/${TEXT}/general`,
		});
	});

	it("keeps the app link on a thread in another space", () => {
		const href = `https://colibri.social/app/c/${OTHER}/${TEXT}/general/t/3kthread`;

		expect(linkTargetFor(href, context)).toEqual({
			kind: "thread",
			channel: "general",
			thread: "3kthread",
			space: OTHER,
			href,
			uri: `at:space/${OTHER}/${THREAD}/3kthread`,
		});
	});

	it("maps a channel at uri to a channel chip", () => {
		expect(linkTargetFor(CHANNEL_REF, context)).toEqual({
			kind: "channel",
			channel: "general",
			uri: CHANNEL_REF,
		});
	});

	it("maps a thread at uri to a thread chip with an app link", () => {
		expect(linkTargetFor(THREAD_REF, context)).toEqual({
			kind: "thread",
			channel: "general",
			thread: "3kthread",
			href: `${clientOrigin()}/app/c/${SPACE}/${TEXT}/general/t/3kthread`,
			uri: THREAD_REF,
		});
	});

	it("maps a message at uri in a channel to a message chip", () => {
		const uri = `${CHANNEL_REF}/did:plc:lou/social.colibri.beta.message/3kmsg`;

		expect(linkTargetFor(uri, context)).toEqual({
			kind: "message",
			space: SPACE,
			channel: "general",
			rkey: "3kmsg",
			href: `${clientOrigin()}/app/c/${SPACE}/${TEXT}/general/m/3kmsg`,
			uri,
		});
	});

	it("maps a message at uri in a thread to a message chip", () => {
		const uri = `${THREAD_REF}/did:plc:lou/social.colibri.beta.message/3kmsg`;

		expect(linkTargetFor(uri, context)).toEqual({
			kind: "message",
			space: SPACE,
			channel: "general",
			thread: "3kthread",
			rkey: "3kmsg",
			href: `${clientOrigin()}/app/c/${SPACE}/${TEXT}/general/t/3kthread/m/3kmsg`,
			uri,
		});
	});

	it("maps a channel at uri in another space to a foreign channel chip", () => {
		const uri = `at://${OTHER}/space/${TEXT}/general`;

		expect(linkTargetFor(uri, context)).toEqual({
			kind: "channel",
			channel: "general",
			space: OTHER,
			href: `${clientOrigin()}/app/c/${OTHER}/${TEXT}/general`,
			uri: `at:space/${OTHER}/${TEXT}/general`,
		});
	});

	it("maps a webtile link to a webtile chip", () => {
		const expected = { kind: "webtile", uri: TILE, href: TILE_PAGE };

		expect(linkTargetFor(TILE, withTiles)).toEqual(expected);
		expect(linkTargetFor(TILE_PAGE, withTiles)).toEqual(expected);
	});

	it("dont map a webtile link to a webtile chip when experiment is off", () => {
		expect(linkTargetFor(TILE, context)).not.toMatchObject({
			kind: "webtile",
		});

		expect(linkTargetFor(TILE_PAGE, context)).not.toMatchObject({
			kind: "webtile",
		});
	});
});

describe("other at uris", () => {
	it("opens a foreign record on pdsls", () => {
		const uri = "at://did:plc:abc/app.bsky.feed.post/3kpost";

		expect(linkTargetFor(uri, context)).toEqual({
			kind: "external",
			href: `https://pdsls.dev/${uri}`,
		});
	});

	it("opens a thread it can't place on pdsls", () => {
		const uri = `at://${SPACE}/space/${THREAD}/3kunknown`;

		expect(linkTargetFor(uri, context)).toEqual({
			kind: "external",
			href: `https://pdsls.dev/${uri}`,
		});
	});

	it("opens a space record outside the message collection on pdsls", () => {
		const uri = `${CHANNEL_REF}/did:plc:lou/social.colibri.beta.reaction/3kr`;

		expect(linkTargetFor(uri, context)).toEqual({
			kind: "external",
			href: `https://pdsls.dev/${uri}`,
		});
	});

	it("opens a message outside a space on pdsls", () => {
		const uri = "at://did:plc:lou/social.colibri.beta.message/3kmsg";

		expect(linkTargetFor(uri, context)).toEqual({
			kind: "external",
			href: `https://pdsls.dev/${uri}`,
		});
	});
});

describe("pack links", () => {
	const owls = {
		kind: "pack",
		did: "did:plc:lou",
		rkey: "3kowls",
		href: `${clientOrigin()}/app/emoji/did:plc:lou/3kowls`,
		name: "Owls",
		uri: "at://did:plc:lou/blue.moji.packs.pack/3kowls",
	};

	it.each([
		"https://colibri.social/emoji/did:plc:lou/3kowls",
		"https://colibri.social/app/emoji/did:plc:lou/3kowls",
		"https://moji.blue/packs/did:plc:lou/3kowls",
		"at://did:plc:lou/blue.moji.packs.pack/3kowls",
	])("maps %s to a pack chip", (uri) => {
		expect(linkTargetFor(uri, context)).toEqual(owls);
	});

	it("leaves the name out while the pack loads", () => {
		expect(
			linkTargetFor("https://moji.blue/packs/did:plc:lou/3kother", context),
		).toEqual({
			kind: "pack",
			did: "did:plc:lou",
			rkey: "3kother",
			href: `${clientOrigin()}/app/emoji/did:plc:lou/3kother`,
			uri: "at://did:plc:lou/blue.moji.packs.pack/3kother",
		});
	});

	it("ignores other moji.blue pages and emoji item uris", () => {
		expect(packLinkTarget("https://moji.blue/packs/lou/3kowls")).toBe(
			undefined,
		);

		expect(
			packLinkTarget("at://did:plc:lou/blue.moji.collection.item/owl"),
		).toBe(undefined);
	});
});

describe("webtile links", () => {
	it.each([
		[
			"at://did:plc:schromp/ing.dasl.masl/tilename",
			"at://did:plc:schromp/ing.dasl.masl/tilename",
		],
		[
			"https://appmosphe.re/@did:plc:schromp/tilename",
			"at://did:plc:schromp/ing.dasl.masl/tilename",
		],
		[
			"https://appmosphe.re/@schr.mp/tilename",
			"at://schr.mp/ing.dasl.masl/tilename",
		],
	])("reads webtile link %s", (uri, expected) => {
		expect(webtileLinkOf(uri)).toBe(expected);
	});

	it.each([
		"at://did:plc:abc/app.bsky.feed.post/snake", // wrong collection
		"at://did:plc:abc/ing.dasl.masl", // no rkey
		"at://did:plc:abc/ing.dasl.masl/", // empty rkey
		"at://did:plc:abc/ing.dasl.masl/snake/", // trailing slash
		"at://did:plc:abc/ing.dasl.masl/snake/extra", // extra segment
		"at://did:plc:abc", // repo only
		"at:///ing.dasl.masl/snake", // empty repo

		"http://appmosphe.re/@alice.bsky.social/snake", // not https
		"https://evil.example/@alice.bsky.social/snake", // other host
		"https://appmosphe.re.evil.example/@alice.bsky.social/snake", // lookalike host
		"https://sub.appmosphe.re/@alice.bsky.social/snake", // subdomain other than www
		"https://appmosphe.re/alice.bsky.social/snake", // actor without @
		"https://appmosphe.re/@/snake", // empty actor
		"https://appmosphe.re/@alice.bsky.social", // no rkey
		"https://appmosphe.re/@alice.bsky.social/snake/extra", // extra segment
		"https://appmosphe.re/", // home page

		"not a url",
	])("ignores non webtile link %s", (uri) => {
		expect(webtileLinkOf(uri)).toBe(undefined);
	});
});
