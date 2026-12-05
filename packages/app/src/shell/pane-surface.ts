const SURFACE_DEPTH = 12;

const filled = new WeakSet<HTMLElement>();

const isOpaque = (color: string) => {
	return color !== "transparent" && !/[,/]\s*0\)$/.test(color);
};

const contains = (rect: DOMRect, origin: DOMRect, x: number, y: number) => {
	const left = rect.left - origin.left;
	const top = rect.top - origin.top;

	return (
		rect.width > 0 &&
		x >= left &&
		x < left + rect.width &&
		y >= top &&
		y < top + rect.height
	);
};

const sampleSurface = (surface: HTMLElement) => {
	const origin = surface.getBoundingClientRect();
	const padding = Number.parseFloat(getComputedStyle(surface).paddingRight);
	const x = origin.width - padding - 1;
	const y = origin.height / 2;

	let node = Array.from(surface.children).findLast((child) =>
		contains(child.getBoundingClientRect(), origin, x, y),
	);

	let color: string | undefined;

	for (let depth = 0; node && depth < SURFACE_DEPTH; depth++) {
		const background = getComputedStyle(node).backgroundColor;

		if (isOpaque(background)) color = background;

		const children: Element[] = Array.from(node.children);

		node = children.findLast((child) =>
			contains(child.getBoundingClientRect(), origin, x, y),
		);
	}

	return color;
};

export const fillPaneSurface = (pane: HTMLElement, settled: boolean) => {
	const surface = pane.querySelector<HTMLElement>(
		":scope > [data-pane-surface]",
	);

	if (!surface) return;

	if (!document.documentElement.hasAttribute("data-side-column")) {
		surface.style.removeProperty("background-color");
		filled.delete(surface);

		return;
	}

	if (!settled && filled.has(surface)) return;

	const color = sampleSurface(surface);

	if (!color) return;

	filled.add(surface);
	surface.style.backgroundColor = color;
};
