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

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const GIF = "https://tenor.com/view/dancing-bird-gif-123";

const devChannel = (store: Awaited<ReturnType<typeof mount>>["store"]) => {
	const hq = store.communities.value()?.find((entry) => entry.did === HQ);

	if (!hq) throw new Error("hq missing");

	const space = store.space(hq);
	const dev = space.channelBySlug("dev");

	if (!dev) throw new Error("dev missing");

	return { space, dev };
};

const postGif = async (
	mounted: Awaited<ReturnType<typeof mount>>,
	text: string,
) => {
	const { store, source } = mounted;
	const { dev } = devChannel(store);
	const feed = store.channel(dev.space);

	const other = feed
		.messages()
		.find((entry) => entry.author.did !== store.viewer.did)?.author.did;

	if (!other) throw new Error("no other author");

	const created = source.simulateMessage({
		author: other,
		channel: feed.channel,
		text: `${text} ${GIF}`,
	});

	source.emit({
		$type: "messageEvent",
		event: "update",
		channel: feed.channel,
		message: {
			...created,
			facets: [
				{
					index: {
						byteStart: text.length + 1,
						byteEnd: text.length + 1 + GIF.length,
					},
					features: [
						{ $type: "social.colibri.beta.richtext.facet#link", uri: GIF },
					],
				},
			],
			embeds: [
				{
					uri: GIF,
					title: "Dancing bird",
					image: {
						url: "https://media.tenor.com/bird.gif",
						width: 200,
						height: 200,
					},
				},
			],
		} as typeof created,
	});

	await until(() => !!articleWithText(main(), text));
	await wait(100);

	return articleWithText(main(), text) as HTMLElement;
};

it("shows a GIF link inline when its author may attach files", async () => {
	const mounted = await mount();
	const row = await postGif(mounted, "Allowed gif");

	expect(row.querySelector("[data-inline-media]")).not.toBeNull();
});

it("keeps a GIF link plain when its author may not attach files", async () => {
	const mounted = await mount();
	const { space, dev } = devChannel(mounted.store);
	const members = space.roles.value()?.find((role) => role.default);

	if (!members) throw new Error("no default role");

	await mounted.store.channels.update({
		channel: dev.space,
		permissionOverrides: [
			{ role: members.rkey, allow: [], deny: ["message.attach"] },
		],
	});

	const row = await postGif(mounted, "Denied gif");

	expect(row.querySelector("[data-inline-media]")).toBeNull();
	expect(row.querySelector(`a[href="${GIF}"]`)).not.toBeNull();
});
