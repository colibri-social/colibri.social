import { CheckCircleIcon } from "@solar-icons/solid/bold/check-circle";
import { CloseIcon } from "@solar-icons/solid/bold/close";
import { DangerCircleIcon } from "@solar-icons/solid/bold/danger-circle";
import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { InfoCircleIcon } from "@solar-icons/solid/bold/info-circle";
import {
	type Accessor,
	createEffect,
	createSignal,
	Match,
	on,
	onCleanup,
	onMount,
	Show,
	Switch,
} from "solid-js";
import { cx } from "../../utils/cx";
import { blockTouchScroll } from "../../utils/gestures";
import { useHaptics } from "../../utils/haptics";
import {
	motionScale,
	playKeyframes,
	prefersReducedMotion,
} from "../../utils/motion";
import { Spinner } from "../Spinner/Spinner";
import type { ToasterPlatform } from "./Toaster";
import {
	dismissToast,
	removeToast,
	type ToastId,
	type ToastRecord,
	type ToastType,
} from "./toast-store";

export const PEEK = 10;
const SCALE_STEP = 0.05;
const PILL_MAX_HEIGHT = 46;
const SWIPE_COMMIT = 48;
const SWIPE_VELOCITY = 0.11;
const SWIPE_SLOP = 6;
const RUBBER_BAND = 0.15;
const EXIT_MS = 200;
const SWIPE_EXIT_MS = 220;
export const LAYOUT_MS = 400;
export const LAYOUT_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

export const INTERACTIVE =
	"button, a, input, textarea, select, [role='button']";

const iconSwapKeyframes: Keyframe[] = [
	{ transform: "scale(0.25)", opacity: 0, filter: "blur(4px)" },
	{ transform: "scale(1)", opacity: 1, filter: "blur(0px)" },
];

const ToastIcon = (props: { type: ToastType }) => {
	return (
		<Switch>
			<Match when={props.type === "success"}>
				<CheckCircleIcon class="size-5 text-success" />
			</Match>
			<Match when={props.type === "error"}>
				<DangerCircleIcon class="size-5 text-destructive" />
			</Match>
			<Match when={props.type === "warning"}>
				<DangerTriangleIcon class="size-5 text-warning" />
			</Match>
			<Match when={props.type === "info"}>
				<InfoCircleIcon class="size-5 text-info" />
			</Match>
			<Match when={props.type === "loading"}>
				<Spinner size={20} class="text-muted-foreground" />
			</Match>
		</Switch>
	);
};

export type ToastItemContext = {
	platform: Accessor<ToasterPlatform>;
	index: Accessor<number>;
	expanded: Accessor<boolean>;
	revealed: Accessor<boolean>;
	paused: Accessor<boolean>;
	visibleToasts: Accessor<number>;
	frontHeight: Accessor<number>;
	offset: Accessor<number>;
	setHeight: (id: ToastId, height: number) => void;
	setSwiping: (swiping: boolean) => void;
	announce: (record: ToastRecord) => void;
};

export const ToastItem = (props: {
	record: ToastRecord;
	context: ToastItemContext;
}) => {
	const record = props.record;
	const ctx = props.context;
	const haptics = useHaptics();
	const [mounted, setMounted] = createSignal(false);
	const [height, setOwnHeight] = createSignal(0);
	const [swipe, setSwipe] = createSignal({ x: 0, y: 0 });
	const [dragging, setDragging] = createSignal(false);
	let iconHost: HTMLSpanElement | undefined;
	let content: HTMLDivElement | undefined;

	const mobile = () => {
		return ctx.platform() === "mobile";
	};

	const direction = () => {
		return mobile() ? 1 : -1;
	};

	const card = () => {
		return !!record.description || height() > PILL_MAX_HEIGHT;
	};

	const hiddenBehind = () => {
		return !record.dismissed && ctx.index() >= ctx.visibleToasts();
	};

	const collapsedBehind = () => {
		return !ctx.expanded() && ctx.index() > 0;
	};

	onMount(() => {
		if (!content) return;

		const measure = () => {
			const next = content?.offsetHeight ?? 0;

			setOwnHeight(next);
			ctx.setHeight(record.id, next);
		};

		measure();

		const observer = new ResizeObserver(measure);

		observer.observe(content);
		onCleanup(() => observer.disconnect());
		requestAnimationFrame(() => requestAnimationFrame(() => setMounted(true)));
	});

	let announced: string | undefined;

	createEffect(
		on(
			() => record.version,
			() => {
				const spoken = `${record.type}:${record.announce}`;

				if (spoken !== announced) ctx.announce(record);

				announced = spoken;

				if (record.type === "success") haptics.notification("success");
				else if (record.type === "error") haptics.notification("error");
				else if (record.type === "warning") haptics.notification("warning");
			},
		),
	);

	createEffect(
		on(
			() => record.type,
			() => {
				const glyph = iconHost?.firstElementChild ?? undefined;

				playKeyframes(glyph, iconSwapKeyframes, {
					duration: 220,
					easing: "cubic-bezier(0.2, 0, 0, 1)",
				});
			},
			{ defer: true },
		),
	);

	createEffect(
		on(
			() => [record.version, record.duration, record.dismissed] as const,
			([, duration, dismissed]) => {
				if (dismissed || !Number.isFinite(duration)) return;

				let remaining = duration;
				let startedAt = 0;
				let timer: ReturnType<typeof setTimeout> | undefined;

				const stop = () => {
					if (timer === undefined) return;

					clearTimeout(timer);
					timer = undefined;
					remaining -= performance.now() - startedAt;
				};

				const start = () => {
					if (timer !== undefined) return;

					startedAt = performance.now();

					timer = setTimeout(
						() => {
							timer = undefined;
							record.onAutoClose?.(record.id);
							dismissToast(record.id);
						},
						Math.max(0, remaining),
					);
				};

				createEffect(() => {
					if (ctx.paused() || dragging()) stop();
					else start();
				});

				onCleanup(() => {
					if (timer !== undefined) clearTimeout(timer);
				});
			},
		),
	);

	createEffect(
		on(
			() => record.dismissed,
			(dismissed) => {
				if (!dismissed) return;

				const wait = (record.swiped ? SWIPE_EXIT_MS : EXIT_MS) * motionScale();
				const timer = setTimeout(() => removeToast(record.id), wait);

				onCleanup(() => clearTimeout(timer));
			},
		),
	);

	let pointerId: number | undefined;
	let startX = 0;
	let startY = 0;
	let startedAt = 0;
	let swallowClick = false;

	let axis: "x" | "y" | undefined;
	const [exitVector, setExitVector] = createSignal({ x: 1, y: 0 });

	const allowsAxis = (next: "x" | "y") => {
		return mobile() || next === "x";
	};

	const dismisses = (along: number) => {
		if (along === 0) return false;
		if (axis === "y") return along < 0;

		return mobile() || along < 0;
	};

	const onPointerDown = (event: PointerEvent) => {
		if (event.button !== 0 || record.dismissed) return;

		pointerId = event.pointerId;
		startX = event.clientX;
		startY = event.clientY;
		startedAt = performance.now();
		swallowClick = false;
		axis = undefined;
	};

	const onPointerMove = (event: PointerEvent) => {
		if (pointerId !== event.pointerId) return;

		const dx = event.clientX - startX;
		const dy = event.clientY - startY;

		if (!dragging()) {
			if (Math.hypot(dx, dy) < SWIPE_SLOP) return;

			const next = Math.abs(dx) > Math.abs(dy) ? "x" : "y";

			if (!allowsAxis(next)) {
				pointerId = undefined;

				return;
			}

			axis = next;
			setDragging(true);
			ctx.setSwiping(true);

			try {
				(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
			} catch {}
		}

		const along = axis === "x" ? dx : dy;
		const distance = dismisses(along) ? along : along * RUBBER_BAND;

		setSwipe(axis === "x" ? { x: distance, y: 0 } : { x: 0, y: distance });
	};

	const finishDrag = (event: PointerEvent, cancelled: boolean) => {
		if (pointerId !== event.pointerId) return;

		pointerId = undefined;

		if (!dragging()) return;

		swallowClick = true;

		const along =
			axis === "x" ? event.clientX - startX : event.clientY - startY;

		const elapsed = Math.max(1, performance.now() - startedAt);
		const velocity = Math.abs(along) / elapsed;

		setDragging(false);
		ctx.setSwiping(false);

		if (
			!cancelled &&
			dismisses(along) &&
			(Math.abs(along) > SWIPE_COMMIT || velocity > SWIPE_VELOCITY)
		) {
			setExitVector(
				axis === "x" ? { x: Math.sign(along), y: 0 } : { x: 0, y: -1 },
			);

			dismissToast(record.id, true);

			return;
		}

		setSwipe({ x: 0, y: 0 });
	};

	const onClickCapture = (event: MouseEvent) => {
		if (!swallowClick) return;

		swallowClick = false;
		event.preventDefault();
		event.stopPropagation();
	};

	const exitTransform = () => {
		if (!record.swiped) return undefined;

		const vector = exitVector();

		if (vector.y < 0) return "translate3d(0, calc(-100% - 24px), 0)";

		const sign = vector.x < 0 ? "-" : "";

		return `translate3d(calc(${sign}100% ${sign ? "-" : "+"} 24px), 0, 0)`;
	};

	const transform = () => {
		const exit = exitTransform();

		if (record.dismissed && exit) return exit;

		const { x, y } = swipe();

		if (!mounted()) {
			return `translate3d(0, ${-direction() * 100}%, 0)`;
		}

		const lift = ctx.expanded()
			? direction() * ctx.offset()
			: direction() * Math.min(ctx.index(), ctx.visibleToasts()) * PEEK;

		const scale = ctx.expanded()
			? 1
			: 1 - Math.min(ctx.index(), ctx.visibleToasts()) * SCALE_STEP;

		const shrink = record.dismissed && !record.swiped ? 0.96 : 1;

		return `translate3d(${x}px, ${lift + y}px, 0) scale(${scale * shrink})`;
	};

	const opacity = () => {
		if (!mounted() || record.dismissed || hiddenBehind()) return 0;

		return 1;
	};

	const transition = () => {
		if (dragging()) return "none";

		const scale = motionScale();

		if (record.dismissed) {
			const ms = (record.swiped ? SWIPE_EXIT_MS : EXIT_MS) * scale;

			return `transform ${ms}ms cubic-bezier(0.4, 0, 1, 1), opacity ${ms}ms cubic-bezier(0.4, 0, 1, 1), filter ${ms}ms cubic-bezier(0.4, 0, 1, 1)`;
		}

		const ms = LAYOUT_MS * scale;

		if (prefersReducedMotion()) return `opacity ${ms}ms ${LAYOUT_EASE}`;

		return `transform ${ms}ms ${LAYOUT_EASE}, opacity ${ms}ms ${LAYOUT_EASE}, height ${ms}ms ${LAYOUT_EASE}`;
	};

	const shownHeight = () => {
		if (height() === 0) return undefined;
		if (collapsedBehind()) return `${ctx.frontHeight() || height()}px`;

		return `${height()}px`;
	};

	return (
		<li
			data-toast=""
			data-type={record.type}
			data-index={ctx.index()}
			data-front={ctx.index() === 0 ? "" : undefined}
			data-mounted={mounted() ? "" : undefined}
			data-dismissed={record.dismissed ? "" : undefined}
			data-swiping={dragging() ? "" : undefined}
			data-card={card() ? "" : undefined}
			aria-hidden={hiddenBehind() || record.dismissed ? "true" : undefined}
			inert={hiddenBehind() || record.dismissed || collapsedBehind()}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={(event) => finishDrag(event, false)}
			onPointerCancel={(event) => finishDrag(event, true)}
			on:click={{ handleEvent: onClickCapture, capture: true }}
			ref={(element) => onCleanup(blockTouchScroll(element, dragging))}
			class={cx(
				"absolute inset-x-0 overflow-visible select-none [-webkit-user-select:none]",
				mobile() ? "top-0 origin-top" : "bottom-0 origin-bottom",
				"touch-none",
			)}
			style={{
				transform: transform(),
				opacity: opacity(),
				filter: record.dismissed && !record.swiped ? "blur(4px)" : undefined,
				height: shownHeight(),
				transition: transition(),
				"z-index": String(1000 - ctx.index()),
			}}
		>
			<Show when={!mobile()}>
				<button
					type="button"
					data-toast-close=""
					aria-label="Dismiss notification"
					onPointerDown={(event) => event.stopPropagation()}
					onClick={(event) => {
						event.stopPropagation();
						dismissToast(record.id);
					}}
					class={cx(
						"absolute -top-1.5 -left-1.5 z-10 flex size-5 cursor-pointer items-center justify-center rounded-full border border-border bg-popover text-muted-foreground outline-none",
						"before:absolute before:-inset-2 before:content-['']",
						"hover:bg-popover-highlight hover:text-foreground focus-ring",
						"transition-opacity duration-[calc(150ms*var(--motion-scale))] ease-(--ease-out-quick)",
						ctx.revealed() && !collapsedBehind()
							? "opacity-100"
							: "pointer-events-none opacity-0",
					)}
				>
					<CloseIcon class="size-3" aria-hidden="true" />
				</button>
			</Show>
			<div
				data-toast-surface=""
				class={cx(
					"h-full overflow-hidden bg-popover text-foreground shadow-[inset_0_0_0_1px_var(--border),0_8px_8px_2px_var(--shadow-color)]",
					"transition-[border-radius] duration-[calc(300ms*var(--motion-scale))] ease-(--ease-out-quick)",
					record.custom
						? "rounded-sheet"
						: card()
							? "rounded-sheet"
							: "rounded-[22px]",
				)}
			>
				<div
					ref={content}
					class={cx(
						"transition-opacity duration-[calc(200ms*var(--motion-scale))]",
						collapsedBehind() ? "opacity-0" : "opacity-100",
					)}
				>
					<Show
						when={record.custom}
						keyed
						fallback={
							<div
								class={cx(
									"flex min-h-11 gap-2.5 py-3 pr-4",
									card() ? "items-start" : "items-center",
									record.type === "default" ? "pl-4" : "pl-3",
								)}
							>
								<Show when={record.type !== "default"}>
									<span
										ref={iconHost}
										aria-hidden="true"
										class="flex size-5 shrink-0 items-center justify-center"
									>
										<ToastIcon type={record.type} />
									</span>
								</Show>
								<div class="flex min-w-0 flex-1 flex-col gap-0.5">
									<p class="text-sm leading-5 font-semibold [overflow-wrap:anywhere]">
										{record.title}
									</p>
									<Show when={record.description}>
										<p class="text-sm leading-prose text-pretty text-muted-foreground">
											{record.description}
										</p>
									</Show>
									<Show when={record.action}>
										{(action) => (
											<div
												data-toast-actions=""
												class="-mb-1 mt-1.5 -ml-3 flex flex-wrap items-center gap-1"
											>
												<button
													type="button"
													data-toast-action=""
													onClick={(event) => {
														action().onClick?.(event);

														if (
															action().dismiss !== false &&
															!event.defaultPrevented
														) {
															dismissToast(record.id);
														}
													}}
													class={cx(
														"flex h-8 shrink-0 cursor-pointer items-center rounded-control px-3 text-sm font-semibold whitespace-nowrap text-primary-highlight outline-none",
														"hover:bg-popover-highlight focus-ring-inset",
													)}
												>
													{action().label}
												</button>
											</div>
										)}
									</Show>
								</div>
							</div>
						}
					>
						{(render) => render(record.id)}
					</Show>
				</div>
			</div>
		</li>
	);
};
