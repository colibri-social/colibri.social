import { classifyThrown, createLogger } from "@colibri-social/lib";
import { wakeSyncedAnimations } from "./synced-scheduler";

type ShadowState = { frames?: ImageBitmap[]; closed: boolean };

const GLYPH_PX = 22;
const SHADOW_OFFSET_PX = 0.5;
const SHADOW_DEVIATION_PX = 1;
const SHADOW_COLOR = "rgb(0 0 0 / 0.3)";

const log = createLogger("emoji");
const shadows = new WeakMap<readonly ImageBitmap[], ShadowState>();

export const closeFrames = (frames: readonly ImageBitmap[]) => {
	for (const frame of frames) frame.close();
};

const bake = async (frames: readonly ImageBitmap[], state: ShadowState) => {
	const first = frames[0];
	const canvas = document.createElement("canvas");
	const context = canvas.getContext("2d");

	if (!first || !context) return;

	canvas.width = first.width;
	canvas.height = first.height;

	const scale = Math.max(first.width, first.height) / GLYPH_PX;

	context.shadowColor = SHADOW_COLOR;
	context.shadowOffsetY = SHADOW_OFFSET_PX * scale;
	context.shadowBlur = SHADOW_DEVIATION_PX * 2 * scale;

	const baked: ImageBitmap[] = [];

	try {
		for (const frame of frames) {
			if (state.closed) break;

			context.clearRect(0, 0, canvas.width, canvas.height);
			context.drawImage(frame, 0, 0);
			baked.push(await createImageBitmap(canvas));
		}
	} catch (error) {
		closeFrames(baked);

		log.warn("baking an animated emoji shadow failed", {
			code: classifyThrown(error).code,
		});

		return;
	}

	if (state.closed) {
		closeFrames(baked);

		return;
	}

	state.frames = baked;
	wakeSyncedAnimations();
};

export const shadowFrames = (frames: readonly ImageBitmap[]) => {
	let state = shadows.get(frames);

	if (!state) {
		state = { closed: false };
		shadows.set(frames, state);
		void bake(frames, state);
	}

	return state.frames ?? frames;
};

export const closeShadowFrames = (frames: readonly ImageBitmap[]) => {
	const state = shadows.get(frames);

	if (!state) return;

	state.closed = true;

	if (state.frames) closeFrames(state.frames);
};
