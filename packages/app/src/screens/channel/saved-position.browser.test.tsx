import type { SpaceRef } from "@colibri-social/sdk";
import { expect, it } from "vitest";
import { skeyOf } from "../../data/ids";
import { setLatency } from "../../data/mock/source";
import { HQ, main, mount, TEXT, until, wait } from "./desktop-test-kit";

const DEV_REF = `at:space/${HQ}/${TEXT}/dev` as SpaceRef;

type Mounted = Awaited<ReturnType<typeof mount>>;

const scroller = () => {
	return main().querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	) as HTMLElement;
};

const gap = () => {
	const element = scroller();

	return element.scrollHeight - element.scrollTop - element.clientHeight;
};

const row = (name: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[data-channel-row]"),
	).find((element) => element.textContent?.trim().startsWith(name));
};

const open = async (name: string) => {
	const target = row(name);

	if (!target) throw new Error(`No row for ${name}`);

	(target.matches("button, a")
		? target
		: (target.querySelector<HTMLElement>("button, a") ?? target)
	).click();

	await until(() => location.pathname.endsWith(`/${name}`));

	await until(
		() =>
			main().querySelector<HTMLElement>("[data-message-list-content]")?.style
				.opacity === "" && !!main().querySelector("article[data-message-key]"),
	);

	await wait(500);
};

const topOf = (key: string) => {
	const article = main().querySelector<HTMLElement>(
		`article[data-message-key="${CSS.escape(key)}"]`,
	);

	if (!article) return undefined;

	return (
		article.getBoundingClientRect().top - scroller().getBoundingClientRect().top
	);
};

const visibleKeys = () => {
	return Array.from(
		main().querySelectorAll<HTMLElement>("article[data-message-key]"),
	)
		.map((article) => article.dataset.messageKey as string)
		.filter((key) => {
			const top = topOf(key) ?? -1;

			return top >= 0 && top < scroller().clientHeight - 60;
		});
};

const fill = async ({ store }: Mounted) => {
	const feed = store.channel(DEV_REF);

	await until(() => feed.ready());

	for (let index = 0; index < 40; index++) {
		await feed.send({ text: `Filler ${index}` });
	}

	await wait(500);
};

const scrollUp = async (distance = 600) => {
	const element = scroller();

	element.scrollTop = element.scrollHeight - element.clientHeight - distance;
	await wait(500);

	const [key] = visibleKeys();

	if (!key) throw new Error("No visible message");

	return { key, top: topOf(key) as number };
};

const expectPlace = (place: { key: string; top: number }) => {
	expect(Math.abs((topOf(place.key) ?? 9999) - place.top)).toBeLessThanOrEqual(
		1,
	);
};

const otherAuthor = ({ source }: Mounted) => {
	const author = source.world.spaces
		.find((entry) => entry.did === HQ)
		?.members.find((member) => member.actor.did !== source.world.viewerDid)
		?.actor.did;

	if (!author) throw new Error("Seed changed");

	return author;
};

const receive = (mounted: Mounted, count: number) => {
	const author = otherAuthor(mounted);

	for (let index = 0; index < count; index++) {
		mounted.source.simulateMessage({
			author,
			channel: DEV_REF,
			text: `While away ${index}`,
		});
	}
};

const evictDev = async ({ store, source }: Mounted) => {
	const refs = source.world.spaces
		.flatMap((space) => [
			...space.channels.map((entry) => entry.view.space),
			...space.threads.map((entry) => entry.view.space),
		])
		.filter((ref) => ref !== DEV_REF && skeyOf(ref) !== "general")
		.slice(0, 9);

	expect(refs.length).toBe(9);

	for (const ref of refs) store.channel(ref).enter(false);

	expect(store.scrollPositions.has(DEV_REF)).toBe(true);
};

it("returns to the same place after visiting another channel", async () => {
	const mounted = await mount();

	await fill(mounted);

	const place = await scrollUp();

	await open("general");
	await open("dev");
	expectPlace(place);
});

it("keeps the place and the unread state when messages arrive while away", async () => {
	const mounted = await mount();

	await fill(mounted);

	const place = await scrollUp();
	const community = mounted.store.spaceByKey(HQ);

	if (!community) throw new Error("Seed changed");

	const unread = () => {
		return mounted.store.space(community).unread("dev").hasUnread;
	};

	await until(() => !unread());
	await open("general");
	receive(mounted, 3);
	await until(unread);
	await open("dev");
	expectPlace(place);
	expect(main().textContent).toContain("3 new messages");
	expect(unread()).toBe(true);

	scroller().scrollTop = scroller().scrollHeight;
	await until(() => !unread());
});

it("opens at the bottom after leaving at the bottom", async () => {
	const mounted = await mount();

	await fill(mounted);
	scroller().scrollTop = scroller().scrollHeight;
	await wait(500);
	await open("general");
	await open("dev");
	expect(gap()).toBeLessThanOrEqual(1);
});

it("loads the saved message again after the channel left memory", async () => {
	const mounted = await mount();

	receive(mounted, 120);
	await wait(500);

	const place = await scrollUp(3000);
	const { store, source } = mounted;
	const requests: (string | undefined)[] = [];
	const listMessages = source.listMessages;

	await open("general");
	await evictDev(mounted);

	source.listMessages = (params) => {
		if (params.channel === DEV_REF) requests.push(params.around);

		return listMessages(params);
	};

	setLatency(100);
	await open("dev");
	await wait(300);
	expect(requests.some(Boolean)).toBe(true);
	expect(store.channel(DEV_REF).ready()).toBe(true);
	expectPlace(place);
});

it("uses a neighboring message when the saved one was deleted", async () => {
	const mounted = await mount();

	await fill(mounted);
	await scrollUp();

	const saved = mounted.store.scrollPositions.get(DEV_REF)?.candidates ?? [];
	const [first, second] = saved;

	if (!first || !second) throw new Error("No saved position");

	await open("general");
	await mounted.store.channel(DEV_REF).remove(first.key);
	await open("dev");
	expect(gap()).toBeGreaterThan(300);

	const key = mounted.store.nonceFor(second.key) ?? second.key;

	expect(Math.abs((topOf(key) ?? 9999) - second.top)).toBeLessThan(40);
});

it("opens a requested message over the saved place", async () => {
	const mounted = await mount();

	await fill(mounted);

	const place = await scrollUp(1800);
	const last = mounted.store.channel(DEV_REF).messages().at(-1);

	if (!last) throw new Error("No messages");

	await open("general");
	mounted.store.jumps.request({ channel: DEV_REF, rkey: last.rkey });
	await open("dev");
	await wait(500);

	const key = mounted.store.nonceFor(last.rkey) ?? last.rkey;

	expect(topOf(key)).toBeLessThan(scroller().clientHeight);
	expect(topOf(place.key) ?? -9999).toBeLessThan(0);
});
