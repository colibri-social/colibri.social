import { onCleanup } from "solid-js";
import { closeActiveMenu } from "../../components/ContextMenu/active-menu";
import { createLongPress } from "./long-press";

export type MenuTriggerOptions = {
	onMenu: (event: Event) => void;
	enabled?: () => boolean;
	shouldStart?: (event: Event) => boolean;
};

export const createMenuTrigger = (
	element: HTMLElement,
	options: MenuTriggerOptions,
) => {
	const isEnabled = () => {
		return !options.enabled || options.enabled();
	};

	let lastPointerType: string | undefined;

	const onPointerDown = (event: PointerEvent) => {
		lastPointerType = event.pointerType;
	};

	const openMenu = (event: Event) => {
		closeActiveMenu();
		options.onMenu(event);
	};

	const onContextMenu = (event: MouseEvent) => {
		if (!isEnabled()) return;
		if (lastPointerType && lastPointerType !== "mouse") return;
		if (options.shouldStart && !options.shouldStart(event)) return;

		event.preventDefault();
		event.stopPropagation();
		openMenu(event);
	};

	createLongPress(element, {
		enabled: isEnabled,
		shouldStart: options.shouldStart,
		onLongPress: openMenu,
	});

	element.addEventListener("pointerdown", onPointerDown, {
		capture: true,
		passive: true,
	});

	element.addEventListener("contextmenu", onContextMenu);

	onCleanup(() => {
		element.removeEventListener("pointerdown", onPointerDown, {
			capture: true,
		});

		element.removeEventListener("contextmenu", onContextMenu);
	});
};
