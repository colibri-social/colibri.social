import { render } from "solid-js/web";
import { afterEach, beforeEach, expect, it } from "vitest";
import "../../app.css";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const GENERAL_PATH = `/app/c/${HQ}/social.colibri.beta.channel.text/general`;

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

let stop: (() => void) | undefined;
let host: HTMLDivElement | undefined;
let originalPath = "/";

beforeEach(() => {
	originalPath = location.pathname + location.search;
});

afterEach(() => {
	stop?.();
	host?.remove();
	history.replaceState(null, "", originalPath);
});

const rowWithText = (root: HTMLElement, text: string) => {
	return Array.from(root.querySelectorAll<HTMLElement>("article")).find(
		(article) =>
			article.querySelector("[data-message-body], [data-rich-text]")
				?.textContent === text ||
			Array.from(article.querySelectorAll("p")).some(
				(paragraph) => paragraph.textContent === text,
			),
	);
};

it("opens the parent of a moved reply in its own channel", async () => {
	setLatency(0);
	history.replaceState(null, "", GENERAL_PATH);

	const store = createDataStore(createMockSource({ live: false }));

	host = document.createElement("div");
	host.style.cssText = "position:fixed;inset:0;width:402px;height:874px";
	document.body.append(host);

	const root = host;

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		root,
	);

	await until(
		() =>
			root.querySelectorAll('[data-pane-index="1"] [data-message]').length > 0,
	);

	const community = store.communities
		.value()
		?.find((entry) => entry.did === HQ);

	if (!community) throw new Error("hq missing");

	const space = store.space(community);
	const dev = space.channelBySlug("dev");
	const general = space.channelBySlug("general");

	if (!dev || !general) throw new Error("channels missing");

	const devFeed = store.channel(dev.space);

	await until(() => devFeed.ready());

	const own = (text: string) => {
		return devFeed
			.messages()
			.find(
				(message) =>
					message.text === text && message.author.did === store.viewer.did,
			);
	};

	await devFeed.send({ text: "Reply target" });

	const original = own("Reply target");

	if (!original) throw new Error("original missing");

	await devFeed.send({ text: "Moved reply", parent: original.rkey });

	const reply = own("Moved reply");

	if (!reply) throw new Error("reply missing");

	await store.moveMessages({
		source: dev.space,
		destination: general.space,
		messages: [reply],
	});

	await until(() => !!rowWithText(root, "Moved reply"));

	const preview = rowWithText(root, "Moved reply")?.querySelector<HTMLElement>(
		"[data-message-reply] button",
	);

	preview?.click();

	await until(
		() =>
			rowWithText(root, "Reply target")?.getAttribute("data-highlight") ===
			"jumped",
	);

	expect(document.body.textContent).not.toContain(
		"That message isn't here anymore",
	);
});
