import { afterEach, expect, it } from "vitest";
import { setLatency } from "../../data/mock/source";
import {
	articleWithText,
	cleanupMounted,
	main,
	mount,
	until,
	wait,
} from "./desktop-test-kit";

afterEach(() => {
	cleanupMounted();
	setLatency(0);
});

const devFeed = (store: Awaited<ReturnType<typeof mount>>["store"]) => {
	const hq = store.communities
		.value()
		?.find((entry) => entry.did === "did:plc:colibrihqspace2a4b6c8d");

	if (!hq) throw new Error("hq missing");

	const dev = store.space(hq).channelBySlug("dev");

	if (!dev) throw new Error("dev missing");

	return store.channel(dev.space);
};

it("drops link embeds for links that open inside the app", async () => {
	const { store, source } = await mount();
	const feed = devFeed(store);

	const other = feed
		.messages()
		.find((entry) => entry.author.did !== store.viewer.did)?.author.did;

	if (!other) throw new Error("no other author");

	const created = source.simulateMessage({
		author: other,
		channel: feed.channel,
		text: "Two links",
	});

	source.emit({
		$type: "messageEvent",
		event: "update",
		channel: feed.channel,
		message: {
			...created,
			embeds: [
				{
					uri: "https://colibri.social/app/c/did:plc:colibrihqspace2a4b6c8d/social.colibri.beta.channel.text/dev",
					title: "Colibri",
					description: "The app itself.",
				},
				{
					uri: "https://example.com/article",
					title: "An article",
					description: "Something to read.",
				},
			],
		} as typeof created,
	});

	await until(
		() =>
			!!articleWithText(main(), "Two links")?.querySelector(
				"[data-link-embed]",
			),
	);

	await wait(100);

	const row = articleWithText(main(), "Two links") as HTMLElement;
	const cards = [...row.querySelectorAll("[data-link-embed]")];

	expect(cards).toHaveLength(1);
	expect(cards[0]?.textContent).toContain("An article");
	expect(row.textContent).not.toContain("The app itself.");
});

it("shows link embeds inside a forwarded message", async () => {
	const { store, source } = await mount();
	const feed = devFeed(store);

	const other = feed
		.messages()
		.find((entry) => entry.author.did !== store.viewer.did)?.author.did;

	if (!other) throw new Error("no other author");

	const article = "https://example.com/forwarded";

	const created = source.simulateMessage({
		author: other,
		channel: feed.channel,
		text: "Look at this",
	});

	source.emit({
		$type: "messageEvent",
		event: "update",
		channel: feed.channel,
		message: {
			...created,
			forward: {
				source: { space: feed.channel, did: other, rkey: "3aaa" },
				sourceName: "dev",
				createdAt: created.createdAt,
				text: article,
				facets: [
					{
						index: { byteStart: 0, byteEnd: article.length },
						features: [
							{
								$type: "social.colibri.beta.richtext.facet#link",
								uri: article,
							},
						],
					},
				],
				attachments: [],
				embeds: [
					{
						uri: article,
						title: "A forwarded article",
						description: "Something to read.",
					},
				],
			},
		} as typeof created,
	});

	await until(
		() =>
			!!articleWithText(main(), "Look at this")?.querySelector(
				"[data-link-embed]",
			),
	);

	const row = articleWithText(main(), "Look at this") as HTMLElement;
	const cards = [...row.querySelectorAll("[data-link-embed]")];

	expect(cards).toHaveLength(1);
	expect(cards[0]?.textContent).toContain("A forwarded article");
});
