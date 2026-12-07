import type { LiveConnection, LiveStatus } from "@colibri-social/sdk/live";
import { createEffect, createRoot } from "solid-js";
import { describe, expect, it } from "vitest";
import { reactiveLive } from "./live-signals";

const NOTHING = { communities: new Set<string>(), channels: new Set<string>() };

const fakeConnection = () => {
	const listeners = new Map<string, Set<(value: unknown) => void>>();
	let status: LiveStatus = "connecting";

	const connection = {
		status: () => status,
		epoch: () => undefined,
		retryAt: () => undefined,
		granted: () => NOTHING,
		denied: () => NOTHING,
		host: () => "wss://api.colibri.test/xrpc",
		writeMode: () => "normal" as const,
		drain: () => undefined,
		on: (key: string, listener: (value: unknown) => void) => {
			const set = listeners.get(key) ?? new Set();

			set.add(listener);
			listeners.set(key, set);

			return () => set.delete(listener);
		},
		subscribe: () => () => {},
		close: () => {},
		retry: () => {},
		watch: () => () => {},
		send: () => true,
		moveTo: () => {},
	} as unknown as LiveConnection;

	return {
		connection,
		setStatus: (next: LiveStatus) => {
			status = next;

			for (const listener of listeners.get("status") ?? []) listener(next);
		},
	};
};

describe("reactiveLive", () => {
	it("reruns effects when the connection reports a change", () => {
		const fake = fakeConnection();
		const seen: LiveStatus[] = [];

		const dispose = createRoot((dispose) => {
			const live = reactiveLive(fake.connection);

			createEffect(() => seen.push(live.status()));

			return dispose;
		});

		fake.setStatus("open");
		fake.setStatus("reconnecting");

		expect(seen).toEqual(["connecting", "open", "reconnecting"]);

		dispose();
	});

	it("keeps the connection's methods", () => {
		const fake = fakeConnection();
		const live = createRoot(() => reactiveLive(fake.connection));

		expect(live.send({} as never)).toBe(true);
		expect(live.host()).toBe("wss://api.colibri.test/xrpc");
	});
});
