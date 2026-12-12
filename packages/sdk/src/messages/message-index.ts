import type { LiveEvent } from "../events.js";
import type { MessageView } from "../types.js";
import { placementOf } from "./order.js";

const keyOf = (channel: string, rkey: string) => {
	return `${channel}\n${rkey}`;
};

/**
 * Keeps the messages seen so far, by channel and record key.
 *
 * It holds every message until it's deleted. Feed it live events with
 * `live.subscribe(index.observe)` to keep it current.
 */
export class MessageIndex {
	private messages = new Map<string, MessageView>();
	private newest = new Map<string, string>();
	private homes = new Map<string, Set<string>>();

	/**
	 * Adds or replaces a message.
	 */
	put = (message: MessageView) => {
		this.messages.set(keyOf(message.channel, message.rkey), message);

		const known = this.homes.get(message.rkey);

		if (known) known.add(message.channel);
		else this.homes.set(message.rkey, new Set([message.channel]));

		const current = this.newest.get(message.channel);
		const newest = current && this.get(message.channel, current);

		if (!newest || placementOf(message) >= placementOf(newest)) {
			this.newest.set(message.channel, message.rkey);
		}
	};

	/**
	 * Returns the message with this key in this channel.
	 */
	get = (channel: string, rkey: string): MessageView | undefined => {
		return this.messages.get(keyOf(channel, rkey));
	};

	/**
	 * Returns the message with this key, also when it has moved to another
	 * channel, such as into a thread.
	 */
	find = (channel: string, rkey: string): MessageView | undefined => {
		const direct = this.messages.get(keyOf(channel, rkey));

		if (direct) return direct;

		for (const home of this.homes.get(rkey) ?? []) {
			const found = this.messages.get(keyOf(home, rkey));

			if (found) return found;
		}

		return undefined;
	};

	/**
	 * Forgets a message.
	 */
	remove = (channel: string, rkey: string) => {
		this.forget(channel, rkey);

		if (this.newest.get(channel) === rkey) this.newest.delete(channel);
	};

	/**
	 * Returns the record key of the newest message seen in a channel, in
	 * channel order.
	 */
	latest = (channel: string): string | undefined => {
		return this.newest.get(channel);
	};

	/**
	 * Applies a live event. Events other than message events are ignored.
	 */
	observe = (event: LiveEvent) => {
		if (event.$type !== "messageEvent") return;

		if (event.event === "delete" && event.rkey) {
			this.forget(event.channel, event.rkey);

			return;
		}

		if (event.message) this.put(event.message);
	};

	private forget = (channel: string, rkey: string) => {
		this.messages.delete(keyOf(channel, rkey));

		const known = this.homes.get(rkey);

		known?.delete(channel);

		if (known?.size === 0) this.homes.delete(rkey);
	};
}
