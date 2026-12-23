import type { LiveStatus } from "@colibri-social/sdk/live";
import { createRoot, createSignal } from "solid-js";
import { describe, expect, it } from "vitest";
import {
	deferUnlessDesktop,
	installResumeSync,
	type ResumeEnvironment,
} from "./resume";

const fakeEnvironment = () => {
	const document = new EventTarget();
	const window = new EventTarget();
	let visible = true;
	let now = 0;

	const environment: ResumeEnvironment = {
		document,
		window,
		visible: () => visible,
		now: () => now,
	};

	return {
		environment,
		hide: () => {
			visible = false;
			document.dispatchEvent(new Event("visibilitychange"));
		},
		show: () => {
			visible = true;
			document.dispatchEvent(new Event("visibilitychange"));
		},
		pageshow: () => window.dispatchEvent(new Event("pageshow")),
		pagehide: () => window.dispatchEvent(new Event("pagehide")),
		advance: (ms: number) => {
			now += ms;
		},
	};
};

const immediate = (run: () => void) => {
	run();

	return () => {};
};

const manualDefer = () => {
	const pending: (() => void)[] = [];
	let cancelled = 0;

	const defer = (run: () => void) => {
		pending.push(run);

		return () => {
			cancelled += 1;
		};
	};

	return {
		defer,
		pending,
		cancelled: () => cancelled,
		flush: () => {
			for (const run of pending.splice(0)) run();
		},
	};
};

describe("installResumeSync", () => {
	it("catches up on resume and after the live connection comes back", () => {
		const fake = fakeEnvironment();
		const calls: string[] = [];
		const [status, setStatus] = createSignal<LiveStatus>("connecting");

		const stop = createRoot(() =>
			installResumeSync(
				{
					catchUp: () => calls.push("catchUp"),
					pauseCatchUp: () => calls.push("pause"),
				},
				{ status },
				fake.environment,
				immediate,
			),
		);

		setStatus("open");
		expect(calls).toEqual([]);
		fake.hide();
		fake.advance(10_000);
		fake.show();
		expect(calls).toEqual(["pause", "catchUp"]);
		setStatus("reconnecting");
		setStatus("open");
		expect(calls).toEqual(["pause", "catchUp", "catchUp"]);
		stop();
		setStatus("reconnecting");
		setStatus("open");
		expect(calls).toHaveLength(3);
	});

	it("waits for the deferral and merges a resume with the reconnect after it", () => {
		const fake = fakeEnvironment();
		const deferral = manualDefer();
		const calls: string[] = [];
		const [status, setStatus] = createSignal<LiveStatus>("open");

		const stop = createRoot(() =>
			installResumeSync(
				{
					catchUp: () => calls.push("catchUp"),
					pauseCatchUp: () => calls.push("pause"),
				},
				{ status },
				fake.environment,
				deferral.defer,
			),
		);

		fake.hide();
		fake.advance(10_000);
		fake.show();
		setStatus("reconnecting");
		setStatus("open");
		expect(calls).toEqual(["pause"]);
		expect(deferral.pending).toHaveLength(1);
		deferral.flush();
		expect(calls).toEqual(["pause", "catchUp"]);
		stop();
	});

	it("catches up at once on desktop and waits on mobile", () => {
		const deferral = manualDefer();
		let desktop = true;
		let ran = 0;
		const defer = deferUnlessDesktop(() => desktop, deferral.defer);

		defer(() => ran++);
		expect(ran).toBe(1);

		desktop = false;
		defer(() => ran++);
		expect(ran).toBe(1);
		deferral.flush();
		expect(ran).toBe(2);
	});

	it("drops a pending catch-up when the app goes to the background again", () => {
		const fake = fakeEnvironment();
		const deferral = manualDefer();
		const calls: string[] = [];

		const stop = createRoot(() =>
			installResumeSync(
				{
					catchUp: () => calls.push("catchUp"),
					pauseCatchUp: () => calls.push("pause"),
				},
				undefined,
				fake.environment,
				deferral.defer,
			),
		);

		fake.hide();
		fake.advance(10_000);
		fake.show();
		fake.hide();
		expect(deferral.cancelled()).toBe(1);
		expect(calls).toEqual(["pause", "pause"]);
		stop();
	});
});
