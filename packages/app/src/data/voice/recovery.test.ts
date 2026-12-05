import { VOICE_SIGNAL_LXM } from "@colibri-social/lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createVoiceRecovery,
	RECONNECT_BUDGET_MS,
	reconnectDelay,
	type VoiceRecoveryDeps,
	voiceSocketUrl,
} from "./recovery";

const NODE_A = "https://a.nodes.test";
const NODE_B = "https://b.nodes.test";

const harness = (overrides: Partial<VoiceRecoveryDeps> = {}) => {
	const givenUp: string[] = [];
	const retry = vi.fn();
	const enterReconnecting = vi.fn();

	const recovery = createVoiceRecovery({
		server: () => ({
			appViewHost: NODE_A,
			serviceRef: "did:web:appview.test#colibri_appview",
			pickHost: (avoid) => {
				return [NODE_A, NODE_B].find((node) => !avoid.has(node)) ?? null;
			},
		}),
		hasSession: () => true,
		connected: () => false,
		teardownMedia: () => {},
		abandonSignaling: () => {},
		enterReconnecting,
		retry,
		giveUp: (reason) => givenUp.push(reason),
		isOffline: () => false,
		now: () => Date.now(),
		...overrides,
	});

	return { recovery, givenUp, retry, enterReconnecting };
};

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("voice recovery helpers", () => {
	it("builds the signaling URL on the AppView host", () => {
		expect(voiceSocketUrl("wss://appview.test")).toBe(
			`wss://appview.test/xrpc/${VOICE_SIGNAL_LXM}`,
		);

		expect(voiceSocketUrl("http://localhost:3000")).toBe(
			`ws://localhost:3000/xrpc/${VOICE_SIGNAL_LXM}`,
		);
	});

	it("backs off between reconnect attempts up to ten seconds", () => {
		expect([1, 2, 3, 4, 5, 6].map(reconnectDelay)).toEqual([
			1_000, 2_000, 4_000, 8_000, 10_000, 10_000,
		]);
	});
});

describe("voice recovery", () => {
	it("keeps retrying until the reconnect budget runs out", async () => {
		const { recovery, givenUp, retry } = harness();

		retry.mockImplementation(() => recovery.scheduleReconnect());
		recovery.scheduleReconnect();

		await vi.advanceTimersByTimeAsync(RECONNECT_BUDGET_MS - 1_000);

		expect(givenUp).toEqual([]);
		expect(retry.mock.calls.length).toBeGreaterThan(6);

		await vi.advanceTimersByTimeAsync(20_000);

		expect(givenUp).toEqual(["lost"]);
	});

	it("starts a fresh budget once the call recovers", async () => {
		const { recovery, givenUp } = harness();

		recovery.scheduleReconnect();
		await vi.advanceTimersByTimeAsync(RECONNECT_BUDGET_MS - 5_000);
		recovery.recovered();
		recovery.scheduleReconnect();
		await vi.advanceTimersByTimeAsync(10_000);

		expect(givenUp).toEqual([]);
	});

	it("moves straight on to another node when one fails", () => {
		const { recovery, retry } = harness();

		recovery.failNode(NODE_A, "socket");

		expect(retry).toHaveBeenCalledTimes(1);
		expect(recovery.hasFailed(NODE_A)).toBe(true);
		expect(recovery.resolveHost()).toBe(NODE_B);
	});

	it("ends with nodesDown when every node fails on the first join", () => {
		const { recovery, givenUp } = harness();

		recovery.failNode(NODE_A, "socket");
		recovery.failNode(NODE_B, "socket");

		expect(givenUp).toEqual(["nodesDown"]);
	});

	it("waits and tries every node again when they all fail during a call", async () => {
		const { recovery, givenUp, retry } = harness();

		recovery.recovered();
		recovery.failNode(NODE_A, "socket");
		recovery.failNode(NODE_B, "socket");

		expect(givenUp).toEqual([]);
		expect(retry).toHaveBeenCalledTimes(1);
		expect(recovery.failedHosts()).toEqual([]);

		await vi.advanceTimersByTimeAsync(reconnectDelay(1));

		expect(retry).toHaveBeenCalledTimes(2);
	});

	it("reconnects with backoff when the device is offline", () => {
		const { recovery, retry, enterReconnecting } = harness({
			isOffline: () => true,
		});

		recovery.failNode(NODE_A, "socket");

		expect(retry).not.toHaveBeenCalled();
		expect(enterReconnecting).toHaveBeenCalledTimes(1);
		expect(recovery.hasFailed(NODE_A)).toBe(false);
	});
});
