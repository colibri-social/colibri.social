import { describe, expect, it } from "vitest";
import { type IdleEnvironment, whenInteractionIdle } from "./interaction-idle";

const fakeIdle = () => {
	let now = 0;
	let busy = false;
	const timers: { at: number; run: () => void }[] = [];
	const idles: (() => void)[] = [];

	const environment: IdleEnvironment = {
		busy: () => busy,
		now: () => now,
		after: (ms, run) => {
			const timer = { at: now + ms, run };

			timers.push(timer);

			return () => {
				timers.splice(timers.indexOf(timer), 1);
			};
		},
		idle: (run) => {
			idles.push(run);

			return () => {
				idles.splice(idles.indexOf(run), 1);
			};
		},
	};

	const advance = (ms: number) => {
		const end = now + ms;

		for (;;) {
			timers.sort((a, b) => a.at - b.at);

			const next = timers[0];

			if (!next || next.at > end) break;

			timers.shift();
			now = next.at;
			next.run();
		}

		now = end;
	};

	return {
		environment,
		advance,
		setBusy: (value: boolean) => {
			busy = value;
		},
		idles,
		runIdle: () => {
			for (const run of idles.splice(0)) run();
		},
	};
};

describe("whenInteractionIdle", () => {
	it("runs on the first idle callback after the settle delay", () => {
		const fake = fakeIdle();
		let ran = 0;

		whenInteractionIdle(() => ran++, fake.environment);
		fake.advance(999);
		expect(fake.idles).toHaveLength(0);
		fake.advance(1);
		fake.runIdle();
		expect(ran).toBe(1);
	});

	it("waits while a finger is down or a pane is moving", () => {
		const fake = fakeIdle();
		let ran = 0;

		whenInteractionIdle(() => ran++, fake.environment);
		fake.setBusy(true);
		fake.advance(2_000);
		expect(fake.idles).toHaveLength(0);
		fake.setBusy(false);
		fake.advance(150);
		fake.runIdle();
		expect(ran).toBe(1);
	});

	it("gives up waiting on a gesture after five seconds", () => {
		const fake = fakeIdle();
		let ran = 0;

		whenInteractionIdle(() => ran++, fake.environment);
		fake.setBusy(true);
		fake.advance(5_200);
		fake.runIdle();
		expect(ran).toBe(1);
	});

	it("never runs once cancelled", () => {
		const fake = fakeIdle();
		let ran = 0;

		const cancel = whenInteractionIdle(() => ran++, fake.environment);

		fake.advance(1_000);
		cancel();
		fake.runIdle();
		expect(ran).toBe(0);
	});
});
