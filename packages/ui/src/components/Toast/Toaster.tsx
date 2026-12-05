import {
	createEffect,
	createMemo,
	createSignal,
	For,
	on,
	onCleanup,
	onMount,
} from "solid-js";
import { Portal } from "solid-js/web";
import { cx } from "../../utils/cx";
import { motionScale, prefersReducedMotion } from "../../utils/motion";
import {
	INTERACTIVE,
	LAYOUT_EASE,
	LAYOUT_MS,
	PEEK,
	ToastItem,
} from "./ToastItem";
import {
	dismissToast,
	type ToastId,
	type ToastRecord,
	toastState,
} from "./toast-store";

export type ToasterPlatform = "mobile" | "desktop";

export type ToasterProps = {
	platform?: ToasterPlatform;
	visibleToasts?: number;
	gap?: number;
	class?: string;
	"aria-label"?: string;
};

const isDocumentHidden = () => {
	return (
		typeof document !== "undefined" && document.visibilityState === "hidden"
	);
};

export const Toaster = (props: ToasterProps) => {
	const platform = () => {
		return props.platform ?? "desktop";
	};

	const visibleToasts = () => {
		return props.visibleToasts ?? 3;
	};

	const gap = () => {
		return props.gap ?? 8;
	};

	const [heights, setHeights] = createSignal<Record<string, number>>({});
	const [hovered, setHovered] = createSignal(false);
	const [focusWithin, setFocusWithin] = createSignal(false);
	const [tapExpanded, setTapExpanded] = createSignal(false);
	const [swiping, setSwiping] = createSignal(false);
	const [pressed, setPressed] = createSignal(false);
	const [hidden, setHidden] = createSignal(isDocumentHidden());
	const [politeText, setPoliteText] = createSignal("");
	const [alertText, setAlertText] = createSignal("");
	let list: HTMLOListElement | undefined;

	const ordered = createMemo(() => [...toastState.toasts].reverse());

	const active = createMemo(() =>
		ordered().filter((record) => !record.dismissed),
	);

	createEffect(() => {
		if (active().length <= 1) setTapExpanded(false);
	});

	const expanded = () => {
		return (
			active().length > 1 &&
			(hovered() || focusWithin() || tapExpanded() || swiping())
		);
	};

	const revealed = () => {
		return hovered() || focusWithin();
	};

	const paused = () => {
		return (
			hovered() ||
			focusWithin() ||
			tapExpanded() ||
			swiping() ||
			pressed() ||
			hidden()
		);
	};

	const heightOf = (record: ToastRecord) => {
		return heights()[String(record.id)] ?? 0;
	};

	const frontHeight = () => {
		const front = active()[0];

		return front ? heightOf(front) : 0;
	};

	const offsetFor = (index: number) => {
		let total = 0;
		const items = active();

		for (let i = 0; i < Math.min(index, items.length); i++) {
			total += heightOf(items[i]) + gap();
		}

		return total;
	};

	const listHeight = () => {
		const items = active().slice(0, visibleToasts());

		if (items.length === 0) return 0;

		if (expanded()) {
			return (
				offsetFor(items.length - 1) + heightOf(items.at(-1) as ToastRecord)
			);
		}

		return frontHeight() + (items.length - 1) * PEEK;
	};

	const setHeight = (id: ToastId, height: number) => {
		setHeights((current) =>
			current[String(id)] === height
				? current
				: { ...current, [String(id)]: height },
		);
	};

	createEffect(
		on(
			() => toastState.toasts.map((record) => String(record.id)),
			(ids) => {
				setHeights((current) => {
					const next: Record<string, number> = {};

					for (const id of ids) if (id in current) next[id] = current[id];

					return next;
				});
			},
		),
	);

	const announce = (record: ToastRecord) => {
		if (!record.announce) return;

		const setter = record.type === "error" ? setAlertText : setPoliteText;

		setter("");
		requestAnimationFrame(() => setter(record.announce));
	};

	onMount(() => {
		const onVisibility = () => {
			return setHidden(isDocumentHidden());
		};

		const onKeyDown = (event: KeyboardEvent) => {
			if (!event.altKey || event.code !== "KeyT" || !list) return;

			event.preventDefault();

			const target =
				list.querySelector<HTMLElement>(`li[data-front] ${INTERACTIVE}`) ??
				list;

			target.focus();
		};

		const onOutsidePointer = (event: PointerEvent) => {
			if (!tapExpanded() || !list) return;
			if (event.target instanceof Node && list.contains(event.target)) return;

			setTapExpanded(false);
		};

		const onRelease = () => {
			return setPressed(false);
		};

		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("keydown", onKeyDown);
		document.addEventListener("pointerdown", onOutsidePointer, true);
		document.addEventListener("pointerup", onRelease, true);
		document.addEventListener("pointercancel", onRelease, true);

		onCleanup(() => {
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("pointerdown", onOutsidePointer, true);
			document.removeEventListener("pointerup", onRelease, true);
			document.removeEventListener("pointercancel", onRelease, true);
		});
	});

	const onListClick = (event: MouseEvent) => {
		if (platform() !== "mobile" || active().length <= 1) return;

		const target = event.target as Element | null;

		if (target?.closest(INTERACTIVE)) return;

		setTapExpanded((current) => !current);
	};

	const onListKeyDown = (event: KeyboardEvent) => {
		if (event.key !== "Escape") return;

		const item = (
			document.activeElement as Element | null
		)?.closest<HTMLElement>("li[data-toast]");

		const front = active()[0];

		if (!item && !front) return;

		event.preventDefault();
		event.stopPropagation();

		const index = item ? Number(item.dataset.index) : 0;
		const record = active()[index] ?? front;

		if (record) dismissToast(record.id);

		list?.focus();
	};

	const indexFor = (record: ToastRecord) => {
		let last = 0;

		return createMemo(() => {
			const index = active().indexOf(record);

			if (index >= 0) last = index;

			return last;
		});
	};

	return (
		<Portal>
			<section
				aria-label={props["aria-label"] ?? "Notifications (Alt+T)"}
				data-toaster=""
				data-platform={platform()}
				class={cx(
					"pointer-events-none fixed z-[90]",
					platform() === "mobile"
						? "top-overlay-offset-2 left-[calc(50%+(var(--safe-area-left,0px)-var(--safe-area-right,0px))/2)] w-[min(420px,calc(100vw-32px-var(--safe-area-left,0px)-var(--safe-area-right,0px)))] -translate-x-1/2"
						: "left-(--toast-left,calc(16px+var(--safe-area-left,0px))) bottom-(--toast-bottom,calc(16px+var(--safe-area-bottom,0px))) w-(--toast-width,min(360px,calc(100vw-32px))) max-w-[calc(100vw-32px)]",
					props.class,
				)}
			>
				<ol
					ref={list}
					tabIndex={-1}
					data-expanded={expanded() ? "" : undefined}
					onPointerEnter={(event) => {
						if (event.pointerType === "mouse") setHovered(true);
					}}
					onPointerLeave={(event) => {
						if (event.pointerType === "mouse") setHovered(false);
					}}
					onPointerDown={(event) => {
						if (event.pointerType !== "mouse") setPressed(true);
					}}
					onFocusIn={(event) => {
						const target = event.target as Element;

						if (target.matches(":focus-visible")) setFocusWithin(true);
					}}
					onFocusOut={(event) => {
						const next = event.relatedTarget as Node | null;

						if (!next || !list?.contains(next)) setFocusWithin(false);
					}}
					onClick={onListClick}
					onKeyDown={onListKeyDown}
					class={cx(
						"relative m-0 list-none p-0 outline-none",
						active().length > 0 ? "pointer-events-auto" : "pointer-events-none",
					)}
					style={{
						height: `${listHeight()}px`,
						transition: prefersReducedMotion()
							? undefined
							: `height ${LAYOUT_MS * motionScale()}ms ${LAYOUT_EASE}`,
					}}
				>
					<For each={ordered()}>
						{(record) => {
							const index = indexFor(record);

							return (
								<ToastItem
									record={record}
									context={{
										platform,
										index,
										expanded,
										revealed,
										paused,
										visibleToasts,
										frontHeight,
										offset: () => offsetFor(index()),
										setHeight,
										setSwiping,
										announce,
									}}
								/>
							);
						}}
					</For>
				</ol>
				<div
					class="sr-only"
					role="status"
					aria-live="polite"
					aria-atomic="true"
				>
					{politeText()}
				</div>
				<div class="sr-only" role="alert" aria-atomic="true">
					{alertText()}
				</div>
			</section>
		</Portal>
	);
};
