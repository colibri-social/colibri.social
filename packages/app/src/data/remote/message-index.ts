import type { MessageView } from "@colibri-social/sdk";
import type { LiveEvent } from "../source";

const keyOf = (channel: string, rkey: string) => {
	return `${channel}\n${rkey}`;
};

export const createMessageIndex = () => {
	const messages = new Map<string, MessageView>();
	const latest = new Map<string, string>();
	const homes = new Map<string, Set<string>>();

	const put = (message: MessageView) => {
		messages.set(keyOf(message.channel, message.rkey), message);

		const known = homes.get(message.rkey);

		if (known) known.add(message.channel);
		else homes.set(message.rkey, new Set([message.channel]));

		const current = latest.get(message.channel);

		if (!current || message.rkey > current) {
			latest.set(message.channel, message.rkey);
		}
	};

	const forget = (channel: string, rkey: string) => {
		messages.delete(keyOf(channel, rkey));

		const known = homes.get(rkey);

		known?.delete(channel);

		if (known?.size === 0) homes.delete(rkey);
	};

	const find = (channel: string, rkey: string) => {
		const direct = messages.get(keyOf(channel, rkey));

		if (direct) return direct;

		for (const home of homes.get(rkey) ?? []) {
			const found = messages.get(keyOf(home, rkey));

			if (found) return found;
		}

		return undefined;
	};

	return {
		put,
		get: (channel: string, rkey: string) => messages.get(keyOf(channel, rkey)),
		find,
		remove: (channel: string, rkey: string) => {
			forget(channel, rkey);

			if (latest.get(channel) === rkey) latest.delete(channel);
		},
		latest: (channel: string) => latest.get(channel),
		observe: (event: LiveEvent) => {
			if (event.$type !== "messageEvent") return;

			if (event.event === "delete" && event.rkey) {
				forget(event.channel, event.rkey);

				return;
			}

			if (event.message) put(event.message);
		},
	};
};

export type MessageIndex = ReturnType<typeof createMessageIndex>;
