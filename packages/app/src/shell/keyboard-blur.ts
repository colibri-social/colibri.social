import { isEditableElement, KEYBOARD_INSET_EVENT } from "@colibri-social/ui";

const releaseFocus = (field: HTMLElement) => {
	const dialog = field.closest<HTMLElement>("[role='dialog']");

	dialog?.focus({ preventScroll: true });

	if (document.activeElement === field) field.blur();
};

export const installKeyboardBlur = () => {
	let previous = 0;

	const onInset = (event: Event) => {
		const detail = (event as CustomEvent<unknown>).detail;

		if (typeof detail !== "number" || !Number.isFinite(detail)) return;

		const closed = previous > 0 && detail <= 0;

		previous = detail;

		if (!closed) return;

		const active = document.activeElement;

		if (isEditableElement(active)) releaseFocus(active);
	};

	window.addEventListener(KEYBOARD_INSET_EVENT, onInset);

	return () => {
		window.removeEventListener(KEYBOARD_INSET_EVENT, onInset);
	};
};
