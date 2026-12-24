import { createSignal } from "solid-js";
import { prefersReducedMotion } from "./motion";

const [domFocused, setDomFocused] = createSignal(true);

const [hostActive, setHostActive] = createSignal<boolean | undefined>(
	undefined,
);

const [reducedMotion, setReducedMotion] = createSignal(false);

let installed = false;
let reconcileTimer: ReturnType<typeof setTimeout> | undefined;

const topDocument = (): Document => {
	try {
		const top = window.top?.document;

		if (top) return top;
	} catch {}

	return document;
};

const topWindow = (): Window => {
	try {
		if (window.top?.document) return window.top;
	} catch {}

	return window;
};

const documentActive = () => {
	const doc = topDocument();

	if (doc.visibilityState === "hidden") return false;

	return typeof doc.hasFocus === "function" ? doc.hasFocus() : true;
};

const MOTION_ATTRIBUTES = [
	"data-reduced-motion",
	"data-motion-scale",
	"data-slow-motion",
];

const syncReducedMotion = () => {
	setReducedMotion(prefersReducedMotion());
};

const reconcile = () => {
	clearTimeout(reconcileTimer);
	reconcileTimer = setTimeout(() => setDomFocused(documentActive()));
};

const onFocus = () => {
	clearTimeout(reconcileTimer);
	setDomFocused(true);
};

const onHidden = () => {
	if (topDocument().visibilityState === "hidden") {
		clearTimeout(reconcileTimer);
		setDomFocused(false);

		return;
	}

	reconcile();
};

const install = () => {
	if (installed || typeof window === "undefined") return;

	installed = true;

	const windows = new Set([window, topWindow()]);

	for (const target of windows) {
		target.addEventListener("focus", onFocus);
		target.addEventListener("blur", reconcile);
	}

	const documents = new Set([document, topDocument()]);

	for (const target of documents) {
		target.addEventListener("visibilitychange", onHidden);
	}

	setDomFocused(topDocument().visibilityState !== "hidden");
	syncReducedMotion();

	window
		.matchMedia?.("(prefers-reduced-motion: reduce)")
		.addEventListener?.("change", syncReducedMotion);

	new MutationObserver(syncReducedMotion).observe(document.documentElement, {
		attributes: true,
		attributeFilter: MOTION_ATTRIBUTES,
	});
};

export const setAppActive = (active: boolean | undefined) => {
	setHostActive(active);
};

export const appActive = () => {
	install();

	return hostActive() ?? domFocused();
};

export const reducedMotionActive = () => {
	install();

	return reducedMotion();
};

export const animationsAllowed = () => {
	return appActive() && !reducedMotionActive();
};

const ANIMATED_SOURCE =
	/\.(?:gif|webp|apng)(?:[?#]|$)|^data:image\/(?:gif|webp|apng)|[@=/](?:gif|webp)(?:[?#&]|$)/i;

export const isAnimatedSource = (src: string | undefined) => {
	return !!src && ANIMATED_SOURCE.test(src);
};

const STATIC_SOURCE =
	/\.(?:jpe?g|svg)(?:[?#]|$)|^data:image\/(?:jpeg|svg\+xml)|[@=/](?:jpe?g)(?:[?#&]|$)/i;

const STILL_IMAGE_CDN = /^https:\/\/cdn\.bsky\.app\/img\//i;

export const isStaticSource = (src: string | undefined) => {
	if (!src) return false;
	if (STILL_IMAGE_CDN.test(src)) return true;

	return !isAnimatedSource(src) && STATIC_SOURCE.test(src);
};
