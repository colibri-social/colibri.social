import { type Accessor, onCleanup } from "solid-js";
import type { HapticImpact, Haptics } from "./haptics";
import { useHaptics } from "./haptics";
import { motionScale, prefersReducedMotion } from "./motion";

const WAVE_SOLID_STOP = 0.72;

export type RipplePointerType = "touch" | "pen" | "mouse";

export type RippleOptions = {
	pointerTypes?: RipplePointerType[];
	haptic?: HapticImpact;
	disabled?: Accessor<boolean | undefined>;
	placement?: "under" | "over";
	ignore?: string;
	pressDelay?: number;
};

const GROW_MS = 420;
const FADE_MS = 260;
const MIN_VISIBLE_MS = 90;
const PRESS_SLOP_PX = 10;
const GROW_EASING = "cubic-bezier(0.2, 0.3, 0.1, 1)";
const FADE_EASING = "cubic-bezier(0.3, 0, 0.3, 1)";
const PRESS_KEYS = new Set([" ", "Enter"]);
const DEFAULT_POINTER_TYPES: RipplePointerType[] = ["touch", "pen"];
const DISABLED_SELECTOR = ":disabled, [aria-disabled='true'], [data-disabled]";

type Wave = { node: HTMLSpanElement; startedAt: number; fading: boolean };

const NOISE_TILE_PX = 128;
const NOISE_DEPTH = 0.16;
let noiseInstalled = false;

const installNoise = () => {
	if (noiseInstalled || typeof document === "undefined") return;

	noiseInstalled = true;

	const density = Math.min(
		3,
		Math.max(1, Math.round(window.devicePixelRatio || 1)),
	);

	const size = NOISE_TILE_PX * density;
	const canvas = document.createElement("canvas");

	canvas.width = size;
	canvas.height = size;

	const context = canvas.getContext("2d");

	if (!context) return;

	const image = context.createImageData(size, size);

	for (let index = 0; index < image.data.length; index += 4) {
		image.data[index] = 255;
		image.data[index + 1] = 255;
		image.data[index + 2] = 255;
		image.data[index + 3] = Math.round(255 * (1 - Math.random() * NOISE_DEPTH));
	}

	context.putImageData(image, 0, 0);

	const root = document.documentElement.style;

	root.setProperty("--ripple-noise", `url(${canvas.toDataURL("image/png")})`);

	root.setProperty(
		"--ripple-noise-size",
		`${NOISE_TILE_PX}px ${NOISE_TILE_PX}px`,
	);
};

let noiseScheduled = false;

const scheduleNoise = () => {
	if (noiseScheduled || noiseInstalled || typeof window === "undefined") return;

	noiseScheduled = true;

	if (typeof window.requestIdleCallback === "function") {
		window.requestIdleCallback(installNoise, { timeout: 2000 });
	} else setTimeout(installNoise, 300);
};

const layerFor = (host: HTMLElement) => {
	const existing = host.querySelector<HTMLElement>(
		":scope > [data-ripple-layer]",
	);

	if (existing) return existing;

	const layer = document.createElement("span");

	layer.setAttribute("data-ripple-layer", "");
	layer.setAttribute("aria-hidden", "true");
	host.append(layer);

	return layer;
};

const fitToViewport = (layer: HTMLElement) => {
	layer.style.top = "";
	layer.style.height = "";

	const rect = layer.getBoundingClientRect();
	const top = Math.max(0, rect.top);
	const bottom = Math.min(window.innerHeight, rect.bottom);

	if (top === rect.top && bottom === rect.bottom) return rect;

	const height = Math.max(0, bottom - top);

	layer.style.top = `${top - rect.top}px`;
	layer.style.height = `${height}px`;

	return new DOMRect(rect.left, top, rect.width, height);
};

export const attachRipple = (
	host: HTMLElement,
	options: RippleOptions & { haptics?: Haptics } = {},
) => {
	const pointerTypes = options.pointerTypes ?? DEFAULT_POINTER_TYPES;

	scheduleNoise();

	const waves = new Set<Wave>();
	const timers = new Set<ReturnType<typeof setTimeout>>();
	let pendingFrame = 0;
	let pendingPress: ReturnType<typeof setTimeout> | undefined;
	let pressX = 0;
	let pressY = 0;
	let releasedEarly = false;

	const isDisabled = () => {
		return !!options.disabled?.() || host.matches(DISABLED_SELECTOR);
	};

	const spawn = (locate: (rect: DOMRect) => { x: number; y: number }) => {
		installNoise();

		const layer = layerFor(host);

		if (options.placement === "over") {
			layer.setAttribute("data-placement", "over");
		}

		const rect = fitToViewport(layer);
		const { x, y } = locate(rect);

		const reach = Math.hypot(
			Math.max(x, rect.width - x),
			Math.max(y, rect.height - y),
		);

		const radius = reach / WAVE_SOLID_STOP;
		const node = document.createElement("span");

		node.setAttribute("data-ripple-wave", "");
		node.style.width = `${radius * 2}px`;
		node.style.height = `${radius * 2}px`;
		node.style.left = `${x - radius}px`;
		node.style.top = `${y - radius}px`;
		node.style.setProperty("--ripple-solid", `${WAVE_SOLID_STOP * 100}%`);
		layer.append(node);

		const reduced = prefersReducedMotion();

		node.animate(
			reduced
				? [{ opacity: 1, transform: "scale(1)" }]
				: [
						{ opacity: 0.5, transform: "scale(0.2)" },
						{ opacity: 1, offset: 0.2 },
						{ opacity: 1, transform: "scale(1)" },
					],
			{
				duration: reduced ? 0 : GROW_MS * motionScale(),
				easing: GROW_EASING,
				fill: "forwards",
			},
		);

		waves.add({ node, startedAt: performance.now(), fading: false });
	};

	const buzz = () => {
		if (options.haptic) options.haptics?.impact(options.haptic);
	};

	const fade = (wave: Wave) => {
		wave.fading = true;

		const animation = wave.node.animate([{ opacity: 0 }], {
			duration: FADE_MS * motionScale(),
			easing: FADE_EASING,
			fill: "forwards",
		});

		const remove = () => {
			wave.node.remove();
			waves.delete(wave);
		};

		animation.finished.then(remove, remove);
	};

	const release = () => {
		const now = performance.now();

		for (const wave of waves) {
			if (wave.fading) continue;

			const wait = MIN_VISIBLE_MS * motionScale() - (now - wave.startedAt);

			if (wait <= 0) {
				fade(wave);

				continue;
			}

			wave.fading = true;

			const timer = setTimeout(() => {
				timers.delete(timer);
				wave.fading = false;
				fade(wave);
			}, wait);

			timers.add(timer);
		}
	};

	const cancelPending = () => {
		cancelAnimationFrame(pendingFrame);
		clearTimeout(pendingPress);
		host.removeEventListener("pointermove", onPressMove);
		pendingFrame = 0;
		pendingPress = undefined;
		releasedEarly = false;
	};

	const onPressMove = (event: PointerEvent) => {
		const distance = Math.hypot(event.clientX - pressX, event.clientY - pressY);

		if (distance > PRESS_SLOP_PX) cancelPending();
	};

	const startPress = () => {
		const released = releasedEarly;

		cancelPending();

		spawn((rect) => ({ x: pressX - rect.left, y: pressY - rect.top }));

		if (released) release();
	};

	const onPointerDown = (event: PointerEvent) => {
		if (event.button !== 0 || isDisabled()) return;
		if (!pointerTypes.includes(event.pointerType as RipplePointerType)) return;

		const target = event.target as Element | null;

		if (options.ignore && target?.closest?.(options.ignore)) return;

		cancelPending();
		pressX = event.clientX;
		pressY = event.clientY;

		if (!options.pressDelay) {
			buzz();
			pendingFrame = requestAnimationFrame(startPress);

			return;
		}

		host.addEventListener("pointermove", onPressMove, { passive: true });

		pendingPress = setTimeout(() => {
			buzz();
			startPress();
		}, options.pressDelay);
	};

	const onPointerUp = () => {
		if (pendingFrame || pendingPress) releasedEarly = true;

		release();
	};

	const onPointerCancel = () => {
		cancelPending();
		release();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.repeat || !PRESS_KEYS.has(event.key) || isDisabled()) return;
		if (event.target !== host) return;

		spawn((rect) => ({ x: rect.width / 2, y: rect.height / 2 }));
		buzz();
	};

	const onKeyUp = (event: KeyboardEvent) => {
		if (PRESS_KEYS.has(event.key)) release();
	};

	host.addEventListener("pointerdown", onPointerDown);
	host.addEventListener("pointerup", onPointerUp);
	host.addEventListener("pointercancel", onPointerCancel);
	host.addEventListener("pointerleave", onPointerUp);
	host.addEventListener("keydown", onKeyDown);
	host.addEventListener("keyup", onKeyUp);
	host.addEventListener("blur", release);

	return () => {
		host.removeEventListener("pointerdown", onPointerDown);
		host.removeEventListener("pointerup", onPointerUp);
		host.removeEventListener("pointercancel", onPointerCancel);
		host.removeEventListener("pointerleave", onPointerUp);
		host.removeEventListener("keydown", onKeyDown);
		host.removeEventListener("keyup", onKeyUp);
		host.removeEventListener("blur", release);

		cancelPending();

		for (const timer of timers) clearTimeout(timer);
		for (const wave of waves) wave.node.remove();

		waves.clear();
	};
};

export const createRipple = (options: RippleOptions = {}) => {
	const haptics = useHaptics();
	let dispose: (() => void) | undefined;

	onCleanup(() => dispose?.());

	return (host: HTMLElement) => {
		dispose?.();
		dispose = attachRipple(host, { ...options, haptics });
	};
};
