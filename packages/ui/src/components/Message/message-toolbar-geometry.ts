export const TOOLBAR_END_INSET = 12;

export const supportsTopLayer =
	typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;

export const clippingAncestors = (element: HTMLElement) => {
	const found: HTMLElement[] = [];

	for (
		let node = element.parentElement;
		node && node !== document.documentElement;
		node = node.parentElement
	) {
		if (getComputedStyle(node).overflowY !== "visible") found.push(node);
	}

	return found;
};

const OVERLAY_SELECTOR =
	'[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], dialog[open]';

export const bodyChildOf = (element: HTMLElement) => {
	let node = element;

	while (node.parentElement && node.parentElement !== document.body) {
		node = node.parentElement;
	}

	return node;
};

export const overlayOutside = (host: HTMLElement) => {
	for (const child of Array.from(document.body.children)) {
		if (child === host) continue;

		if (
			child.matches(OVERLAY_SELECTOR) ||
			child.querySelector(OVERLAY_SELECTOR)
		) {
			return true;
		}
	}

	return false;
};

const COVER_SAMPLES = [0.25, 0.5, 0.75];

export const coveredInPage = (
	row: HTMLElement,
	layer: HTMLElement | undefined,
) => {
	const rect = row.getBoundingClientRect();
	const top = Math.max(rect.top, 0);
	const bottom = Math.min(rect.bottom, window.innerHeight);
	const left = Math.max(rect.left, 0);
	const right = Math.min(rect.right, window.innerWidth);

	if (bottom <= top || right <= left) return false;

	const y = (top + bottom) / 2;

	return COVER_SAMPLES.every((share) => {
		const stack = document.elementsFromPoint(left + (right - left) * share, y);
		const topmost = stack.find((element) => !layer?.contains(element));

		return !!topmost && !row.contains(topmost);
	});
};

export const clipTopOf = (clippers: HTMLElement[]) => {
	let top = Number.NEGATIVE_INFINITY;

	for (const clipper of clippers) {
		top = Math.max(top, clipper.getBoundingClientRect().top);
	}

	return top;
};

export const clipBottomOf = (clippers: HTMLElement[]) => {
	let bottom = window.innerHeight;

	for (const clipper of clippers) {
		bottom = Math.min(bottom, clipper.getBoundingClientRect().bottom);
	}

	return bottom;
};

export const containsPoint = (rect: DOMRect, x: number, y: number) => {
	return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
};
