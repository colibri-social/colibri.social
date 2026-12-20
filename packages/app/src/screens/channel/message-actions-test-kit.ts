import { vi } from "vitest";
import { userEvent } from "vitest/browser";
import {
	articleWithText,
	HQ,
	main,
	menuItem,
	rightClick,
	TEXT,
	until,
	wait,
} from "./desktop-test-kit";

export const HQ_PATH = (channel: string) => {
	return `/app/c/${HQ}/${TEXT}/${channel}`;
};

export const TRAIL = "did:plc:trailheadsclub4i6j8k2m";
export const OWLS = "did:plc:nightowlsartclub3e5f7g9h";
export const SOLID = "https://docs.solidjs.com/concepts/signals";

export const dialogWith = (text: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>(
			"[role='dialog'], [role='alertdialog']",
		),
	).find((dialog) => dialog.textContent?.includes(text));
};

export const buttonIn = (scope: ParentNode, name: string) => {
	return Array.from(scope.querySelectorAll<HTMLElement>("button")).find(
		(button) =>
			(button.getAttribute("aria-label") ?? button.textContent?.trim()) ===
			name,
	);
};

export const openMenu = async (target: HTMLElement, item: string) => {
	rightClick(target);
	await until(() => !!document.querySelector("[role='menu']"));
	await wait(50);

	return menuItem(item);
};

export const closeMenu = async () => {
	await userEvent.keyboard("{Escape}");
	await until(() => !document.querySelector("[role='menu']"));
};

export const holdShift = (held: boolean) => {
	return window.dispatchEvent(
		new KeyboardEvent(held ? "keydown" : "keyup", {
			key: "Shift",
			shiftKey: held,
		}),
	);
};

export const waitDialogsClosed = () => {
	return until(
		() =>
			!document.querySelector("[role='dialog'], [role='alertdialog']") &&
			!document.querySelector("[role='menu']"),
	);
};

export const byKey = (key: string | null) => {
	return main().querySelector<HTMLElement>(
		`article[data-message-key="${key}"]`,
	);
};

export const findArticle = async (text: string) => {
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

export const resetMessageActions = () => {
	holdShift(false);
	vi.restoreAllMocks();
};

export const frames = async (count = 2) => {
	for (let left = count; left > 0; left -= 1) {
		await new Promise((resolve) => requestAnimationFrame(resolve));
	}
};

export const scrollerOfMain = () => {
	return main().querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	) as HTMLElement;
};

export const visibleToolbarRows = () => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[data-toolbar-layer]"),
	)
		.filter((toolbar) =>
			toolbar.checkVisibility({
				opacityProperty: true,
				visibilityProperty: true,
			}),
		)
		.map((toolbar) => toolbar.closest("article"));
};

export const centerOf = (element: Element) => {
	const rect = element.getBoundingClientRect();

	return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

export const rowBelow = (article: HTMLElement) => {
	const rows = Array.from(
		main().querySelectorAll<HTMLElement>("article[data-message-key]"),
	).sort(
		(a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
	);

	return rows[rows.indexOf(article) + 1] as HTMLElement;
};

export const scrollUnder = async (
	target: Element,
	point: { x: number; y: number },
) => {
	scrollerOfMain().scrollTop -= point.y - centerOf(target).y;
	await frames(2);
};

export const moveWithoutBoundaryEvents = (
	row: HTMLElement,
	point: { x: number; y: number },
) => {
	const init = {
		clientX: point.x,
		clientY: point.y,
		pointerType: "mouse",
	};

	row.dispatchEvent(
		new PointerEvent("pointermove", { ...init, bubbles: true }),
	);

	row.dispatchEvent(new PointerEvent("pointerenter", init));
};

export const typeInComposer = () => {
	return main()
		.querySelector<HTMLElement>('[contenteditable="true"]')
		?.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
};
