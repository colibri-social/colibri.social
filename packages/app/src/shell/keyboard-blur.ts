import { isEditableElement, KEYBOARD_INSET_EVENT } from "@colibri-social/ui";

export const installKeyboardBlur = () => {
	let previous = 0;

	const onInset = (event: Event) => {
		const detail = (event as CustomEvent<unknown>).detail;

		if (typeof detail !== "number" || !Number.isFinite(detail)) return;

		const closed = previous > 0 && detail <= 0;

		previous = detail;

		if (!closed) return;

		const active = document.activeElement;

		if (isEditableElement(active)) active.blur();
	};

	window.addEventListener(KEYBOARD_INSET_EVENT, onInset);

	return () => {
		window.removeEventListener(KEYBOARD_INSET_EVENT, onInset);
	};
};
