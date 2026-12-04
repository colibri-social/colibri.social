import { type Accessor, onCleanup, type Setter } from "solid-js";
import { motionScale } from "../../utils/motion";

type Tap = { x: number; y: number; at: number };

type TapOptions = {
	desktop: Accessor<boolean>;
	zoomed: Accessor<boolean>;
	currentIsVideo: Accessor<boolean>;
	setChrome: Setter<boolean>;
	mediaHit: (clientX: number, clientY: number) => boolean;
	toggleZoom: (clientX: number, clientY: number) => void;
	requestClose: () => void;
};

export const TAP_SLOP_PX = 8;
export const TAP_MAX_MS = 300;
const DOUBLE_TAP_MS = 280;

export const createLightboxTaps = (options: TapOptions) => {
	let tapTimer: ReturnType<typeof setTimeout> | undefined;
	let lastTap: Tap | undefined;
	let lastMouseToggle = 0;

	const cancelTap = () => {
		clearTimeout(tapTimer);
		lastTap = undefined;
	};

	const mouseClick = (event: PointerEvent) => {
		const target = event.target as Element;

		if (target.closest("[data-lightbox-chrome], [data-video-player]")) return;

		const now = performance.now();

		if (now - lastMouseToggle < DOUBLE_TAP_MS * motionScale()) return;

		if (
			!options.currentIsVideo() &&
			options.mediaHit(event.clientX, event.clientY)
		) {
			lastMouseToggle = now;
			options.toggleZoom(event.clientX, event.clientY);

			return;
		}

		options.requestClose();
	};

	const handleTap = (event: PointerEvent) => {
		const now = performance.now();
		const target = event.target as Element;

		if (target.closest("[data-video-player]")) return;

		const onMedia = !!target.closest("[data-lightbox-media]");

		if (
			lastTap &&
			now - lastTap.at < DOUBLE_TAP_MS * motionScale() &&
			Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) <
				TAP_SLOP_PX * 4
		) {
			cancelTap();
			options.toggleZoom(event.clientX, event.clientY);

			return;
		}

		lastTap = { x: event.clientX, y: event.clientY, at: now };
		clearTimeout(tapTimer);

		tapTimer = setTimeout(() => {
			lastTap = undefined;

			if (options.desktop() && !onMedia && !options.zoomed()) {
				options.requestClose();

				return;
			}

			options.setChrome((visible) => !visible);
		}, DOUBLE_TAP_MS * motionScale());
	};

	onCleanup(() => clearTimeout(tapTimer));

	return { cancelTap, mouseClick, handleTap };
};
