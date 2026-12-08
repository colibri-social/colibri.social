const NONCE_FRESH_MS = 60_000;
const LEAD_WAIT_MS = 3_000;

export type NonceGateOptions = {
	now?: () => number;
	freshMs?: number;
	leadWaitMs?: number;
};

export type NonceGate = {
	run: (send: () => Promise<Response>) => Promise<Response>;
};

export const createNonceGate = (options: NonceGateOptions = {}): NonceGate => {
	const now = options.now ?? Date.now;
	const freshMs = options.freshMs ?? NONCE_FRESH_MS;
	const leadWaitMs = options.leadWaitMs ?? LEAD_WAIT_MS;
	let answeredAt: number | undefined;
	let lead: Promise<void> | undefined;

	const fresh = () => {
		return answeredAt !== undefined && now() - answeredAt < freshMs;
	};

	const track = (pending: Promise<Response>) => {
		return pending.then((res) => {
			answeredAt = now();

			return res;
		});
	};

	const follow = (current: Promise<void>) => {
		let timer: ReturnType<typeof setTimeout> | undefined;

		const timeout = new Promise<void>((resolve) => {
			timer = setTimeout(resolve, leadWaitMs);
		});

		return Promise.race([current, timeout]).finally(() => clearTimeout(timer));
	};

	const run = (send: () => Promise<Response>) => {
		if (lead) return follow(lead).then(() => track(send()));
		if (fresh()) return track(send());

		const pending = track(send());

		const current = pending.then(
			() => undefined,
			() => undefined,
		);

		lead = current;

		void current.then(() => {
			if (lead === current) lead = undefined;
		});

		return pending;
	};

	return { run };
};
