import { afterEach, expect, it } from "vitest";
import { skeyOf } from "../../data/ids";
import {
	cleanupMounted,
	HQ,
	main,
	mount,
	springCard,
	until,
	wait,
} from "./desktop-test-kit";

afterEach(() => {
	cleanupMounted();
});

const cardButton = (card: HTMLElement) => {
	return (card.matches("button") ? card : card.querySelector("button")) ?? card;
};

const divider = () => {
	return main().querySelector<HTMLElement>("[data-new-messages]") ?? undefined;
};

const scroller = () => {
	return main().querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	) as HTMLElement;
};

const scrollToBottom = async () => {
	scroller().scrollTop = scroller().scrollHeight;
	await wait(300);
};

const openFullThread = async () => {
	cardButton(await springCard()).dispatchEvent(
		new MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			shiftKey: true,
		}),
	);

	await until(() => !!document.querySelector("[data-thread-full]"));
	await wait(300);
};

const closeFullThread = async () => {
	const chat = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>("[data-outlet='header'] label"),
		).find((label) => label.textContent === "Chat");
	};

	await until(() => !!chat());
	chat()?.click();
	await until(() => !document.querySelector("[data-thread-full]"));
	await wait(300);
};

it("clears the unread marker after returning from a full-screen thread", async () => {
	await mount();
	await until(() => !!divider());
	await openFullThread();
	await closeFullThread();
	expect(divider()).toBeUndefined();
});

it("marks messages that arrived during a full-screen thread", async () => {
	const { source } = await mount();
	const space = source.world.spaces.find((entry) => entry.did === HQ);

	const dev = space?.channels.find(
		(entry) => skeyOf(entry.view.space) === "dev",
	);

	const author = space?.members.find(
		(member) => member.actor.did !== source.world.viewerDid,
	)?.actor.did;

	if (!dev || !author) throw new Error("Seed changed");

	await until(() => !!divider());
	await openFullThread();
	await scrollToBottom();

	const arrived = source.simulateMessage({
		author,
		channel: dev.view.space,
		text: "Posted while the thread filled the screen",
	});

	await wait(300);
	await closeFullThread();
	await until(() => !!divider());

	const fresh = Array.from(main().querySelectorAll<HTMLElement>("*")).find(
		(element) =>
			element.childElementCount === 0 && element.textContent === arrived.text,
	);

	expect(fresh).toBeTruthy();

	const markerTop = divider()?.getBoundingClientRect().top ?? 0;
	const freshTop = fresh?.getBoundingClientRect().top ?? 0;

	expect(freshTop).toBeGreaterThan(markerTop);
	expect(freshTop - markerTop).toBeLessThan(200);
});

it("keeps the scroll position when messages arrive during a full-screen thread", async () => {
	const { source } = await mount();
	const space = source.world.spaces.find((entry) => entry.did === HQ);

	const dev = space?.channels.find(
		(entry) => skeyOf(entry.view.space) === "dev",
	);

	const author = space?.members.find(
		(member) => member.actor.did !== source.world.viewerDid,
	)?.actor.did;

	if (!dev || !author) throw new Error("Seed changed");

	await until(() => !!divider());
	await openFullThread();

	const before = scroller().scrollTop;

	source.simulateMessage({
		author,
		channel: dev.view.space,
		text: "Posted while you were reading further up",
	});

	await wait(300);
	await closeFullThread();
	expect(Math.abs(scroller().scrollTop - before)).toBeLessThanOrEqual(1);
});

it("keeps the channel unread while a thread fills the screen", async () => {
	const { store, source } = await mount();
	const space = source.world.spaces.find((entry) => entry.did === HQ);

	const dev = space?.channels.find(
		(entry) => skeyOf(entry.view.space) === "dev",
	);

	const author = space?.members.find(
		(member) => member.actor.did !== source.world.viewerDid,
	)?.actor.did;

	const community = store.spaceByKey(HQ);

	if (!dev || !author || !community) throw new Error("Seed changed");

	const unread = () => {
		return store.space(community).unread("dev");
	};

	await until(() => !unread().hasUnread);

	cardButton(await springCard()).dispatchEvent(
		new MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			shiftKey: true,
		}),
	);

	await until(() => !!document.querySelector("[data-thread-full]"));
	await wait(300);

	source.simulateMessage({
		author,
		channel: dev.view.space,
		text: "Channel news behind the full thread",
	});

	await wait(600);
	expect(unread().hasUnread).toBe(true);
});

it("reopens a full-screen thread at the place it was left", async () => {
	const { store, source } = await mount();

	const thread = source.world.spaces
		.flatMap((space) => space.threads)
		.find((entry) => entry.view.name === "Spring tuning");

	const author = source.world.spaces
		.find((entry) => entry.did === HQ)
		?.members.find((member) => member.actor.did !== source.world.viewerDid)
		?.actor.did;

	if (!thread || !author) throw new Error("Seed changed");

	const threadScroller = () => {
		return document.querySelector<HTMLElement>(
			"[data-thread-full] [data-message-list-scroller]",
		) as HTMLElement;
	};

	await openFullThread();
	await until(() => store.channel(thread.view.space).ready());

	for (let index = 0; index < 40; index++) {
		source.simulateMessage({
			author,
			channel: thread.view.space,
			text: `Thread filler ${index}`,
		});
	}

	await wait(500);
	threadScroller().scrollTop = 400;
	await wait(500);

	const before = threadScroller().scrollTop;

	expect(before).toBeGreaterThan(0);
	await closeFullThread();
	await openFullThread();
	await wait(500);
	expect(Math.abs(threadScroller().scrollTop - before)).toBeLessThanOrEqual(1);
});
