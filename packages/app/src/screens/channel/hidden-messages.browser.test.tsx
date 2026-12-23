import type { Did } from "@colibri-social/sdk";
import { REPLY_HIDDEN_TEXT } from "@colibri-social/ui";
import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { skeyOf } from "../../data/ids";
import {
	articleWithText,
	HQ,
	main,
	menuItem,
	mount,
	rightClick,
	TEXT,
	until,
	wait,
} from "./desktop-test-kit";

const MESSAGE = "Heads up: the beta API";
const OWLS = "did:plc:nightowlsartclub3e5f7g9h";
const QUESTION = "Is there a way to switch to the light theme yet";
const ANSWER = "It follows the system by default.";
const DRAWING = "Would love feedback on the composition here";
const ADVICE = "The horizon sits exactly in the middle";

const holdShift = (held: boolean) => {
	return window.dispatchEvent(
		new KeyboardEvent(held ? "keydown" : "keyup", {
			key: "Shift",
			shiftKey: held,
		}),
	);
};

const findArticle = async (text: string) => {
	const scroller = main().querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	) as HTMLElement;

	const started = performance.now();

	while (!articleWithText(main(), text)) {
		if (performance.now() - started > 8000) {
			throw new Error(`No message with ${text}`);
		}

		scroller.scrollTop = Math.max(0, scroller.scrollTop - 600);
		await wait(80);
	}

	articleWithText(main(), text)?.scrollIntoView({ block: "center" });
	await wait(200);

	return articleWithText(main(), text) as HTMLElement;
};

afterEach(() => holdShift(false));

it("lets a moderator keep hidden messages out of view, globally or per Space", async () => {
	const { store } = await mount();
	const article = await findArticle(MESSAGE);
	const key = article.getAttribute("data-message-key");

	rightClick(article);
	await until(() => !!document.querySelector("[role='menu']"));
	await wait(50);
	holdShift(true);
	await userEvent.click(menuItem("Hide message") as HTMLElement);
	holdShift(false);

	const byKey = () => {
		return main().querySelector<HTMLElement>(
			`article[data-message-key="${key}"]`,
		);
	};

	await until(() => !!byKey()?.querySelector("[data-hidden-message]"));

	await store.preferences.setClient({ hideModeratedMessages: true });
	await until(() => !byKey());

	await store.preferences.setSpaceModeration(HQ as Did, false);
	await until(() => !!byKey()?.querySelector("[data-hidden-message]"));

	await store.preferences.setSpaceModeration(HQ as Did, undefined);
	await until(() => !byKey());
	expect(articleWithText(main(), MESSAGE)).toBeUndefined();
});

type Mounted = Awaited<ReturnType<typeof mount>>;

const messageIn = (
	source: Mounted["source"],
	space: string,
	channel: string,
	text: string,
) => {
	const record = source.world.spaces
		.find((entry) => entry.seed.key === space)
		?.channels.find((entry) => skeyOf(entry.view.space) === channel);

	const message = record
		? source.world.messagesOf(record).find((entry) => entry.text.includes(text))
		: undefined;

	if (!record || !message) throw new Error("fixture missing");

	return { ref: record.view.space, message };
};

const rowOf = (key: string) => {
	return main().querySelector<HTMLElement>(
		`article[data-message-key="${key}"]`,
	);
};

const replyLineOf = (key: string) => {
	return rowOf(key)?.querySelector<HTMLElement>("[data-message-reply]");
};

const maskOf = (key: string) => {
	return replyLineOf(key)?.querySelector<HTMLElement>("[data-reply-masked]");
};

it("masks the reply line while the message it answers is hidden", async () => {
	const { source, store } = await mount(`/app/c/${HQ}/${TEXT}/general`);
	const { ref, message } = messageIn(source, "hq", "general", QUESTION);
	const answer = await findArticle(ANSWER);
	const key = answer.getAttribute("data-message-key") as string;
	const feed = store.channel(ref);

	expect(replyLineOf(key)?.textContent).toContain(QUESTION);

	await feed.setHidden(message.rkey, true);
	await until(() => maskOf(key)?.dataset.replyMasked === "hidden");

	expect(replyLineOf(key)?.textContent).toBe(REPLY_HIDDEN_TEXT);

	maskOf(key)?.click();

	await until(
		() => rowOf(message.rkey)?.getAttribute("data-highlight") === "jumped",
	);

	const show = Array.from(
		rowOf(message.rkey)?.querySelectorAll("button") ?? [],
	).find((button) => button.textContent?.trim() === "Show");

	await userEvent.click(show as HTMLElement);
	await until(() => !!rowOf(message.rkey)?.textContent?.includes(QUESTION));

	expect(replyLineOf(key)?.textContent).toBe(REPLY_HIDDEN_TEXT);

	await store.preferences.setClient({ hideModeratedMessages: true });
	await until(() => maskOf(key)?.tagName === "SPAN");

	expect(replyLineOf(key)?.textContent).toBe(REPLY_HIDDEN_TEXT);

	await feed.setHidden(message.rkey, false);
	await until(() => !maskOf(key));

	expect(replyLineOf(key)?.textContent).toContain(QUESTION);
});

it("shows members an unavailable reply line when a message gets hidden live", async () => {
	const { source } = await mount(`/app/c/${OWLS}/${TEXT}/critique`);
	const { ref, message } = messageIn(source, "owls", "critique", DRAWING);
	const advice = await findArticle(ADVICE);
	const key = advice.getAttribute("data-message-key") as string;

	expect(replyLineOf(key)?.textContent).toContain(DRAWING);

	source.emit({
		$type: "messageLabelEvent",
		event: "create",
		space: ref,
		subject: { did: message.author.did, rkey: message.rkey },
		val: "hidden",
		src: OWLS as Did,
	});

	await until(() => maskOf(key)?.dataset.replyMasked === "unavailable");

	expect(maskOf(key)?.tagName).toBe("SPAN");
	expect(replyLineOf(key)?.textContent).not.toContain(DRAWING);
	expect(rowOf(message.rkey)).toBeNull();
});
