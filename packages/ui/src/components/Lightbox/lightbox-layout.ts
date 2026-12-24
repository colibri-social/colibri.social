import { createSignal } from "solid-js";
import { useSafeAreaInsets, useWindowChromeTop } from "../../utils/safe-area";
import type { Rect } from "./lightbox-geometry";
import type { LightboxProps } from "./lightbox-types";

type Size = { width: number; height: number };

const ASPECT_TOLERANCE = 0.01;
const CAPTION_RESERVE = 104;

const matches = (query: string) => {
	return typeof window !== "undefined" && !!window.matchMedia?.(query).matches;
};

export const createLightboxLayout = (props: Pick<LightboxProps, "items">) => {
	const [viewport, setViewport] = createSignal({
		width: typeof window === "undefined" ? 0 : window.innerWidth,
		height: typeof window === "undefined" ? 0 : window.innerHeight,
	});

	const [natural, setNatural] = createSignal<Record<number, Size>>({});

	const [desktop, setDesktop] = createSignal(
		matches("(hover: hover) and (pointer: fine)"),
	);

	const chromeTop = useWindowChromeTop();
	const insets = useSafeAreaInsets();

	const overlayTop = () => {
		return Math.max(chromeTop(), insets().top);
	};

	const padding = () => {
		return desktop()
			? { x: 72, top: 64 + overlayTop(), bottom: 64 }
			: { x: 0, top: 56 + overlayTop(), bottom: 56 };
	};

	const bottomReserve = (target: number) => {
		const { bottom } = padding();

		if (!props.items[target]?.alt) return bottom;

		return Math.max(bottom, CAPTION_RESERVE + insets().bottom);
	};

	const sizeOf = (target: number) => {
		const known = natural()[target];

		if (known) return known;

		const entry = props.items[target];

		if (entry?.width && entry.height) {
			return { width: entry.width, height: entry.height };
		}

		return { width: 4, height: 3 };
	};

	const fittedRect = (target: number): Rect => {
		const { width: vw, height: vh } = viewport();
		const pad = padding();
		const size = sizeOf(target);
		const availableWidth = Math.max(1, vw - pad.x * 2);
		const centeredHeight = Math.max(1, vh - pad.top - pad.bottom);
		const lowestBottom = vh - bottomReserve(target);
		const availableHeight = Math.max(1, lowestBottom - pad.top);

		const scale = Math.min(
			availableWidth / size.width,
			availableHeight / size.height,
			desktop() ? 1 : Number.POSITIVE_INFINITY,
		);

		const width = size.width * scale;
		const height = size.height * scale;
		const centeredTop = pad.top + (centeredHeight - height) / 2;

		return {
			left: (vw - width) / 2,
			top: Math.min(centeredTop, lowestBottom - height),
			width,
			height,
		};
	};

	const onResize = () => {
		setViewport({ width: window.innerWidth, height: window.innerHeight });
		setDesktop(matches("(hover: hover) and (pointer: fine)"));
	};

	const rememberSize = (
		target: number,
		element: HTMLImageElement | HTMLVideoElement,
	) => {
		if (element instanceof HTMLVideoElement && element.error) return;

		const width =
			element instanceof HTMLImageElement
				? element.naturalWidth
				: element.videoWidth;

		const height =
			element instanceof HTMLImageElement
				? element.naturalHeight
				: element.videoHeight;

		if (!width || !height) return;

		const entry = props.items[target];

		if (
			entry?.width &&
			entry.height &&
			Math.abs(entry.width / entry.height - width / height) <=
				(width / height) * ASPECT_TOLERANCE
		) {
			return;
		}

		setNatural((previous) => ({ ...previous, [target]: { width, height } }));
	};

	return { viewport, desktop, fittedRect, onResize, rememberSize };
};
