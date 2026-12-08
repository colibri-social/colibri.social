import { colibri } from "@colibri-social/lib";
import type { LiveConnection } from "../live/live-connection.js";
import { type RateBudget, reactionId } from "../outbox/rate-budget.js";
import type { Transport } from "../transport.js";

export const watchRateLimits = (options: {
	did: string;
	live: LiveConnection;
	budget: RateBudget;
	transport: Transport;
}): Array<() => void> => {
	const { did, live, budget, transport } = options;

	budget.setLimits(live.rateLimits());

	if (!live.rateLimits()) {
		void transport
			.query(colibri.server.getRateLimits.main)
			.then((limits) => {
				if (!live.rateLimits()) budget.setLimits(limits);
			})
			.catch(() => undefined);
	}

	return [
		live.on("rateLimits", (limits) => {
			if (limits) budget.setLimits(limits);
		}),
		live.on("message", ({ channel, message }) => {
			if (message.author.did === did) {
				budget.note("messages", channel, message.rkey, message.rkey);
			}
		}),
		live.on("reactionAdd", ({ channel, actor, target, emoji }) => {
			if (actor === did) {
				budget.note("reactions", channel, reactionId(target.rkey, emoji));
			}
		}),
	];
};
