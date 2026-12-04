import type { Setter } from "solid-js";

type KeyboardOptions = {
	root: () => HTMLDivElement | undefined;
	go: (direction: -1 | 1) => void;
	requestClose: () => void;
	setChrome: Setter<boolean>;
	scheduleChromeHide: () => void;
};

export const createLightboxKeyboard = (options: KeyboardOptions) => {
	const focusables = () => {
		return [
			...(options
				.root()
				?.querySelectorAll<HTMLElement>(
					"a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])",
				) ?? []),
		].filter(
			(element) =>
				element.offsetParent !== null || element === document.activeElement,
		);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (!options.root()?.contains(event.target as Node)) return;

		if (event.key === "Escape") {
			event.preventDefault();
			options.requestClose();

			return;
		}

		if (event.key === "ArrowRight") {
			event.preventDefault();
			options.go(1);

			return;
		}

		if (event.key === "ArrowLeft") {
			event.preventDefault();
			options.go(-1);

			return;
		}

		if (event.key === "Tab") {
			options.setChrome(true);
			options.scheduleChromeHide();

			const list = focusables();

			if (list.length === 0) {
				event.preventDefault();

				return;
			}

			const first = list[0] as HTMLElement;
			const last = list[list.length - 1] as HTMLElement;

			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		}
	};

	return onKeyDown;
};
