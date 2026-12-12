import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { SpaceRef } from "@colibri-social/sdk";
import { type MessageListHandle, toast } from "@colibri-social/ui";
import { type Accessor, createEffect, untrack } from "solid-js";
import type { JumpRequest } from "../../data/jump";
import { pendingMessageJump, takeMessageJump } from "../../shell/message-jump";

const JUMP_FRAMES = 12;

export const MISSING_LINKED_MESSAGE_COPY =
	"That message isn't here anymore. It may have been deleted.";

const log = createLogger("conversation");

type JumpFeed = {
	loadAround: (rkey: string) => Promise<boolean>;
	jumpToLatest: () => void;
};

type JumpRequests = {
	pending: Accessor<JumpRequest | undefined>;
	request: (next: JumpRequest) => void;
	take: (channel: SpaceRef) => string | undefined;
};

export type ConversationJumpOptions = {
	list: () => MessageListHandle | undefined;
	feed: () => JumpFeed | undefined;
	target: () => SpaceRef | undefined;
	revealed: Accessor<boolean>;
	jumps: JumpRequests;
	scope: () => { space: string; channel: string; thread?: string };
	keyFor: (rkey: string) => string;
	setJumping: (update: (count: number) => number) => void;
	showDeletedPing: () => void;
	openMovedPing: (rkey: string) => boolean;
};

const nextFrame = () => {
	return new Promise<void>((resolve) =>
		requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
	);
};

export const createConversationJumps = (options: ConversationJumpOptions) => {
	const listJump = (rkey: string) => {
		return !!options.list()?.jumpTo(options.keyFor(rkey));
	};

	const missingLinkedMessage = () => {
		options.feed()?.jumpToLatest();

		requestAnimationFrame(() =>
			options.list()?.scrollToBottom({ smooth: false }),
		);

		toast.info(MISSING_LINKED_MESSAGE_COPY);
	};

	const jumpTo = async (rkey: string, via?: JumpRequest["via"]) => {
		await nextFrame();

		if (listJump(rkey)) return;

		const current = options.feed();

		if (!current) return;

		let found: boolean;

		try {
			found = await current.loadAround(rkey);
		} catch (thrown) {
			log.warn("jumping to a message failed", {
				code: classifyThrown(thrown, { method: "channel.listMessages" }).code,
			});

			toast.error(
				"Couldn't open that message. Check your connection and try again.",
			);

			return;
		}

		if (!found) {
			if (via !== "notification") missingLinkedMessage();
			else if (!options.openMovedPing(rkey)) options.showDeletedPing();

			return;
		}

		for (let attempt = 0; attempt < JUMP_FRAMES; attempt++) {
			await nextFrame();

			if (listJump(rkey)) return;
		}

		toast.info("That message is not loaded");
	};

	const jumpWhenLoaded = async (rkey: string, via?: JumpRequest["via"]) => {
		options.setJumping((count) => count + 1);

		try {
			await jumpTo(rkey, via);
		} finally {
			options.setJumping((count) => count - 1);
		}
	};

	createEffect(() => {
		const ref = options.target();
		const request = options.jumps.pending();

		if (!ref || !options.revealed() || request?.channel !== ref) return;

		const via = request.via;
		const rkey = options.jumps.take(ref);

		if (rkey && !listJump(rkey)) void jumpWhenLoaded(rkey, via);
	});

	createEffect(() => {
		const ref = options.target();

		if (!ref || !pendingMessageJump()) return;

		const rkey = takeMessageJump(options.scope());

		if (rkey) {
			untrack(() => options.jumps.request({ channel: ref, rkey, via: "link" }));
		}
	});

	return {
		open: (rkey: string) => {
			if (!listJump(rkey)) void jumpWhenLoaded(rkey);
		},
	};
};
