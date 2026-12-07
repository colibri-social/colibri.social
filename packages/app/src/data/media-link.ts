import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { MessageView } from "@colibri-social/sdk";
import { createContext, untrack } from "solid-js";
import type { ListMessagesParams, MessagePage } from "./source";
import type { ChannelData } from "./store";

const log = createLogger("media-link");

const MEDIA_REFRESH_PAGE_SIZE = 20;
const MEDIA_REFRESH_TIMEOUT_MS = 15_000;

const SIGNATURE_PARAMS = ["exp", "sig"];

export const mediaLinkTarget = (url: string): string => {
	let parsed: URL;

	try {
		parsed = new URL(url);
	} catch {
		return url;
	}

	for (const param of SIGNATURE_PARAMS) parsed.searchParams.delete(param);

	return `${parsed.pathname}${parsed.search}`;
};

export const expiresAt = (url: string): number | undefined => {
	try {
		const value = Number(new URL(url).searchParams.get("exp"));

		return Number.isFinite(value) && value > 0 ? value * 1000 : undefined;
	} catch {
		return undefined;
	}
};

const mediaLinksOf = (message: MessageView) => {
	return [
		...(message.attachments ?? []),
		...(message.forward?.attachments ?? []),
	];
};

const linkFor = (message: MessageView, target: string) => {
	return mediaLinksOf(message).find(
		(attachment) => mediaLinkTarget(attachment.url) === target,
	)?.url;
};

export const findMediaHolder = (
	messages: readonly MessageView[],
	url: string,
): MessageView | undefined => {
	const target = mediaLinkTarget(url);

	return messages.find((message) => linkFor(message, target) !== undefined);
};

export type MediaLinkFeed = Pick<
	ChannelData,
	"channel" | "messages" | "attach"
>;

export type MediaLinkRefresher = {
	refresh: (url: string) => Promise<boolean>;
	retry: (url: string) => void;
};

const withTimeout = <T>(work: Promise<T>, ms: number) => {
	let timer: ReturnType<typeof setTimeout> | undefined;

	const expired = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new DOMException("Media refresh timed out", "TimeoutError")),
			ms,
		);
	});

	return Promise.race([work, expired]).finally(() => clearTimeout(timer));
};

export const createMediaLinkRefresher = (options: {
	feed: () => MediaLinkFeed | undefined;
	listMessages: (params: ListMessagesParams) => Promise<MessagePage>;
	timeoutMs?: number;
	now?: () => number;
}): MediaLinkRefresher => {
	const now = options.now ?? Date.now;
	const tried = new Map<string, string>();

	const exhausted = (target: string, url: string) => {
		const last = tried.get(target);

		if (last === undefined) return false;
		if (last === url) return true;

		const expiry = expiresAt(url);

		return expiry === undefined || expiry > now();
	};

	const inflight = new Map<string, Promise<void>>();

	const reload = (feed: MediaLinkFeed, rkey: string) => {
		const key = `${feed.channel} ${rkey}`;
		const running = inflight.get(key);

		if (running) return running;

		const request = Promise.resolve().then(() =>
			options.listMessages({
				channel: feed.channel,
				around: rkey,
				limit: MEDIA_REFRESH_PAGE_SIZE,
			}),
		);

		const work = withTimeout(
			request,
			options.timeoutMs ?? MEDIA_REFRESH_TIMEOUT_MS,
		)
			.then((page) => {
				const held = new Set(untrack(feed.messages).map((entry) => entry.rkey));
				const fresh = page.items.filter((entry) => held.has(entry.rkey));

				if (fresh.length > 0) feed.attach(fresh);
			})
			.catch((error: unknown) => {
				log.warn("media link refresh failed", {
					code: classifyThrown(error, { method: "channel.listMessages" }).code,
				});
			})
			.finally(() => {
				if (inflight.get(key) === work) inflight.delete(key);
			});

		inflight.set(key, work);

		return work;
	};

	return {
		refresh: async (url) => {
			const feed = options.feed();

			if (!feed) return false;

			const target = mediaLinkTarget(url);

			if (exhausted(target, url)) return false;

			const holder = findMediaHolder(untrack(feed.messages), url);

			if (!holder) return false;

			const before = linkFor(holder, target);

			tried.set(target, url);
			await reload(feed, holder.rkey);

			const updated = untrack(feed.messages).find(
				(message) => message.rkey === holder.rkey,
			);

			const next = updated ? linkFor(updated, target) : undefined;

			return next !== undefined && next !== before;
		},
		retry: (url) => {
			tried.delete(mediaLinkTarget(url));
		},
	};
};

export const MediaLinkContext = createContext<MediaLinkRefresher>();
