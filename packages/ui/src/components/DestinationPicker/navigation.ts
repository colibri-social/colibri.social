// Read the rendered order so filtering, expansion and lazy-loaded threads stay in sync.
const rowSelector = "[data-destination-main], [data-destination-action]";

const controlFor = (row: HTMLElement) => {
	const control = row.querySelector<HTMLInputElement>("input") ?? row;

	if (!control.matches(":disabled")) return control;

	// The current channel cannot receive a forward, but its threads can.
	return row.parentElement?.querySelector<HTMLButtonElement>(
		"[data-destination-toggle]",
	);
};

const focusRow = (control: HTMLElement) => {
	control.focus({ preventScroll: true });

	// Multi-select checkboxes are visually hidden inside their labels.
	(control.closest("[data-destination-main]") ?? control).scrollIntoView({
		block: "nearest",
	});
};

export const navigateDestinations = (
	event: KeyboardEvent & { currentTarget: HTMLElement },
	onConfirm?: () => void,
) => {
	if (
		event.defaultPrevented ||
		event.isComposing ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey
	) {
		return;
	}

	const { target, key, currentTarget: picker } = event;

	if (!(target instanceof HTMLElement)) return;

	if (
		key !== "Home" &&
		key !== "End" &&
		key !== "Enter" &&
		!key.startsWith("Arrow")
	) {
		return;
	}

	const search = picker.querySelector<HTMLInputElement>("input[type=search]");
	const list = picker.querySelector<HTMLElement>("[data-destination-list]");

	if (!list || (target !== search && !list.contains(target))) return;

	const vertical = key === "ArrowDown" || key === "ArrowUp";

	if (target === search && (!vertical || event.shiftKey)) return;
	if (event.shiftKey && (!vertical || list.dataset.mode !== "multi")) return;

	if (key === "Enter") {
		if (onConfirm && target.matches("input[type=checkbox]")) {
			event.preventDefault();

			if (!event.repeat) onConfirm();
		}

		return;
	}

	const channel = target.closest<HTMLElement>("[data-destination-channel]");

	const toggle = channel?.querySelector<HTMLButtonElement>(
		"[data-destination-toggle]",
	);

	if (key === "ArrowLeft" || key === "ArrowRight") {
		if (!channel || !toggle) return;

		event.preventDefault();

		if (target.closest("[data-destination-threads]")) {
			if (key === "ArrowLeft") {
				const parent = channel.querySelector<HTMLElement>(rowSelector);

				if (parent) focusRow(controlFor(parent) ?? toggle);
			}
		} else if (
			channel.hasAttribute("data-expanded") !==
			(key === "ArrowRight")
		) {
			toggle.click();
		}

		return;
	}

	if (!vertical && key !== "Home" && key !== "End") return;

	const row =
		target === toggle
			? channel?.querySelector<HTMLElement>(rowSelector)
			: target.closest<HTMLElement>(rowSelector);

	if (!row && target !== search) return;

	const rows = Array.from(list.querySelectorAll<HTMLElement>(rowSelector));
	const direction = key === "ArrowUp" || key === "End" ? -1 : 1;
	let index = direction === 1 ? 0 : rows.length - 1;

	if (vertical && row) index = rows.indexOf(row) + direction;

	event.preventDefault();

	for (; index >= 0 && index < rows.length; index += direction) {
		const next = controlFor(rows[index]);

		if (!next) continue;
		if (event.shiftKey && !(next instanceof HTMLInputElement)) continue;

		focusRow(next);

		if (event.shiftKey && next instanceof HTMLInputElement && !next.checked) {
			next.click();
		}

		return;
	}

	if (key === "ArrowUp" && !event.shiftKey) search?.focus();
};
