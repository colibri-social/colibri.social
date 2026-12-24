import { type Accessor, batch, type JSX, type Setter } from "solid-js";
import {
	prefersReducedMotion,
	springs,
	springTransition,
} from "../../utils/motion";
import { clamp, type Rect } from "./lightbox-geometry";

type Point = { x: number; y: number };

type ZoomOptions = {
	index: Accessor<number>;
	viewport: Accessor<{ width: number; height: number }>;
	fittedRect: (target: number) => Rect;
	zoom: Accessor<number>;
	setZoom: Setter<number>;
	pan: Accessor<Point>;
	setPan: Setter<Point>;
	zoomed: Accessor<boolean>;
	zoomAnimating: Accessor<boolean>;
	setZoomAnimating: Setter<boolean>;
	currentIsVideo: Accessor<boolean>;
};

export type LightboxZoom = ReturnType<typeof createLightboxZoom>;

export const LIGHTBOX_ZOOM = 2.5;
export const MAX_ZOOM = 4;

export const createLightboxZoom = (options: ZoomOptions) => {
	const { index, fittedRect, zoom, setZoom, pan, setPan } = options;

	const panBounds = (scale: number) => {
		const rect = fittedRect(index());
		const { width, height } = options.viewport();

		const x = Math.max(0, (rect.width * scale - width) / 2);
		const y = Math.max(0, (rect.height * scale - height) / 2);
		const shift = y > 0 ? rect.top + rect.height / 2 - height / 2 : 0;

		return {
			x,
			top: Math.min(0, -y - shift),
			bottom: Math.max(0, y - shift),
		};
	};

	const clampPan = (next: Point, scale: number) => {
		const bounds = panBounds(scale);

		return {
			x: clamp(next.x, -bounds.x, bounds.x),
			y: clamp(next.y, bounds.top, bounds.bottom),
		};
	};

	const centerOffset = (clientX: number, clientY: number) => {
		const rect = fittedRect(index());

		return {
			x: clientX - (rect.left + rect.width / 2),
			y: clientY - (rect.top + rect.height / 2),
		};
	};

	const toggleZoom = (clientX: number, clientY: number) => {
		if (options.currentIsVideo()) return;

		options.setZoomAnimating(!prefersReducedMotion());

		if (options.zoomed()) {
			batch(() => {
				setZoom(1);
				setPan({ x: 0, y: 0 });
			});

			return;
		}

		const point = centerOffset(clientX, clientY);

		batch(() => {
			setZoom(LIGHTBOX_ZOOM);

			setPan(
				clampPan(
					{
						x: point.x * (1 - LIGHTBOX_ZOOM),
						y: point.y * (1 - LIGHTBOX_ZOOM),
					},
					LIGHTBOX_ZOOM,
				),
			);
		});
	};

	const mediaHit = (clientX: number, clientY: number) => {
		const rect = fittedRect(index());
		const scale = zoom();
		const centerX = rect.left + rect.width / 2 + pan().x;
		const centerY = rect.top + rect.height / 2 + pan().y;

		return (
			Math.abs(clientX - centerX) <= (rect.width * scale) / 2 &&
			Math.abs(clientY - centerY) <= (rect.height * scale) / 2
		);
	};

	const mediaStyle = (offset: number): JSX.CSSProperties | undefined => {
		if (offset !== 0) return undefined;

		return {
			transform: `translate3d(${pan().x}px, ${pan().y}px, 0) scale(${zoom()})`,
			transition: options.zoomAnimating()
				? springTransition("transform", springs.overlayIn)
				: "none",
		};
	};

	return { clampPan, centerOffset, toggleZoom, mediaHit, mediaStyle };
};
