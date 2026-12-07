import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { MessageView } from "@colibri-social/sdk";
import {
	type MediaLinkRefresher,
	mediaLinkTarget,
} from "../../data/media-link";

const log = createLogger("thread-intro");

const linkIn = (view: MessageView | undefined, target: string) => {
	return [
		...(view?.attachments ?? []),
		...(view?.forward?.attachments ?? []),
	].find((attachment) => mediaLinkTarget(attachment.url) === target)?.url;
};

export const createAnchorLinkRefresher = (options: {
	live: () => MediaLinkRefresher | undefined;
	reload: () => Promise<void>;
	current: () => MessageView | undefined;
}): MediaLinkRefresher => {
	const tried = new Set<string>();

	return {
		refresh: async (url) => {
			const live = options.live();

			if (live) return live.refresh(url);
			if (tried.has(url)) return false;

			const target = mediaLinkTarget(url);
			const before = linkIn(options.current(), target);

			tried.add(url);

			try {
				await options.reload();
			} catch (thrown: unknown) {
				log.warn("anchor media refresh failed", {
					code: classifyThrown(thrown, { method: "thread.getThread" }).code,
				});

				return false;
			}

			const next = linkIn(options.current(), target);

			return next !== undefined && next !== before;
		},
		retry: (url) => {
			tried.delete(url);
			options.live()?.retry(url);
		},
	};
};
