import {
	createEffect,
	createSignal,
	For,
	type JSX,
	onCleanup,
	Show,
} from "solid-js";
import { cx } from "../../utils/cx";
import { prefersReducedMotion } from "../../utils/motion";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";

type CategoryRailSection = {
	id: string;
	title: string;
	icon: () => JSX.Element;
	divider?: boolean;
};

type EmojiCategoryRailProps = {
	sections: CategoryRailSection[];
	active?: string;
	orientation: "horizontal" | "vertical";
	platform: "mobile" | "desktop";
	onJump: (id: string) => void;
};

export const EmojiCategoryRail = (props: EmojiCategoryRailProps) => {
	const [rail, setRail] = createSignal<HTMLElement>();

	const vertical = () => {
		return props.orientation === "vertical";
	};

	createEffect(() => {
		const element = rail();

		if (!element || vertical()) return;

		const onWheel = (event: WheelEvent) => {
			if (element.scrollWidth <= element.clientWidth) return;
			if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

			const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;

			event.preventDefault();
			element.scrollLeft += event.deltaY * unit;
		};

		element.addEventListener("wheel", onWheel, { passive: false });
		onCleanup(() => element.removeEventListener("wheel", onWheel));
	});

	createEffect(() => {
		const element = rail();
		const id = props.active;

		if (!element || !id) return;

		const button = element.querySelector<HTMLElement>(
			`[data-rail-section="${CSS.escape(id)}"]`,
		);

		if (!button) return;

		const start = vertical() ? button.offsetTop : button.offsetLeft;
		const end = start + (vertical() ? button.offsetHeight : button.offsetWidth);
		const offset = vertical() ? element.scrollTop : element.scrollLeft;
		const viewport = vertical() ? element.clientHeight : element.clientWidth;

		if (start >= offset && end <= offset + viewport) return;

		const target = start < offset ? start : end - viewport;
		const behavior = prefersReducedMotion() ? "auto" : "smooth";

		element.scrollTo(
			vertical() ? { top: target, behavior } : { left: target, behavior },
		);
	});

	return (
		<nav
			ref={setRail}
			aria-label="Emoji categories"
			data-emoji-rail={props.orientation}
			class={cx(
				"relative flex shrink-0 gap-0.5 [scrollbar-width:none]",
				vertical()
					? "mr-1.5 flex-col items-start overflow-y-auto overscroll-contain border-r border-border pr-1.5"
					: "-mx-1 overflow-x-auto px-1 pb-2",
			)}
		>
			<For each={props.sections}>
				{(section) => (
					<>
						<Show when={section.divider}>
							<div
								aria-hidden="true"
								class={cx(
									"shrink-0 bg-border",
									vertical() ? "m-1 h-px w-6" : "mx-1 my-1.5 w-px self-stretch",
								)}
							/>
						</Show>
						<Tooltip
							disabled={props.platform !== "desktop"}
							placement={vertical() ? "right" : "top"}
						>
							<TooltipTrigger
								as="button"
								type="button"
								data-rail-section={section.id}
								aria-label={section.title}
								aria-current={props.active === section.id || undefined}
								onClick={() => props.onJump(section.id)}
								class={cx(
									"flex shrink-0 cursor-pointer items-center justify-center rounded-control-xs outline-none focus-ring-inset",
									vertical()
										? "size-8 [&_img]:size-6 [&_svg]:size-5"
										: "[&_svg]:size-4",
									!vertical() &&
										(props.platform === "desktop" ? "size-7" : "size-9"),
									props.active === section.id
										? "bg-secondary text-foreground"
										: "text-muted-foreground hover:text-foreground",
								)}
							>
								{section.icon()}
							</TooltipTrigger>
							<TooltipContent>{section.title}</TooltipContent>
						</Tooltip>
					</>
				)}
			</For>
		</nav>
	);
};
