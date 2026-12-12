import type { SpaceRef } from "@colibri-social/sdk";
import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createJumpRequests } from "../../data/jump";
import { createConversationJumps } from "./conversation-jumps";

const CHANNEL = "at:space/did:plc:space/channel/general" as SpaceRef;

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
});

const setup = (moved = false) => {
	const showDeletedPing = vi.fn();
	const openMovedPing = vi.fn(() => moved);
	const jumpToLatest = vi.fn();
	const loadAround = vi.fn(async () => false);
	const jumps = createJumpRequests();
	const [revealed] = createSignal(true);

	const handle = createRoot((done) => {
		dispose = done;

		return createConversationJumps({
			list: () => undefined,
			feed: () => ({ loadAround, jumpToLatest }),
			target: () => CHANNEL,
			revealed,
			jumps,
			scope: () => ({ space: "space", channel: "general" }),
			keyFor: (rkey) => rkey,
			setJumping: () => {},
			showDeletedPing,
			openMovedPing,
		});
	});

	return {
		handle,
		jumps,
		loadAround,
		jumpToLatest,
		showDeletedPing,
		openMovedPing,
	};
};

it("shows the deleted-ping notice for a missing notification target", async () => {
	const { jumps, loadAround, showDeletedPing, jumpToLatest } = setup();

	jumps.request({ channel: CHANNEL, rkey: "gone", via: "notification" });

	await until(() => showDeletedPing.mock.calls.length > 0);
	expect(loadAround).toHaveBeenCalledWith("gone");
	expect(jumpToLatest).not.toHaveBeenCalled();
});

it("opens a moved notification target in its new place", async () => {
	const { jumps, showDeletedPing, openMovedPing } = setup(true);

	jumps.request({ channel: CHANNEL, rkey: "moved", via: "notification" });

	await until(() => openMovedPing.mock.calls.length > 0);
	expect(openMovedPing).toHaveBeenCalledWith("moved");
	expect(showDeletedPing).not.toHaveBeenCalled();
});

it("treats a missing reply parent as a missing message", async () => {
	const { handle, loadAround, showDeletedPing, jumpToLatest } = setup();

	handle.open("gone");

	await until(() => jumpToLatest.mock.calls.length > 0);
	expect(loadAround).toHaveBeenCalledWith("gone");
	expect(showDeletedPing).not.toHaveBeenCalled();
});

it("treats a missing jump without a source as a missing message", async () => {
	const { jumps, showDeletedPing, jumpToLatest } = setup();

	jumps.request({ channel: CHANNEL, rkey: "gone" });

	await until(() => jumpToLatest.mock.calls.length > 0);
	expect(showDeletedPing).not.toHaveBeenCalled();
});
