import type { SpaceRef } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	menuItem,
	mount,
	rightClick,
	send,
	until,
	wait,
} from "../channel/desktop-test-kit";

const draftView = () => {
	return document.querySelector<HTMLElement>(
		"[data-shell-thread] [data-thread-draft-view]",
	);
};

const openDraft = async () => {
	const mounted = await mount();
	const article = await send("Typing anchor");
	const sent: SpaceRef[] = [];

	mounted.source.typing = (ref) => {
		sent.push(ref);
	};

	rightClick(article);
	await until(() => !!menuItem("Open thread"));
	await userEvent.click(menuItem("Open thread") as HTMLElement);
	await until(() => !!draftView());
	await wait(300);

	return { ...mounted, sent, view: draftView() as HTMLElement };
};

const nameField = () => {
	return draftView()?.querySelector<HTMLElement>("input");
};

describe("typing while drafting a thread", () => {
	it("keeps focus in the name field when you move there right away", async () => {
		await mount();

		const article = await send("Focus anchor");

		const moveToName = (event: FocusEvent) => {
			if (!draftView()?.contains(event.target as Node)) return;

			document.removeEventListener("focusin", moveToName);
			queueMicrotask(() => nameField()?.focus());
		};

		document.addEventListener("focusin", moveToName);
		rightClick(article);
		await until(() => !!menuItem("Open thread"));
		await userEvent.click(menuItem("Open thread") as HTMLElement);
		await until(() => !!nameField());
		await until(() => document.activeElement === nameField());
		await wait(700);
		expect(document.activeElement).toBe(nameField());
	});

	it("types into the draft right after opening it", async () => {
		const { sent, view } = await openDraft();

		await userEvent.keyboard("first words");
		await wait(3_200);
		await userEvent.keyboard(" and more");
		await wait(300);

		expect(sent).toEqual([]);

		expect(
			view.querySelector('[contenteditable="true"]')?.textContent,
		).toContain("first words and more");
	});

	it("sends no typing from the draft composer", async () => {
		const { sent, view } = await openDraft();

		const editor = view.querySelector<HTMLElement>('[contenteditable="true"]');

		await userEvent.click(editor as HTMLElement);
		await userEvent.keyboard("first words");
		await wait(3_200);
		await userEvent.keyboard(" and more");
		await wait(300);

		expect(sent).toEqual([]);
	});
});
