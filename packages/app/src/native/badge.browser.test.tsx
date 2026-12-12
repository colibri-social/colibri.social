import type { NotificationView } from "@colibri-social/sdk";
import { setAppActive } from "@colibri-social/ui";
import { createSignal } from "solid-js";
import { afterEach, expect, it } from "vitest";
import { badgeCount, installBadge } from "./badge";

const view = (
	id: string,
	overrides: Partial<NotificationView> = {},
): NotificationView => {
	return {
		id,
		kind: "mention",
		community: "did:plc:hq",
		...overrides,
	} as unknown as NotificationView;
};

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

const install = (items: () => NotificationView[], counts: number[]) => {
	return installBadge(
		{
			notifications: { items },
			spaceNotifications: { isMuted: () => false },
		} as never,
		{
			delayMs: 20,
			set: async (count) => {
				counts.push(count);
			},
		},
	);
};

afterEach(() => {
	setAppActive(undefined);
});

it("counts unread mentions and replies outside muted Spaces", () => {
	const items = [
		view("a"),
		view("b", { kind: "reply" }),
		view("c", { kind: "message" }),
		view("d", { seenAt: "2026-10-17T00:00:00.000Z" }),
		view("e", { community: "did:plc:muted" }),
	];

	expect(badgeCount(items, (space) => space === "did:plc:muted")).toBe(2);
});

it("debounces updates and clears the badge on uninstall", async () => {
	const [items, setItems] = createSignal<NotificationView[]>([view("a")]);
	const counts: number[] = [];

	const uninstall = installBadge(
		{
			notifications: { items },
			spaceNotifications: { isMuted: () => false },
		} as never,
		{
			delayMs: 20,
			set: async (count) => {
				counts.push(count);
			},
		},
	);

	setItems([view("a"), view("b")]);
	setItems([view("a"), view("b"), view("c")]);
	await wait(60);
	expect(counts).toEqual([3]);
	setItems([view("a"), view("b"), view("c")]);
	await wait(60);
	expect(counts).toEqual([3]);
	uninstall();
	expect(counts).toEqual([3, 0]);
});

it("writes a first count of zero to clear a badge set by a push", async () => {
	const counts: number[] = [];
	const uninstall = install(() => [], counts);

	await wait(60);
	expect(counts).toEqual([0]);
	uninstall();
});

it("rewrites the count when the app comes back to the foreground", async () => {
	setAppActive(true);

	const counts: number[] = [];

	const uninstall = install(
		() => [view("a", { seenAt: "2026-10-17T00:00:00.000Z" })],
		counts,
	);

	await wait(60);
	setAppActive(false);
	await wait(60);
	expect(counts).toEqual([0]);
	setAppActive(true);
	await wait(60);
	expect(counts).toEqual([0, 0]);
	uninstall();
});
