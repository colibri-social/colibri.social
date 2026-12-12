import {
	copyText,
	type MessageMenuImage,
	type MessageMenuLink,
	toast,
} from "@colibri-social/ui";
import { createSignal } from "solid-js";
import type { ChatContextValue } from "./chat-context";
import {
	type ContextMedia,
	copyImage,
	downloadMedia,
	mediaTargetOf,
} from "./image-actions";
import { isWebLink } from "./message-item-helpers";

export type MessageContextTargets = ReturnType<
	typeof createMessageContextTargets
>;

export const createMessageContextTargets = (chat: ChatContextValue) => {
	let seenTarget: HTMLDivElement | undefined;

	const [contextLink, setContextLink] = createSignal<HTMLAnchorElement>();
	const [contextImage, setContextImage] = createSignal<ContextMedia>();

	const [contextSelection, setContextSelection] = createSignal<{
		text: string;
		ranges: Range[];
	}>();

	const selectedRanges = () => {
		const current = window.getSelection();

		if (!current || current.isCollapsed) return [];

		return Array.from({ length: current.rangeCount }, (_, index) =>
			current.getRangeAt(index).cloneRange(),
		);
	};

	const sameRanges = (left: Range[], right: Range[]) => {
		return (
			left.length === right.length &&
			left.every(
				(range, index) =>
					range.startContainer === right[index].startContainer &&
					range.startOffset === right[index].startOffset &&
					range.endContainer === right[index].endContainer &&
					range.endOffset === right[index].endOffset,
			)
		);
	};

	const captureSelection = (row: Element) => {
		const ranges = selectedRanges();

		if (!ranges.some((range) => range.intersectsNode(row))) return undefined;

		const text = window.getSelection()?.toString() ?? "";

		return text.trim() ? { text, ranges } : undefined;
	};

	const undoPressSelection = (pressed: Range[]) => {
		const current = window.getSelection();

		if (!current || sameRanges(selectedRanges(), pressed)) return;

		current.removeAllRanges();

		for (const range of pressed) current.addRange(range);
	};

	const restoreSelection = () => {
		const saved = contextSelection();
		const current = window.getSelection();

		if (!saved || !current?.isCollapsed) return;

		current.removeAllRanges();

		for (const range of saved.ranges) current.addRange(range);
	};

	const copySelectionAction = () => {
		const saved = contextSelection();

		if (!saved) return undefined;

		return async () => {
			const copied = await copyText(saved.text);

			if (copied) toast.success("Copied text");
			else toast.error("Couldn't copy text");
		};
	};

	let pressedSelection:
		| { value: ReturnType<typeof captureSelection>; ranges: Range[] }
		| undefined;

	const captureSecondaryPress = (event: MouseEvent) => {
		const secondary =
			event.button === 2 || (event.button === 0 && event.ctrlKey);

		if (!secondary || !(event.currentTarget instanceof Element)) return;

		pressedSelection = {
			value: captureSelection(event.currentTarget),
			ranges: selectedRanges(),
		};
	};

	let messageRow: HTMLElement | undefined;
	let contextOffset: { x: number; y: number } | undefined;

	const rememberContextPoint = (event: MouseEvent) => {
		const rect = messageRow?.getBoundingClientRect();

		contextOffset = rect && {
			x: Math.min(rect.width, Math.max(0, event.clientX - rect.x)),
			y: Math.min(rect.height, Math.max(0, event.clientY - rect.y)),
		};
	};

	const captureContextLink = (event: MouseEvent) => {
		rememberContextPoint(event);

		if (pressedSelection) {
			undoPressSelection(pressedSelection.ranges);
			setContextSelection(pressedSelection.value);
		} else if (event.currentTarget instanceof Element) {
			setContextSelection(captureSelection(event.currentTarget));
		}

		pressedSelection = undefined;

		const target = event.target;

		const anchorElement =
			target instanceof Element
				? target.closest<HTMLAnchorElement>("a[href]")
				: null;

		setContextLink(anchorElement ?? undefined);
		setContextImage(mediaTargetOf(target instanceof Element ? target : null));
	};

	const capturePressedImage = (event: PointerEvent) => {
		if (event.pointerType === "mouse") return;

		rememberContextPoint(event);

		const target = event.target;

		setContextImage(mediaTargetOf(target instanceof Element ? target : null));
	};

	const attachRow = (element: HTMLDivElement) => {
		seenTarget = element;
		element.addEventListener("mousedown", captureSecondaryPress, true);
		element.addEventListener("contextmenu", captureContextLink, true);

		element.addEventListener("pointerdown", capturePressedImage, {
			capture: true,
			passive: true,
		});
	};

	const row = () => {
		return seenTarget;
	};

	const imageActions = (): MessageMenuImage | undefined => {
		const target = contextImage();

		if (!target) return undefined;

		if (target.kind === "video") {
			return {
				kind: "video",
				onDownload: () => void downloadMedia(target),
			};
		}

		return {
			onCopy: () => void copyImage(target),
			onDownload: () => void downloadMedia(target),
		};
	};

	const openLink = (anchorElement: HTMLAnchorElement) => {
		const href = anchorElement.href;

		if (isWebLink(href) && chat.onExternalLink) {
			chat.onExternalLink(href, {
				label: anchorElement.textContent?.trim() || href,
				disguised: anchorElement.dataset.disguised !== undefined,
			});

			return;
		}

		anchorElement.click();
	};

	const linkActionsFor = (
		anchorElement: HTMLAnchorElement,
	): MessageMenuLink => {
		return {
			onOpen: () => openLink(anchorElement),
			onCopy: async () => {
				const copied = await copyText(anchorElement.href);

				if (copied) toast.success("Copied link");
				else toast.error("Couldn't copy link");
			},
		};
	};

	const linkActions = (): MessageMenuLink | undefined => {
		const anchorElement = contextLink();

		return anchorElement ? linkActionsFor(anchorElement) : undefined;
	};

	const [pressedLink, setPressedLink] = createSignal<HTMLAnchorElement>();
	const [linkDrawerOpen, setLinkDrawerOpen] = createSignal(false);

	const openLinkDrawer = (event: Event) => {
		const target = event.target;

		const anchorElement =
			target instanceof Element
				? target.closest<HTMLAnchorElement>("a[href]:not([download])")
				: null;

		if (!anchorElement) return false;

		setPressedLink(anchorElement);
		setLinkDrawerOpen(true);

		return true;
	};

	const pressedLinkActions = () => {
		const anchorElement = pressedLink();

		return anchorElement ? linkActionsFor(anchorElement) : undefined;
	};

	const onMenuOpenChange = (open: boolean) => {
		if (!open) {
			setContextLink(undefined);
			setContextImage(undefined);
		}

		requestAnimationFrame(() => {
			restoreSelection();

			if (!open) setContextSelection(undefined);
		});
	};

	return {
		attachRow,
		row,
		bindMessageRow: (element: HTMLElement) => {
			messageRow = element;
		},
		messageRow: () => messageRow,
		contextOffset: () => contextOffset,
		imageActions,
		linkActions,
		pressedLink,
		pressedLinkActions,
		openLinkDrawer,
		linkDrawerOpen,
		setLinkDrawerOpen,
		copySelectionAction,
		onMenuOpenChange,
	};
};
