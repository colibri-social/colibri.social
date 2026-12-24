import type { SpaceRef } from "@colibri-social/sdk";
import { expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	DEV_PATH,
	HQ,
	main,
	mount,
	springCard,
	TEXT,
	until,
	wait,
} from "../../screens/channel/desktop-test-kit";
import { depthOf } from "../history-sync";

const DEV_REF = `at:space/${HQ}/${TEXT}/dev` as SpaceRef;

type Mounted = Awaited<ReturnType<typeof mount>>;

type Place = { key: string; top: number };

const channelPath = (channel: string) => {
	return `/app/c/${HQ}/${TEXT}/${channel}`;
};

const fullView = () => {
	return document.querySelector<HTMLElement>("[data-thread-full]");
};

const paneView = () => {
	return document.querySelector<HTMLElement>(
		"[data-shell-thread] [data-thread-view]",
	);
};

const channelView = () => {
	return main();
};

const threadRecords = ({ source }: Mounted) => {
	return source.world.spaces
		.filter((space) => space.did === HQ)
		.flatMap((space) => space.threads);
};

const threadRef = (mounted: Mounted, name: string) => {
	const record = threadRecords(mounted).find(
		(entry) => entry.view.name === name,
	);

	if (!record) throw new Error("Seed changed");

	return record.view.space;
};

const openChannel = async (channel: string) => {
	const row = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>(
				"[data-channel-row] [data-channel-name]",
			),
		)
			.find((element) => element.textContent === channel)
			?.closest("button");
	};

	await until(() => !!row());
	await userEvent.click(row() as HTMLElement);
	await until(() => location.pathname === channelPath(channel) && !fullView());
};

const cardButton = async () => {
	const card = await springCard();

	return card.matches("button")
		? card
		: (card.querySelector("button") as HTMLElement);
};

const openPane = async () => {
	(await cardButton()).click();
	await until(() => !!paneView());

	return location.pathname;
};

const openFull = async () => {
	(await cardButton()).dispatchEvent(
		new MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			shiftKey: true,
		}),
	);

	await until(() => !!fullView());

	return location.pathname;
};

const otherThreadRow = () => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[data-channel-thread]"),
	).find((element) => !element.textContent?.includes("Spring tuning"));
};

const openOtherThread = async () => {
	const before = location.pathname;

	await until(() => !!otherThreadRow());
	otherThreadRow()?.querySelector("button")?.click();
	await until(() => location.pathname !== before && !!fullView());
};

const showing = (pathname: string, view: () => HTMLElement | null) => {
	return () => location.pathname === pathname && !!view();
};

const fill = async ({ store }: Mounted, ref: SpaceRef) => {
	const feed = store.channel(ref);

	await until(() => feed.ready());

	for (let index = 0; index < 40; index++) {
		await feed.send({ text: `Filler ${index}` });
	}

	await wait(500);
};

const scrollerIn = (view: HTMLElement | null) => {
	return view?.querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	) as HTMLElement;
};

const topOf = (view: HTMLElement | null, key: string) => {
	const article = view?.querySelector<HTMLElement>(
		`article[data-message-key="${CSS.escape(key)}"]`,
	);

	if (!article) return undefined;

	return (
		article.getBoundingClientRect().top -
		scrollerIn(view).getBoundingClientRect().top
	);
};

const placeIn = (view: HTMLElement | null): Place => {
	for (const article of view?.querySelectorAll<HTMLElement>(
		"article[data-message-key]",
	) ?? []) {
		const key = article.dataset.messageKey as string;
		const top = topOf(view, key) ?? -1;

		if (top >= 0 && top < scrollerIn(view).clientHeight - 60) {
			return { key, top };
		}
	}

	throw new Error("No visible message");
};

const scrollUp = async (view: () => HTMLElement | null) => {
	await until(() => {
		return !!scrollerIn(view())?.querySelector("article[data-message-key]");
	});

	const element = scrollerIn(view());

	element.scrollTop = element.scrollHeight - element.clientHeight - 600;
	await wait(500);

	return placeIn(view());
};

const expectPlace = async (view: () => HTMLElement | null, place: Place) => {
	await until(() => topOf(view(), place.key) !== undefined);
	await wait(600);

	const top = topOf(view(), place.key) ?? 9999;

	expect(Math.abs(top - place.top)).toBeLessThanOrEqual(1);
};

it("walks back to a full-screen thread from another channel", async () => {
	const mounted = await mount();
	const thread = await openFull();

	await fill(mounted, threadRef(mounted, "Spring tuning"));

	const place = await scrollUp(fullView);

	await openChannel("general");
	history.back();
	await until(showing(thread, fullView));
	await expectPlace(fullView, place);
	history.forward();
	await until(() => location.pathname === channelPath("general"));
	expect(fullView()).toBeNull();
});

it("walks back to a full-screen thread from its own channel", async () => {
	const mounted = await mount();
	const thread = await openFull();

	await fill(mounted, threadRef(mounted, "Spring tuning"));

	const place = await scrollUp(fullView);

	await openChannel("dev");
	history.back();
	await until(showing(thread, fullView));
	await expectPlace(fullView, place);
	history.back();
	await until(() => location.pathname === DEV_PATH && !fullView());
});

it("walks back to the previous full-screen thread", async () => {
	const mounted = await mount();

	await mounted.store.channel(DEV_REF).createThread({ name: "Second thread" });

	const thread = await openFull();

	await fill(mounted, threadRef(mounted, "Spring tuning"));

	const place = await scrollUp(fullView);

	await openOtherThread();
	history.back();
	await until(showing(thread, fullView));
	await expectPlace(fullView, place);
});

it("walks back to a channel with its thread pane", async () => {
	const mounted = await mount();
	const thread = await openPane();

	await fill(mounted, threadRef(mounted, "Spring tuning"));
	await fill(mounted, DEV_REF);

	const channelPlace = await scrollUp(channelView);
	const panePlace = await scrollUp(paneView);

	await openChannel("general");
	expect(paneView()).toBeNull();
	history.back();
	await until(showing(thread, paneView));
	await expectPlace(channelView, channelPlace);
	await expectPlace(paneView, panePlace);
});

it("walks back to a thread that a dialog covered", async () => {
	await mount();

	const thread = await openFull();

	await userEvent.keyboard("{Control>},{/Control}");

	if (location.pathname === thread) {
		await userEvent.keyboard("{Meta>},{/Meta}");
	}

	await until(() => location.pathname.startsWith("/app/settings"));
	history.back();
	await until(showing(thread, fullView));
	await openChannel("general");
	history.back();
	await until(showing(thread, fullView));
});

it("closes a full-screen thread from the Chat tab", async () => {
	await mount();
	await openFull();

	const length = history.length;

	const tab = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>("[data-shell-header] label"),
		).find((label) => label.textContent?.startsWith("Chat"));
	};

	await until(() => !!tab());
	await userEvent.click(tab() as HTMLElement);
	await until(() => location.pathname === DEV_PATH && !fullView());
	expect(depthOf(history.state)).toBe(1);
	expect(history.length).toBe(length);
	history.forward();
	await until(() => !!fullView());
});
