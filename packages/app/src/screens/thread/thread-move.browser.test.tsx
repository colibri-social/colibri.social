import type { SpaceRef, ThreadView } from "@colibri-social/sdk";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import {
	createMockSource,
	type MockSource,
	setLatency,
} from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";
import { DEV_PATH, HQ, mount, TEXT, until } from "../channel/desktop-test-kit";

const GENERAL_REF = `at:space/${HQ}/${TEXT}/general` as SpaceRef;
const GENERAL_PATH = `/app/c/${HQ}/${TEXT}/general`;
const THREAD = "spring-tuning";

let disposeMobile: (() => void) | undefined;

afterEach(() => {
	disposeMobile?.();
	disposeMobile = undefined;
});

const recordOf = (source: MockSource) => {
	const record = source.world.spaces
		.flatMap((space) => space.threads)
		.find((entry) => entry.view.name === "Spring tuning");

	if (!record) throw new Error("Seed changed");

	return record;
};

const moveToGeneral = (source: MockSource) => {
	const record = recordOf(source);

	record.view = { ...record.view, channel: GENERAL_REF } as ThreadView;
	source.emit({ $type: "threadEvent", event: "update", thread: record.view });
};

const threadRows = () => {
	const pane =
		document.querySelector("[data-pane][data-pane-active]") ??
		document.querySelector("[data-thread-view]");

	return (
		pane?.querySelectorAll(
			"[data-message-list-scroller] article[data-message-key]",
		).length ?? 0
	);
};

const threadUnavailable = () => {
	return !!document
		.querySelector("[data-pane][data-pane-active]")
		?.textContent?.includes("This thread doesn't exist anymore");
};

const memberRows = () => {
	return document.querySelectorAll("[data-member-list] button").length;
};

const mountMobile = async (
	path: string,
	prepare?: (source: MockSource) => void,
) => {
	setLatency(0);
	await page.viewport(402, 874);
	history.replaceState(null, "", path);

	const source = createMockSource({ live: false });

	prepare?.(source);

	const store = createDataStore(source);
	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	disposeMobile = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	return { source, store };
};

describe("moving a thread someone is viewing", () => {
	it("takes the split view and the sidebar along to the new channel", async () => {
		const { source } = await mount(`${DEV_PATH}/t/${THREAD}`);

		await until(() => threadRows() > 1);

		const before = threadRows();

		moveToGeneral(source);
		await until(() => location.pathname === `${GENERAL_PATH}/t/${THREAD}`);
		await until(() => threadRows() === before);

		const row = Array.from(
			document.querySelectorAll<HTMLElement>("[data-channel-thread]"),
		).find((element) => element.textContent?.includes("Spring tuning"));

		expect(
			row?.closest("[data-channel-id]")?.getAttribute("data-channel-id"),
		).toContain("general");

		history.back();
		await until(() => !document.querySelector("[data-shell-thread]"));
		await until(() => location.pathname === GENERAL_PATH);
	});

	it("keeps a full-width thread and its member list open", async () => {
		const { source } = await mount(`${DEV_PATH}/t/${THREAD}/full`);

		await until(() => threadRows() > 1 && memberRows() > 0);

		const rows = threadRows();
		const members = memberRows();

		moveToGeneral(source);
		await until(() => location.pathname === `${GENERAL_PATH}/t/${THREAD}/full`);
		await until(() => threadRows() === rows && memberRows() === members);
	});

	it("opens a link that still names the previous channel", async () => {
		await mountMobile(`${DEV_PATH}/t/${THREAD}`, (source) => {
			const record = recordOf(source);

			record.view = { ...record.view, channel: GENERAL_REF } as ThreadView;
		});

		await until(() => location.pathname === `${GENERAL_PATH}/t/${THREAD}`);
		await until(() => threadRows() > 1);
	});

	it("says so when the thread is deleted", async () => {
		const { source } = await mountMobile(`${DEV_PATH}/t/${THREAD}`);

		await until(() => threadRows() > 1);

		source.emit({
			$type: "threadRemovedEvent",
			space: recordOf(source).view.space,
		});

		await until(() => threadUnavailable());

		expect(location.pathname).toBe(`${DEV_PATH}/t/${THREAD}`);
	});

	it("takes the thread and its member list along on mobile", async () => {
		const { source } = await mountMobile(`${DEV_PATH}/t/${THREAD}/members`);

		await until(() => memberRows() > 0);

		const before = memberRows();

		moveToGeneral(source);

		await until(
			() => location.pathname === `${GENERAL_PATH}/t/${THREAD}/members`,
		);

		await until(() => memberRows() === before);
		history.back();
		await until(() => location.pathname === `${GENERAL_PATH}/t/${THREAD}`);
		await until(() => threadRows() > 1);
		history.back();
		await until(() => location.pathname === GENERAL_PATH);
	});
});
