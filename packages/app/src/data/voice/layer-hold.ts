export type LayerHold = {
	lastHeight?: number;
	drops: readonly number[];
	cap?: number;
	heldUntil: number;
	releasedAt?: number;
	holdMs: number;
};

type LayerReading = {
	height: number;
	preferredLayer: number;
	now: number;
};

export const LAYER_HOLD_MS = 120_000;

export const MAX_LAYER_HOLD_MS = 960_000;

const DROP_WINDOW_MS = 60_000;

const DROPS_TO_HOLD = 2;

const RETRY_WINDOW_MS = 60_000;

const SETTLED_MS = 300_000;

const DROP_RATIO = 0.6;

export const INITIAL_LAYER_HOLD: LayerHold = {
	drops: [],
	heldUntil: 0,
	holdMs: LAYER_HOLD_MS,
};

export const heldLayerOf = (
	hold: LayerHold | undefined,
	now: number,
): number | undefined => {
	return hold && now < hold.heldUntil ? hold.cap : undefined;
};

const startHold = (hold: LayerHold, reading: LayerReading): LayerHold => {
	return {
		lastHeight: reading.height,
		drops: [],
		cap: Math.max(0, reading.preferredLayer - 1),
		heldUntil: reading.now + hold.holdMs,
		holdMs: Math.min(hold.holdMs * 2, MAX_LAYER_HOLD_MS),
	};
};

const released = (hold: LayerHold, now: number): LayerHold => {
	if (hold.heldUntil > 0 && hold.releasedAt === undefined) {
		return { ...hold, releasedAt: hold.heldUntil };
	}

	if (hold.releasedAt !== undefined && now - hold.releasedAt >= SETTLED_MS) {
		return {
			...hold,
			releasedAt: undefined,
			heldUntil: 0,
			holdMs: LAYER_HOLD_MS,
		};
	}

	return hold;
};

export const stepLayerHold = (
	hold: LayerHold,
	reading: LayerReading,
): LayerHold => {
	if (reading.now < hold.heldUntil) {
		return { ...hold, lastHeight: reading.height };
	}

	const current = released(hold, reading.now);
	const previous = current.lastHeight;

	const dropped =
		reading.preferredLayer > 0 &&
		previous !== undefined &&
		reading.height <= previous * DROP_RATIO;

	if (!dropped) return { ...current, lastHeight: reading.height };

	const retrying =
		current.releasedAt !== undefined &&
		reading.now - current.releasedAt < RETRY_WINDOW_MS;

	const drops = [...current.drops, reading.now].filter(
		(at) => reading.now - at < DROP_WINDOW_MS,
	);

	return retrying || drops.length >= DROPS_TO_HOLD
		? startHold(current, reading)
		: { ...current, drops, lastHeight: reading.height };
};
