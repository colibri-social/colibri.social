import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	Match,
	onCleanup,
	onMount,
	Switch,
	untrack,
} from "solid-js";
import { Virtualizer, WindowVirtualizer } from "virtua/solid";
import { cx } from "../../utils/cx";
import { createFocusRetention } from "../../utils/focus-retention";
import { LiveWindow } from "../../utils/live-window";
import { scrollBufferPx } from "../../utils/scroll-buffer";
import { findScrollParent } from "../../utils/virtual-anchor";

const BUFFER_VIEWPORTS = 2;
const MIN_BUFFER_PX = 400;

type ScrollTarget = { element: HTMLElement } | { element: null };

export type VirtualRowsProps<T> = {
	data: readonly T[];
	itemSize: number;
	keyOf: (item: T) => string;
	children: (item: T, index: Accessor<number>) => JSX.Element;
	class?: string;
};

export const VirtualRows = <T,>(props: VirtualRowsProps<T>) => {
	let root: HTMLDivElement | undefined;
	const [target, setTarget] = createSignal<ScrollTarget>();
	const [startMargin, setStartMargin] = createSignal(0);
	const [focusedKey, setFocusedKey] = createSignal<string>();
	const retainFocus = createFocusRetention();

	const indexOf = createMemo(
		() => new Map(props.data.map((item, index) => [props.keyOf(item), index])),
	);

	const keepMounted = createMemo(() => {
		const key = focusedKey();
		const index = key === undefined ? undefined : indexOf().get(key);

		return index === undefined ? [] : [index];
	});

	const measureStartMargin = () => {
		const element = untrack(target)?.element;
		const list = root;

		if (!element || !list) return;

		const value =
			list.getBoundingClientRect().top -
			element.getBoundingClientRect().top -
			element.clientTop +
			element.scrollTop;

		if (Math.abs(value - untrack(startMargin)) > 0.5) setStartMargin(value);
	};

	let attachFrame: number | undefined;

	const resolveTarget = () => {
		attachFrame = undefined;

		if (!root) return;

		if (!root.isConnected) {
			attachFrame = requestAnimationFrame(resolveTarget);

			return;
		}

		setTarget({ element: findScrollParent(root) ?? null });
	};

	onMount(resolveTarget);

	onCleanup(() => {
		if (attachFrame !== undefined) cancelAnimationFrame(attachFrame);
	});

	createEffect(() => {
		const element = target()?.element;

		if (!element || !root) return;

		measureStartMargin();

		const resize = new ResizeObserver(measureStartMargin);

		resize.observe(element);
		resize.observe(root);
		element.addEventListener("scroll", measureStartMargin, { passive: true });

		onCleanup(() => {
			resize.disconnect();
			element.removeEventListener("scroll", measureStartMargin);
		});
	});

	const keyFromEvent = (event: Event) => {
		return (event.target as Element | null)?.closest?.<HTMLElement>(
			"[data-virtual-row-key]",
		)?.dataset.virtualRowKey;
	};

	const onFocusIn = (event: FocusEvent) => {
		const key = keyFromEvent(event);

		if (key !== undefined) setFocusedKey(key);
	};

	const onFocusOut = (event: FocusEvent) => {
		if (retainFocus(event)) return;

		const next = event.relatedTarget as Node | null;

		if (next && root?.contains(next)) return;

		setFocusedKey(undefined);
	};

	const renderRow = (item: T, index: Accessor<number>) => {
		return (
			<div data-virtual-row-key={props.keyOf(item)}>
				{props.children(item, index)}
			</div>
		);
	};

	return (
		<div
			ref={root}
			data-virtual-rows=""
			class={cx(props.class)}
			onFocusIn={onFocusIn}
			onFocusOut={onFocusOut}
		>
			<Switch>
				<Match when={target()?.element}>
					{(element) => (
						<Virtualizer
							data={props.data}
							scrollRef={element()}
							startMargin={startMargin()}
							bufferSize={scrollBufferPx(BUFFER_VIEWPORTS, MIN_BUFFER_PX)}
							itemSize={props.itemSize}
							keepMounted={keepMounted()}
						>
							{renderRow}
						</Virtualizer>
					)}
				</Match>
				<Match when={target() && !target()?.element}>
					<LiveWindow>
						<WindowVirtualizer
							data={props.data}
							bufferSize={scrollBufferPx(BUFFER_VIEWPORTS, MIN_BUFFER_PX)}
							itemSize={props.itemSize}
						>
							{renderRow}
						</WindowVirtualizer>
					</LiveWindow>
				</Match>
			</Switch>
		</div>
	);
};
