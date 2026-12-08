import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { setLatency } from "../../data/mock/source";
import {
	articleWithText,
	cleanupMounted,
	HQ,
	main,
	mainEditor,
	mount,
	until,
	wait,
} from "./desktop-test-kit";

afterEach(() => {
	cleanupMounted();
	setLatency(0);
});

const ONE_PER_MINUTE = {
	messages: [{ windowMs: 60_000, channel: 1, space: 100, global: 100 }],
	reactions: [],
};

const devFeed = (store: Awaited<ReturnType<typeof mount>>["store"]) => {
	const hq = store.communities.value()?.find((entry) => entry.did === HQ);

	if (!hq) throw new Error("hq missing");

	const dev = store.space(hq).channelBySlug("dev");

	if (!dev) throw new Error("dev missing");

	return store.channel(dev.space);
};

const limitedBox = () => {
	return main().querySelector<HTMLElement>("div[data-limited]");
};

const slowDownDialog = () => {
	return Array.from(document.querySelectorAll('[role="dialog"]')).find(
		(dialog) => dialog.textContent?.includes("Slow down!"),
	);
};

const type = async (text: string) => {
	await userEvent.click(mainEditor());
	await userEvent.keyboard(text);
	await userEvent.keyboard("{Enter}");
};

it("turns the composer red and asks to slow down once sends queue up", async () => {
	await mount(undefined, undefined, {
		live: { epoch: () => undefined, rateLimits: () => ONE_PER_MINUTE },
	});

	for (const text of ["Burst one", "Burst two", "Burst three", "Burst four"]) {
		await type(text);
		await until(() => !!articleWithText(main(), text));
	}

	await until(() => !!limitedBox());
	expect(slowDownDialog()).toBeUndefined();

	await type("Burst five");
	await until(() => !!slowDownDialog());

	expect(articleWithText(main(), "Burst five")).toBeUndefined();
	expect(mainEditor().textContent).toContain("Burst five");
});

it("keeps the composer normal under the limit", async () => {
	await mount(undefined, undefined, {
		live: { epoch: () => undefined, rateLimits: () => ONE_PER_MINUTE },
	});

	await type("Only one");
	await until(() => !!articleWithText(main(), "Only one"));
	await wait(200);

	expect(limitedBox()).toBeNull();
});

it("shows a message the AppView dropped as not sent", async () => {
	const { store, source } = await mount();
	const feed = devFeed(store);

	await feed.send({ text: "Dropped by sync" });

	await until(
		() => articleWithText(main(), "Dropped by sync")?.dataset.state === "sent",
	);

	const rkey = feed
		.messages()
		.find((message) => message.text === "Dropped by sync")?.rkey;

	if (!rkey) throw new Error("sent message missing");

	source.emit({
		$type: "rateLimitedEvent",
		channel: feed.channel,
		collection: "social.colibri.beta.message",
		rkey,
		scope: "channel",
		windowMs: 1000,
		limit: 5,
	});

	await until(
		() =>
			articleWithText(main(), "Dropped by sync")?.dataset.state === "failed",
	);

	expect(articleWithText(main(), "Dropped by sync")?.textContent).toContain(
		"Not sent: you're sending messages too fast.",
	);
});
