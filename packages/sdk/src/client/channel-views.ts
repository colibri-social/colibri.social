import {
	canonicalSpaceUri,
	classifyThrown,
	createLogger,
	isChannelSpace,
	spaceAuthority,
} from "@colibri-social/lib";
import type { Channels } from "../spaces/channels.js";
import type { ChannelView, SpaceRef } from "../types.js";

const log = createLogger("client");

export class ChannelViews {
	private channels: Channels;
	private views = new Map<string, ChannelView>();
	private pending = new Map<string, Promise<void>>();

	constructor(channels: Channels) {
		this.channels = channels;
	}

	get = (ref: string): ChannelView | undefined => {
		return this.views.get(canonicalSpaceUri(ref));
	};

	fetch = async (ref: string): Promise<ChannelView> => {
		const view = await this.channels.get(canonicalSpaceUri(ref) as SpaceRef);

		this.put(view);

		return view;
	};

	resolve = (ref: string): Promise<void> => {
		const key = canonicalSpaceUri(ref);

		if (this.views.has(key) || !isChannelSpace(key)) return Promise.resolve();

		let pending = this.pending.get(key);

		if (!pending) {
			pending = this.fetch(key)
				.then(
					() => undefined,
					(error: unknown) => {
						log.warn("couldn't fetch a channel", {
							code: classifyThrown(error).code,
						});
					},
				)
				.finally(() => this.pending.delete(key));

			this.pending.set(key, pending);
		}

		return pending;
	};

	put = (view: ChannelView) => {
		this.views.set(canonicalSpaceUri(view.space), view);
	};

	remove = (ref: string) => {
		this.views.delete(canonicalSpaceUri(ref));
	};

	refresh = (community: string) => {
		for (const key of this.views.keys()) {
			if (spaceAuthority(key) !== community) continue;

			void this.fetch(key).catch(() => this.views.delete(key));
		}
	};

	forget = (community: string) => {
		for (const key of this.views.keys()) {
			if (spaceAuthority(key) === community) this.views.delete(key);
		}
	};
}
