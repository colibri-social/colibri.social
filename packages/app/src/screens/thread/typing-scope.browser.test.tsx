import type { SpaceRef } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	DEV_PATH,
	HQ,
	mainEditor,
	mount,
	TEXT,
	until,
	wait,
} from "../channel/desktop-test-kit";

const DEV_REF = `at:space/${HQ}/${TEXT}/dev` as SpaceRef;

const paneHost = () => {
	return document.querySelector<HTMLElement>("[data-shell-thread]");
};

const threadEditor = () => {
	return paneHost()?.querySelector<HTMLElement>('[contenteditable="true"]');
};

const openThread = async () => {
	const mounted = await mount(`${DEV_PATH}/t/spring-tuning`);

	const record = mounted.source.world.spaces
		.flatMap((space) => space.threads)
		.find((entry) => entry.view.name === "Spring tuning");

	if (!record) throw new Error("Seed changed");

	const author = mounted.source.world.spaces
		.find((entry) => entry.did === HQ)
		?.members.find(
			(member) => member.actor.did !== mounted.source.world.viewerDid,
		)?.actor.did;

	if (!author) throw new Error("Seed changed");

	await until(() => !!threadEditor());
	await wait(300);

	const sent: SpaceRef[] = [];

	mounted.source.typing = (ref) => {
		sent.push(ref);
	};

	return { ...mounted, thread: record.view.space, author, sent };
};

describe("typing in a channel and its thread", () => {
	it("shows thread typing only in the thread", async () => {
		const { source, store, thread, author } = await openThread();

		source.emit({ $type: "typingEvent", did: author, channel: thread });

		await until(() => store.channel(thread).typing().includes(author));

		expect(store.channel(DEV_REF).typing()).toEqual([]);
	});

	it("shows channel typing only in the channel", async () => {
		const { source, store, thread, author } = await openThread();

		source.emit({ $type: "typingEvent", did: author, channel: DEV_REF });

		await until(() => store.channel(DEV_REF).typing().includes(author));

		expect(store.channel(thread).typing()).toEqual([]);
	});

	it("clears typing only where the typist's message lands", async () => {
		const { source, store, thread, author } = await openThread();

		source.emit({ $type: "typingEvent", did: author, channel: thread });
		source.emit({ $type: "typingEvent", did: author, channel: DEV_REF });

		await until(
			() =>
				store.channel(thread).typing().includes(author) &&
				store.channel(DEV_REF).typing().includes(author),
		);

		source.simulateMessage({ author, channel: thread, text: "done" });

		await until(() => store.channel(thread).typing().length === 0);

		expect(store.channel(DEV_REF).typing()).toEqual([author]);
	});

	it("sends typing for the thread from the thread composer", async () => {
		const { thread, sent } = await openThread();

		await userEvent.click(threadEditor() as HTMLElement);
		await userEvent.keyboard("hello");

		await until(() => sent.length > 0);

		expect(sent).toEqual([thread]);
	});

	it("sends typing for the channel from the channel composer", async () => {
		const { sent } = await openThread();

		await userEvent.click(mainEditor());
		await userEvent.keyboard("hello");

		await until(() => sent.length > 0);

		expect(sent).toEqual([DEV_REF]);
	});

	it("sends no typing when sending clears the composer", async () => {
		const { sent } = await openThread();

		await userEvent.click(mainEditor());
		await userEvent.keyboard("draft");
		await until(() => sent.length > 0);
		await wait(3_100);

		sent.length = 0;

		await userEvent.keyboard("{Enter}");
		await wait(400);

		expect(sent).toEqual([]);
	});
});
