import {
	type ClientFrame,
	subscribeFrame,
	subscriptionTargets,
	unsubscribeFrame,
} from "@colibri-social/lib";
import {
	createSubscriptionLedger,
	isEmptyDelta,
	mergeDelta,
	type SubscriptionDelta,
	type SubscriptionSets,
	type SubscriptionTarget,
} from "./ledger.js";

export const createSubscriptionQueue = (
	send: (frame: ClientFrame) => boolean,
) => {
	const ledger = createSubscriptionLedger();
	let pendingAdds: SubscriptionDelta | null = null;
	let pendingRemovals: SubscriptionDelta | null = null;
	let flushQueued = false;

	const flush = () => {
		flushQueued = false;

		const removals = pendingRemovals;

		pendingRemovals = null;

		if (removals && !isEmptyDelta(removals)) {
			send(
				unsubscribeFrame(
					subscriptionTargets(removals.communities, removals.channels),
				),
			);
		}

		const adds = pendingAdds;

		pendingAdds = null;

		if (adds && !isEmptyDelta(adds)) {
			send(
				subscribeFrame(subscriptionTargets(adds.communities, adds.channels)),
			);
		}
	};

	const queueFlush = () => {
		if (flushQueued) return;

		flushQueued = true;
		queueMicrotask(flush);
	};

	return {
		wanted: (): SubscriptionSets => {
			return ledger.wanted();
		},
		missing: (granted: SubscriptionSets): SubscriptionSets => {
			return ledger.missing(granted);
		},
		hasWanted: (): boolean => {
			const wanted = ledger.wanted();

			return wanted.communities.size > 0 || wanted.channels.size > 0;
		},
		resubscribe: () => {
			pendingAdds = null;
			pendingRemovals = null;
			flushQueued = false;

			const wanted = ledger.wanted();

			if (wanted.communities.size > 0 || wanted.channels.size > 0) {
				send(
					subscribeFrame(
						subscriptionTargets(wanted.communities, wanted.channels),
					),
				);
			}
		},
		watch: (target: SubscriptionTarget) => {
			const added = ledger.retain(target);

			if (!isEmptyDelta(added)) {
				pendingAdds = mergeDelta(pendingAdds, added);
				queueFlush();
			}

			let released = false;

			return () => {
				if (released) return;

				released = true;

				const dropped = ledger.release(target);

				if (!isEmptyDelta(dropped)) {
					pendingRemovals = mergeDelta(pendingRemovals, dropped);
					queueFlush();
				}
			};
		},
	};
};
