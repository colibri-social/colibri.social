const NONCE_FRESH_MS = 60_000;
const LEAD_WAIT_MS = 3_000;
const FAILURES_UNTIL_RELEASE = 2;

type Send = () => Promise<Response>;

export type NonceGateOptions = {
	now?: () => number;
	freshMs?: number;
	leadWaitMs?: number;
};

export type NonceGate = {
	run: (send: Send) => Promise<Response>;
};

type Waiting = {
	probe: () => void;
	release: () => void;
};

const isAbort = (err: unknown) => {
	return err instanceof Error && err.name === "AbortError";
};

export const createNonceGate = (options: NonceGateOptions = {}): NonceGate => {
	const now = options.now ?? Date.now;
	const freshMs = options.freshMs ?? NONCE_FRESH_MS;
	const leadWaitMs = options.leadWaitMs ?? LEAD_WAIT_MS;
	let queue: Waiting[] = [];
	let answeredAt: number | undefined;
	let probes = 0;
	let failures = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const fresh = () => {
		return answeredAt !== undefined && now() - answeredAt < freshMs;
	};

	const disarm = () => {
		clearTimeout(timer);
		timer = undefined;
	};

	const releaseAll = () => {
		const waiting = queue;

		queue = [];
		failures = 0;
		disarm();

		for (const entry of waiting) entry.release();
	};

	const track = (pending: Promise<Response>) => {
		return pending.then((res) => {
			answeredAt = now();
			releaseAll();

			return res;
		});
	};

	const probeNext = () => {
		disarm();
		queue.shift()?.probe();
	};

	const arm = () => {
		timer ??= setTimeout(probeNext, leadWaitMs);
	};

	const probe = (send: Send) => {
		probes += 1;
		disarm();
		arm();

		return track(send()).then(
			(res) => {
				probes -= 1;

				return res;
			},
			(err: unknown) => {
				probes -= 1;

				if (!isAbort(err)) failures += 1;

				if (failures >= FAILURES_UNTIL_RELEASE) releaseAll();
				else probeNext();

				throw err;
			},
		);
	};

	const run = (send: Send) => {
		if (fresh()) return track(send());

		if (probes === 0) {
			failures = 0;

			return probe(send);
		}

		return new Promise<Response>((resolve) => {
			queue.push({
				probe: () => resolve(probe(send)),
				release: () => resolve(track(send())),
			});

			arm();
		});
	};

	return { run };
};
