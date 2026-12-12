import { expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { setLatency } from "../../data/mock/source";
import {
	DEV_PATH,
	HQ,
	main,
	menuItem,
	mount,
	rightClick,
	send,
	springCard,
	until,
} from "../../screens/channel/desktop-test-kit";

const cardButton = (card: HTMLElement) => {
	return (card.matches("button") ? card : card.querySelector("button")) ?? card;
};

const splitThread = () => {
	return (
		document
			.querySelector("[data-shell-thread] [data-thread-view]")
			?.getAttribute("data-presentation") === "split"
	);
};

const fullThread = () => {
	return (
		document
			.querySelector("[data-thread-view]")
			?.getAttribute("data-presentation") === "full"
	);
};

const draftView = () => {
	return document.querySelector<HTMLElement>(
		"[data-shell-thread] [data-thread-draft-view]",
	);
};

const switchTo = async (name: RegExp) => {
	await userEvent.click(page.getByRole("button", { name }).first());
};

it("reopens the thread pane when you come back to a Space", async () => {
	await mount();
	(cardButton(await springCard()) as HTMLElement).click();
	await until(splitThread);

	const threadPath = location.pathname;

	expect(threadPath.startsWith(`${DEV_PATH}/t/`)).toBe(true);
	await switchTo(/Night Owls/);
	await until(() => !location.pathname.includes(HQ));
	await until(() => !document.querySelector("[data-shell-thread]"));
	await switchTo(/Colibri HQ/);
	await until(() => location.pathname === threadPath);
	await until(splitThread);
	expect(main().querySelector("[data-message-list]")).not.toBeNull();
});

it("leaves a closed thread closed when you come back to a Space", async () => {
	await mount();
	(cardButton(await springCard()) as HTMLElement).click();
	await until(splitThread);

	const pane = document.querySelector("[data-shell-thread]") as HTMLElement;

	await userEvent.click(
		pane.querySelector("button[aria-label='Close thread']") as HTMLElement,
	);

	await until(() => !document.querySelector("[data-shell-thread]"));
	await switchTo(/Night Owls/);
	await until(() => !location.pathname.includes(HQ));
	await switchTo(/Colibri HQ/);
	await until(() => location.pathname === DEV_PATH);
	expect(document.querySelector("[data-shell-thread]")).toBeNull();
});

it("reopens a full-width thread when you come back to a Space", async () => {
	await mount();
	setLatency(400);

	cardButton(await springCard()).dispatchEvent(
		new MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			shiftKey: true,
		}),
	);

	await until(fullThread);

	const threadPath = location.pathname;

	await switchTo(/Night Owls/);
	await until(() => !location.pathname.includes(HQ));
	await until(() => !document.querySelector("[data-thread-view]"));
	await switchTo(/Colibri HQ/);
	await until(() => location.pathname === threadPath);
	await until(fullThread);
});

it("reopens a full-width thread opened from the sidebar", async () => {
	await mount(`/app/c/${HQ}/social.colibri.beta.channel.text/general`);
	setLatency(400);

	const row = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>("[data-channel-thread]"),
		).find((element) => element.textContent?.includes("Spring tuning"));
	};

	await until(() => !!row());
	row()?.querySelector("button")?.click();
	await until(fullThread);

	const threadPath = location.pathname;

	await switchTo(/Night Owls/);
	await until(() => !location.pathname.includes(HQ));
	await until(() => !document.querySelector("[data-thread-view]"));
	await switchTo(/Colibri HQ/);
	await until(() => location.pathname === threadPath);
	await until(fullThread);
});

it("reopens a full-width thread opened from the threads list", async () => {
	await mount();

	await userEvent.click(
		Array.from(
			document.querySelectorAll<HTMLElement>("[data-shell-header] label"),
		).find((label) => label.textContent?.startsWith("Threads")) as HTMLElement,
	);

	const row = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>(
				"[data-threads-overlay] [data-thread-list] button",
			),
		).find((button) => button.textContent?.includes("Spring tuning"));
	};

	await until(() => !!row());
	await userEvent.click(row() as HTMLElement);
	await until(fullThread);

	const threadPath = location.pathname;

	await switchTo(/Night Owls/);
	await until(() => !location.pathname.includes(HQ));
	await until(() => !document.querySelector("[data-thread-view]"));
	await switchTo(/Colibri HQ/);
	await until(() => location.pathname === threadPath);
	await until(fullThread);
});

it("reopens a thread draft with its name and text when you come back to a Space", async () => {
	await mount();

	const article = await send("Draft anchor");

	rightClick(article);
	await until(() => !!menuItem("Open thread"));
	await userEvent.click(menuItem("Open thread") as HTMLElement);
	await until(() => !!draftView());

	const draftPath = location.pathname;
	const view = draftView() as HTMLElement;
	const editor = view.querySelector<HTMLElement>('[contenteditable="true"]');

	await userEvent.type(view.querySelector("input") as HTMLElement, "Notes");
	await userEvent.click(editor as HTMLElement);
	await userEvent.keyboard("Half a thought");
	await switchTo(/Night Owls/);
	await until(() => !location.pathname.includes(HQ));
	await until(() => !draftView());
	await switchTo(/Colibri HQ/);
	await until(() => location.pathname === draftPath);
	await until(() => !!draftView());

	const restored = draftView() as HTMLElement;

	await until(() => restored.querySelector("input")?.value === "Notes");
	await until(() => !!restored.textContent?.includes("Half a thought"));
});
