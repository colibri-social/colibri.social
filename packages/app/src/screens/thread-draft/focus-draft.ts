import type { RichEditorHandle } from "@colibri-social/ui";

const FOCUS_FRAMES = 30;
const PANE = "[data-shell-thread]";

export const holdDraftFocus = (handle: RichEditorHandle) => {
	let released = false;
	let scope: Element | undefined;

	const release = () => {
		released = true;
		scope?.removeEventListener("pointerdown", release, true);
	};

	const step = (left: number) => {
		if (released) return;
		if (left <= 0) return release();

		const element = handle.element();

		if (element?.isConnected && !scope) {
			scope = element.closest(PANE) ?? element;
			scope.addEventListener("pointerdown", release, true);
		}

		if (element?.isConnected && !scope?.contains(document.activeElement)) {
			element.focus({ preventScroll: true });
		}

		requestAnimationFrame(() => step(left - 1));
	};

	requestAnimationFrame(() => step(FOCUS_FRAMES));
};
