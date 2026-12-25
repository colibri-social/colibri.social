import { type JSX, splitProps } from "solid-js";
import { cx } from "../../utils/cx";
import { createDoubleTap } from "../../utils/gestures/double-tap";
import { createMenuTrigger } from "../../utils/gestures/menu-trigger";
import { type Haptics, useHaptics } from "../../utils/haptics";
import { createRipple } from "../../utils/ripple";

export type DoubleTapAction = "react" | "editOrReply";

export type MessageGestureOptions = {
	longPress?: boolean;
	onLongPress?: (event: Event) => void;
	doubleTap?: boolean;
	doubleTapAction?: DoubleTapAction;
	doubleTapEmoji?: string;
	canEdit?: boolean;
	canReply?: boolean;
	onReact?: (emoji: string) => void;
	onEdit?: () => void;
	onReply?: () => void;
	onDoubleTap?: (event: PointerEvent) => void;
	ignoreSelector?: string;
};

const DEFAULT_IGNORE =
	"[data-reaction], [data-reaction-add], [data-member-menu], [data-menu-trigger]";

const RIPPLE_IGNORE = `${DEFAULT_IGNORE}, button, a, input, textarea, [role="button"], [contenteditable="true"]`;

const RIPPLE_PRESS_DELAY_MS = 100;

export const createMessageGestures = (
	element: HTMLElement,
	options: () => MessageGestureOptions,
	haptics?: Haptics,
) => {
	createMenuTrigger(element, {
		enabled: () => options().longPress ?? true,
		shouldStart: (event) => {
			const target = event.target as Element | null;

			return !target?.closest?.(options().ignoreSelector ?? DEFAULT_IGNORE);
		},
		onMenu: (event) => {
			if (event.type !== "contextmenu") haptics?.impact("medium");

			options().onLongPress?.(event);
		},
	});

	createDoubleTap(element, {
		enabled: () => options().doubleTap ?? false,
		onDoubleTap: (event) => {
			const current = options();

			current.onDoubleTap?.(event);

			if ((current.doubleTapAction ?? "react") === "react") {
				current.onReact?.(current.doubleTapEmoji ?? "👍");

				return;
			}

			if (current.canEdit) {
				current.onEdit?.();

				return;
			}

			if (current.canReply ?? true) current.onReply?.();
		},
	});
};

export type MessageGesturesProps = MessageGestureOptions & {
	class?: string;
	children?: JSX.Element;
};

export const MessageGestures = (props: MessageGesturesProps) => {
	const [local, options] = splitProps(props, ["class", "children"]);
	const haptics = useHaptics();

	const ripple = createRipple({
		placement: "over",
		ignore: RIPPLE_IGNORE,
		pressDelay: RIPPLE_PRESS_DELAY_MS,
		disabled: () => !(options.longPress ?? true),
	});

	return (
		<div
			ref={(element) => {
				createMessageGestures(element, () => options, haptics);
				ripple(element);
			}}
			data-message-gestures=""
			class={cx("ripple w-full", local.class)}
		>
			{local.children}
		</div>
	);
};
