import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNonceGate } from "./nonce-gate";

const FRESH_MS = 60_000;
const LEAD_WAIT_MS = 3_000;

const pendingResponse = () => {
	let resolve: (res: Response) => void = () => {};
	let reject: (err: unknown) => void = () => {};

	const promise = new Promise<Response>((done, fail) => {
		resolve = done;
		reject = fail;
	});

	return { promise, resolve, reject };
};

const setup = () => {
	let clock = 0;

	const gate = createNonceGate({
		now: () => clock,
		freshMs: FRESH_MS,
		leadWaitMs: LEAD_WAIT_MS,
	});

	const calls: ReturnType<typeof pendingResponse>[] = [];

	const send = () => {
		return gate.run(() => {
			const call = pendingResponse();

			calls.push(call);

			return call.promise;
		});
	};

	const advance = (ms: number) => {
		clock += ms;
	};

	return { send, calls, advance };
};

const flush = async () => {
	await vi.advanceTimersByTimeAsync(0);
};

describe("createNonceGate", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("holds a burst until the first request answers", async () => {
		const { send, calls } = setup();
		const first = send();
		const rest = [send(), send(), send()];

		await flush();

		expect(calls).toHaveLength(1);

		calls[0]?.resolve(new Response(null, { status: 200 }));
		await flush();

		expect(calls).toHaveLength(4);

		for (const call of calls.slice(1)) call.resolve(new Response());

		await expect(first).resolves.toBeInstanceOf(Response);
		await expect(Promise.all(rest)).resolves.toHaveLength(3);
	});

	it("sends concurrently while the last answer is recent", async () => {
		const { send, calls } = setup();

		void send();
		calls[0]?.resolve(new Response());
		await flush();

		void send();
		void send();
		await flush();

		expect(calls).toHaveLength(3);
	});

	it("gates again after a quiet stretch", async () => {
		const { send, calls, advance } = setup();

		void send();
		calls[0]?.resolve(new Response());
		await flush();

		advance(FRESH_MS);

		void send();
		void send();
		await flush();

		expect(calls).toHaveLength(2);
	});

	it("hands over to the next request when the first one fails", async () => {
		const { send, calls } = setup();
		const first = send();

		void send();
		void send();
		void send();
		await flush();

		calls[0]?.reject(new TypeError("Failed to fetch"));

		await expect(first).rejects.toThrow("Failed to fetch");
		await flush();

		expect(calls).toHaveLength(2);

		calls[1]?.resolve(new Response());
		await flush();

		expect(calls).toHaveLength(4);
	});

	it("releases the burst when two requests fail in a row", async () => {
		const { send, calls } = setup();
		const failing = [send(), send()].map((sent) => sent.catch(() => undefined));

		void send();
		void send();
		void send();
		await flush();

		calls[0]?.reject(new TypeError("Failed to fetch"));
		await flush();

		calls[1]?.reject(new TypeError("Failed to fetch"));
		await Promise.all(failing);
		await flush();

		expect(calls).toHaveLength(5);
	});

	it("keeps holding the burst when leading requests are aborted", async () => {
		const { send, calls } = setup();

		const aborted = [send(), send(), send()].map((sent) => {
			return sent.catch(() => undefined);
		});

		void send();
		void send();
		await flush();

		for (const index of [0, 1, 2]) {
			calls[index]?.reject(new DOMException("Aborted", "AbortError"));
			await flush();
		}

		await Promise.all(aborted);

		expect(calls).toHaveLength(4);
	});

	it("adds one request per wait while nothing answers", async () => {
		const { send, calls } = setup();

		for (let index = 0; index < 10; index += 1) void send();

		await flush();

		expect(calls).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(LEAD_WAIT_MS);

		expect(calls).toHaveLength(2);

		await vi.advanceTimersByTimeAsync(LEAD_WAIT_MS);

		expect(calls).toHaveLength(3);
	});

	it("releases the burst when the slow first request answers late", async () => {
		const { send, calls } = setup();

		for (let index = 0; index < 5; index += 1) void send();

		await vi.advanceTimersByTimeAsync(LEAD_WAIT_MS);

		expect(calls).toHaveLength(2);

		calls[0]?.resolve(new Response());
		await flush();

		expect(calls).toHaveLength(5);

		await vi.advanceTimersByTimeAsync(LEAD_WAIT_MS * 2);

		expect(calls).toHaveLength(5);
	});

	it("still probes for a request that arrives after a quiet wait", async () => {
		const { send, calls } = setup();

		void send();
		await vi.advanceTimersByTimeAsync(LEAD_WAIT_MS * 2);

		void send();
		await flush();

		expect(calls).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(LEAD_WAIT_MS);

		expect(calls).toHaveLength(2);
	});
});
