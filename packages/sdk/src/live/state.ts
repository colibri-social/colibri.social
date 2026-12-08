import type { RateLimits } from "../outbox/rate-budget.js";
import { createStateStore } from "../state.js";
import { socketUrl } from "./hosts.js";
import type { SubscriptionSets } from "./ledger.js";
import {
	type DrainNotice,
	type LiveState,
	type LiveStatus,
	NOTHING,
	type SocketConnection,
	type WriteMode,
} from "./types.js";

type ConnectionState = {
	status: LiveStatus;
	epoch: number | undefined;
	retryAt: number | undefined;
	granted: SubscriptionSets;
	confirmed: boolean;
	host: string;
	writeMode: WriteMode;
	drain: DrainNotice | undefined;
	rateLimits: RateLimits | undefined;
};

type StateView = Pick<SocketConnection, keyof LiveState | "on">;

export const createConnectionState = (
	appViewHost: string,
	missing: (granted: SubscriptionSets) => SubscriptionSets,
) => {
	const store = createStateStore<ConnectionState>({
		status: "connecting",
		epoch: undefined,
		retryAt: undefined,
		granted: NOTHING,
		confirmed: false,
		host: socketUrl(appViewHost),
		writeMode: "normal",
		drain: undefined,
		rateLimits: undefined,
	});

	const denied = (): SubscriptionSets => {
		return store.get("confirmed") ? missing(store.get("granted")) : NOTHING;
	};

	const view: StateView = {
		status: () => store.get("status"),
		epoch: () => store.get("epoch"),
		retryAt: () => store.get("retryAt"),
		granted: () => store.get("granted"),
		denied,
		host: () => store.get("host"),
		writeMode: () => store.get("writeMode"),
		drain: () => store.get("drain"),
		rateLimits: () => store.get("rateLimits"),
		on: (key, listener) => {
			if (key !== "denied") {
				return store.on(key, listener as (value: unknown) => void);
			}

			const notify = () => {
				(listener as (value: SubscriptionSets) => void)(denied());
			};

			const stops = [
				store.on("granted", notify),
				store.on("confirmed", notify),
			];

			return () => {
				for (const stop of stops) stop();
			};
		},
	};

	return { store, view };
};
