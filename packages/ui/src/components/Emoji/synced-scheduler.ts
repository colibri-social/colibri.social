export type SyncedDrawer = {
	visible: boolean;
	draw: (now: number) => void;
	nextChange: (now: number) => number;
};

const drawers = new Set<SyncedDrawer>();
const observed = new Map<Element, SyncedDrawer>();
const elements = new Map<SyncedDrawer, Element>();
const pausedRoots = new Set<Element>();
let observer: IntersectionObserver | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let frame = 0;

const isPaused = (element: Element) => {
	for (const root of pausedRoots) {
		if (root.contains(element)) return true;
	}

	return false;
};

const isActive = (drawer: SyncedDrawer) => {
	const element = elements.get(drawer);

	return drawer.visible && !!element && !isPaused(element);
};

const cancel = () => {
	clearTimeout(timer);
	cancelAnimationFrame(frame);
	timer = undefined;
	frame = 0;
};

const schedule = (now: number) => {
	let next = Number.POSITIVE_INFINITY;

	for (const drawer of drawers) {
		if (isActive(drawer)) next = Math.min(next, drawer.nextChange(now));
	}

	if (next === Number.POSITIVE_INFINITY) return;

	timer = setTimeout(
		() => {
			timer = undefined;
			frame = requestAnimationFrame(run);
		},
		Math.max(0, next - performance.now()),
	);
};

const run = (now: number) => {
	frame = 0;

	for (const drawer of drawers) {
		if (isActive(drawer)) drawer.draw(now);
	}

	schedule(now);
};

export const wakeSyncedAnimations = () => {
	if (frame) return;

	cancel();
	frame = requestAnimationFrame(run);
};

const visibilityObserver = () => {
	observer ??= new IntersectionObserver((entries) => {
		for (const entry of entries) {
			const drawer = observed.get(entry.target);

			if (drawer) drawer.visible = entry.isIntersecting;
		}

		wakeSyncedAnimations();
	});

	return observer;
};

export const registerSyncedDrawer = (
	element: Element,
	drawer: SyncedDrawer,
) => {
	drawers.add(drawer);
	observed.set(element, drawer);
	elements.set(drawer, element);
	visibilityObserver().observe(element);

	return () => {
		drawers.delete(drawer);
		observed.delete(element);
		elements.delete(drawer);
		observer?.unobserve(element);
	};
};

export const setSyncedAnimationsPaused = (root: Element, paused: boolean) => {
	if (pausedRoots.has(root) === paused) return;

	if (paused) pausedRoots.add(root);
	else pausedRoots.delete(root);

	if (!paused) wakeSyncedAnimations();
};
