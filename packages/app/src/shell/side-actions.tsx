import {
	SIDE_BACKING_PANEL_VAR,
	SIDE_BACKING_SCRIM_VAR,
	SIDE_BACKING_SHIFT_VAR,
	SIDE_BACKING_UNDER_VAR,
	type SideActionsPlacement,
} from "@colibri-social/ui";
import { createSignal, type JSX, Show, untrack } from "solid-js";
import { Portal } from "solid-js/web";
import { sideColumn } from "./display-geometry";
import { usePane } from "./pane";

export type SideBackingFrame = {
	under?: HTMLElement;
	slide?: {
		surface: HTMLElement;
		scrim: number;
		edge: number;
	};
};

const SIDE_TAB_BAR = '[data-tab-bar-container][data-variant="side"]';

const BUTTON_SIZE = 44;

const PARKED_SHIFT = "200vw";

const FALLBACK_SURFACE = "var(--background)";

const [host, setHost] = createSignal<HTMLElement>();

const painted = new WeakMap<HTMLElement, string>();

const surfaceColor = (surface: HTMLElement | undefined) => {
	return surface ? getComputedStyle(surface).backgroundColor : FALLBACK_SURFACE;
};

const backingTargets = () => {
	const column = untrack(host);
	const tabs = document.querySelector<HTMLElement>(SIDE_TAB_BAR);

	return [column, tabs].filter((target): target is HTMLElement => !!target);
};

export const paintSideBacking = (frame: SideBackingFrame) => {
	const column = untrack(sideColumn);

	if (!column) return;

	const left = window.innerWidth - column.center - BUTTON_SIZE / 2;
	const slide = frame.slide;
	const under = surfaceColor(frame.under);
	const panel = slide ? surfaceColor(slide.surface) : under;
	const scrim = slide ? String(Math.round(slide.scrim * 1000) / 1000) : "0";
	const shift = slide ? `${Math.round(slide.edge - left)}px` : PARKED_SHIFT;
	const key = `${under}|${panel}|${scrim}|${shift}`;

	for (const target of backingTargets()) {
		if (painted.get(target) === key) continue;

		painted.set(target, key);
		target.style.setProperty(SIDE_BACKING_UNDER_VAR, under);
		target.style.setProperty(SIDE_BACKING_PANEL_VAR, panel);
		target.style.setProperty(SIDE_BACKING_SCRIM_VAR, scrim);
		target.style.setProperty(SIDE_BACKING_SHIFT_VAR, shift);
	}
};

export const SideActionsHost = () => {
	return (
		<div
			ref={setHost}
			data-side-actions=""
			class="pointer-events-none fixed top-(--side-column-top,0px) right-[calc(var(--side-column-center,22px)-22px)] z-40 hidden w-11 flex-col items-center gap-2 in-data-side-column:flex in-data-keyboard-open:invisible *:contents"
		/>
	);
};

export const SideAction = (props: {
	children: JSX.Element;
	placement?: SideActionsPlacement;
}) => {
	const pane = usePane();

	const order = () => {
		return props.placement === "start" ? 0 : pane.index + 1;
	};

	return (
		<Show when={pane.visible() && host()}>
			{(mount) => (
				<Portal mount={mount()}>
					<div
						class="pointer-events-auto flex flex-col items-center gap-2"
						style={{ order: order() }}
					>
						{props.children}
					</div>
				</Portal>
			)}
		</Show>
	);
};
